/**
 * ISOLATED world 콘텐츠 스크립트에서 동작하는 수집기.
 * - MAIN world 인터셉터가 넘긴 GraphQL 응답을 파싱 (시작 전 응답도 버퍼에 보관해 재생)
 * - 서버 렌더링된 JSON(첫 페이지)도 파싱 (게시물 종류일 때)
 * - 자동 스크롤로 다음 페이지 로드를 유도
 * - 사용자 목록은 목록 창(dialog) 안에서 DOM 폴백도 병행
 *
 * 키 규칙: 사용자 행은 항상 `u:<username>`, 게시물 행은 pk(없으면 code). 어떤 경로로 들어와도 같은 키.
 */
import { browser } from 'wxt/browser';
import { NS, type ContentStatus, type ToBackground, type ToContent } from '@/core/messages';
import { KIND_META, type JobKind } from '@/core/types';
import { availability, detectPage, isShown, shownHandles, topDialog } from './detect';
import { createThumbQueue } from '@/core/thumbs';
import { extractPosts, extractQuotes, extractUsers, parseEmbeddedJson, parsePostViews, parseProfileViews, parseResponseText, toUser } from './extract';

interface RunOpts {
  jobId: number;
  kind: JobKind;
  maxRows: number;
  scrollMinMs: number;
  scrollMaxMs: number;
  idleRounds: number;
  batch?: boolean;
  keyword?: string;
}

/** 쉼표·공백으로 나눈 키워드 중 하나라도 들어 있으면 통과 */
function makeKeywordTest(keyword: string | undefined, rowType: 'user' | 'post'): ((it: Record<string, unknown>) => boolean) | null {
  const terms = (keyword ?? '')
    .split(/[,\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!terms.length) return null;
  const keys = rowType === 'user' ? ['username', 'full_name', 'biography'] : ['text', 'username'];
  return (it) => {
    const hay = keys.map((k) => String(it[k] ?? '')).join(' ').toLowerCase();
    return terms.some((t) => hay.includes(t));
  };
}

type Pending = { key: string; data: Record<string, unknown> };

const REPLAY_MAX = 60;
const REPLAY_MAX_BYTES = 24 * 1024 * 1024;

const userKey = (username: string) => `u:${username.toLowerCase()}`;

/**
 * 스레드 페이지 HTML을 이 탭에서 받아 온다 (조회수처럼 목록 응답엔 없고 페이지에만 실리는 값용).
 * Accept 를 문서 요청처럼 보내야 프리로드 데이터가 같이 온다. 주소는 지금 탭의 도메인으로 맞춘다.
 */
async function fetchPage(url: string, timeoutMs = 15000): Promise<string> {
  const path = new URL(url, location.origin).pathname;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(path, { credentials: 'include', headers: { Accept: 'text/html,application/xhtml+xml' }, signal: ac.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export class Collector {
  private running = false;
  private opts: RunOpts | null = null;
  private ownerHandle: string | null = null;
  private thumbs: ReturnType<typeof createThumbQueue> | null = null;
  private seen = new Set<string>();
  /** 저장된 행 수 (키워드 통과) */
  private count = 0;
  /** 키워드와 무관하게 새로 본 항목 수. 종료 판정에 쓴다 */
  private rawNew = 0;
  private keywordTest: ((it: Record<string, unknown>) => boolean) | null = null;
  private buffer: Pending[] = [];
  private flushTimer: number | null = null;
  private idle = 0;

  /** 작업 시작 전에 도착한 응답을 재생하기 위한 버퍼. 어느 화면(pathname)에서 받았는지 같이 기억 */
  private replay: { text: string; page: string; at: number }[] = [];
  private replayBytes = 0;

  constructor() {
    document.addEventListener(`${NS}:graphql`, (e) => this.onGraphql(e as CustomEvent<string>));
    // 탭이 닫히거나 전체 새로고침되면 작업을 멈춤 처리 (안 하면 '모으는 중'으로 영원히 남음)
    window.addEventListener('pagehide', () => this.stop('stopped', '페이지를 벗어나서 멈췄어요'));

    browser.runtime.onMessage.addListener((msg: ToContent, _sender, sendResponse) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'kx:status') {
        sendResponse(this.status());
        return true;
      }
      if (msg.type === 'kx:start') {
        this.start(msg)
          .then(() => sendResponse({ ok: true }))
          .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) }));
        return true;
      }
      if (msg.type === 'kx:stop') {
        this.stop('stopped', '직접 멈췄어요');
        sendResponse({ ok: true });
        return true;
      }
      if (msg.type === 'kx:make-thumbs') {
        const q = createThumbQueue((items) => {
          browser.runtime.sendMessage({ type: 'kx:thumbs', items } satisfies ToBackground).catch(() => {});
        });
        for (const it of msg.items) q.add(it.u, it.url);
        sendResponse({ ok: true });
        return true;
      }
      if (msg.type === 'kx:post-views') {
        fetchPage(msg.url)
          .then((html) => sendResponse({ ok: true, views: parsePostViews(html, msg.pk) }))
          .catch((err) => sendResponse({ ok: false, views: null, error: String(err?.message ?? err) }));
        return true;
      }
      if (msg.type === 'kx:open-dialog') {
        this.openDialog(msg.which)
          .then((ok) => sendResponse({ ok }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }
    });
  }

  /** 프로필 헤더의 "팔로워 N명" 링크를 눌러 목록 창을 연다 (자동 수집용). 팔로잉이면 탭까지 누른 뒤 응답 */
  private async openDialog(which: 'followers' | 'following'): Promise<boolean> {
    const handle = detectPage(location.href, document).handle;
    if (!handle) return false;
    const links = [...document.querySelectorAll<HTMLElement>('a, div[role="button"], span[role="link"]')];
    const target = links.find((el) => /팔로워|followers/i.test(el.textContent ?? '') && (el.textContent ?? '').length < 40);
    if (!target) return false;
    target.click();
    // 창이 뜰 때까지 대기
    for (let i = 0; i < 20 && !document.querySelector('div[role="dialog"]'); i++) await new Promise((r) => setTimeout(r, 150));
    if (which === 'following') {
      await new Promise((r) => setTimeout(r, 600));
      const tab = [...document.querySelectorAll<HTMLElement>('div[role="dialog"] [role="tab"], div[role="dialog"] div[role="button"], div[role="dialog"] span')].find((el) =>
        /^(팔로잉|following)$/i.test((el.textContent ?? '').trim()),
      );
      tab?.click();
      await new Promise((r) => setTimeout(r, 1200));
    }
    return !!document.querySelector('div[role="dialog"]');
  }

  status(): ContentStatus {
    return {
      ok: true,
      running: this.running,
      jobId: this.opts?.jobId ?? null,
      kind: this.opts?.kind ?? null,
      count: this.count,
      page: detectPage(location.href, document),
    };
  }

  private rowType() {
    return this.opts ? KIND_META[this.opts.kind].rowType : 'user';
  }

  private isUserList() {
    return this.rowType() === 'user';
  }

  private async start(o: RunOpts) {
    if (this.running) throw new Error('이미 모으고 있어요. 끝나면 다시 시작해 주세요.');
    const page = detectPage(location.href, document);
    const av = availability(page)[o.kind];
    if (!av.ok) throw new Error(`지금 화면에서는 ${KIND_META[o.kind].label} 수집이 안 돼요. ${av.reason}.`);

    this.opts = o;
    this.ownerHandle = page.handle;
    this.running = true;
    this.seen.clear();
    this.count = 0;
    this.rawNew = 0;
    this.buffer = [];
    this.idle = 0;
    this.keywordTest = makeKeywordTest(o.keyword, KIND_META[o.kind].rowType);

    // 프로필 사진 작은 사본: 사진이 잘 열리는 이 탭에서 만들어 백그라운드로 넘긴다
    this.thumbs = createThumbQueue((items) => {
      browser.runtime.sendMessage({ type: 'kx:thumbs', items } satisfies ToBackground).catch(() => {});
    });
    this.thumbs.add(page.handle, page.avatar);

    // 시작을 백그라운드에 알림 (탭이 닫히면 작업을 정리하기 위해)
    browser.runtime.sendMessage({ type: 'kx:started', jobId: o.jobId, batch: !!o.batch } satisfies ToBackground).catch(() => {});

    // 이 화면에서 받은 응답만 재생하고, 재생한 건 버린다 (다른 계정·다른 작업에 섞이지 않게)
    const replayNow = this.replay.filter((r) => r.page === location.pathname);
    this.replay = [];
    this.replayBytes = 0;

    if (o.kind === 'profile') {
      void this.collectProfile(replayNow.map((r) => r.text));
      return;
    }

    // 1) 시작 전에 이미 도착한 응답 재생 (목록 창을 먼저 열어둔 경우 첫 페이지)
    //    좋아요·리포스트는 "활동 보기" 첫 화면(둘이 섞인 목록) 응답도 같은 주소에서 왔으니,
    //    지금 맨 위 창에 보이는 사람만 받는다
    const onlyVisible = o.kind === 'likers' || o.kind === 'reposters' ? this.visibleHandles() : null;
    for (const r of replayNow) for (const j of parseResponseText(r.text)) this.ingest(j, false, onlyVisible);

    // 2) 서버 렌더링된 첫 페이지 (게시물 종류일 때만. 사용자 목록은 페이지 주인/작성자가 섞여 제외)
    //    SPA 내 이동으로 다른 계정의 초기 데이터가 남아 있을 수 있어 현재 handle의 글만 받는다.
    if (!this.isUserList()) for (const j of parseEmbeddedJson(document)) this.ingest(j, true);

    this.ingestDom();

    // 3) 스크롤 루프
    void this.loop();
  }

  /** 프로필 1건: 서버 렌더링 JSON과 재생 버퍼에서 현재 handle의 가장 상세한 사용자 객체를 고른다 */
  private async collectProfile(replayTexts: string[]) {
    const handle = this.ownerHandle!;
    const candidates: Record<string, any>[] = [];
    const sources: unknown[] = [...parseEmbeddedJson(document)];
    for (const t of replayTexts) sources.push(...parseResponseText(t));
    for (const s of sources) for (const u of extractUsers(s)) if (u.username === handle) candidates.push(u);

    const merged: Record<string, any> = { username: handle, url: `https://www.threads.com/@${handle}` };
    for (const c of candidates) {
      for (const [k, v] of Object.entries(c)) {
        if (v == null || v === '' || v === false) continue;
        if (merged[k] == null || merged[k] === '' || merged[k] === false) merged[k] = v;
      }
    }
    // DOM 폴백: 헤더의 팔로워 수 텍스트
    if (merged.follower_count == null) {
      const m = document.body.innerText.match(/팔로워\s*([\d.,]+)\s*(만|천)?/);
      if (m) {
        let n = parseFloat(m[1].replace(/,/g, ''));
        if (m[2] === '만') n *= 10000;
        if (m[2] === '천') n *= 1000;
        merged.follower_count = Math.round(n);
      }
    }
    if (!merged.full_name) {
      const h1 = document.querySelector('h1, h2')?.textContent?.trim();
      if (h1 && h1 !== handle) merged.full_name = h1;
    }
    // 최근 30일 조회수: 프로필 페이지에만 따로 실려 온다. 못 받아도 나머지는 그대로 저장
    const views = await fetchPage(`/@${handle}`, 8000).then(parseProfileViews, () => null);
    if (!this.running) return;
    if (views) {
      merged.recent_view_count = views.count;
      merged.recent_view_period = views.period;
    }
    merged.collected_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    this.buffer.push({ key: userKey(handle), data: merged });
    this.count = 1;
    this.stop('done');
  }

  private stop(reason: 'done' | 'stopped' | 'error', note?: string) {
    if (!this.running) return;
    this.running = false;
    this.flush();
    if (this.opts?.batch) return; // 일괄 모드: 오케스트레이터가 작업 종료를 관리
    const msg: ToBackground = { type: 'kx:finish', jobId: this.opts!.jobId, status: reason, note };
    browser.runtime.sendMessage(msg).catch(() => {});
  }

  private onGraphql(e: CustomEvent<string>) {
    let text = '';
    try {
      text = (JSON.parse(e.detail) as { text: string }).text ?? '';
    } catch {
      return;
    }
    if (!text) return;
    if (this.running) {
      this.ingestText(text);
      return;
    }
    // 아직 시작 전이면 버퍼에 보관 (어느 화면에서 받았는지 기록)
    this.replay.push({ text, page: location.pathname, at: Date.now() });
    this.replayBytes += text.length;
    while (this.replay.length > REPLAY_MAX || this.replayBytes > REPLAY_MAX_BYTES) {
      const dropped = this.replay.shift();
      if (dropped) this.replayBytes -= dropped.text.length;
    }
  }

  private ingestText(text: string) {
    for (const j of parseResponseText(text)) this.ingest(j);
  }

  /** 맨 위 목록 창에 지금 보이는 아이디들 (소문자) */
  private visibleHandles(): Set<string> {
    return new Set(shownHandles(topDialog(document)).map((h) => h.toLowerCase()));
  }

  private ingest(json: unknown, fromEmbedded = false, onlyHandles: Set<string> | null = null) {
    if (!this.running || !this.opts) return;
    const isUser = this.isUserList();
    const items = isUser ? extractUsers(json) : this.opts.kind === 'quotes' ? extractQuotes(json) : extractPosts(json);
    let added = 0;
    let fresh = 0;
    for (const it of items as any[]) {
      if (this.opts.kind === 'replies' && it.is_reply === false) continue;
      if (fromEmbedded && this.opts.kind === 'posts' && this.ownerHandle && it.username !== this.ownerHandle) continue;
      if (isUser && this.ownerHandle && it.username === this.ownerHandle && this.opts.kind !== 'search_users') continue;
      if (onlyHandles && !onlyHandles.has(String(it.username ?? '').toLowerCase())) continue;

      const key = isUser ? (it.username ? userKey(String(it.username)) : '') : String(it.pk || it.code || '');
      if (!key || this.seen.has(key)) continue;
      this.seen.add(key);
      fresh++;
      if (this.keywordTest && !this.keywordTest(it)) continue; // 새로 본 건 맞지만 저장은 안 함
      this.buffer.push({ key, data: it });
      added++;
    }
    this.bump(added, fresh);
  }

  /** 사용자 목록 창(dialog) 안의 프로필 링크로 폴백 수집 */
  private ingestDom() {
    if (!this.running || !this.isUserList()) return;
    const dialog = topDialog(document);
    if (!dialog) return;
    let added = 0;
    let fresh = 0;
    // 숨겨진 지난 화면(활동 보기 첫 화면 등)의 링크는 빼고, 지금 보이는 목록만
    for (const username of shownHandles(dialog)) {
      if (username === this.ownerHandle) continue;
      const key = userKey(username);
      if (this.seen.has(key)) continue;
      const u = toUser({ username });
      if (!u) continue;
      this.seen.add(key);
      fresh++;
      if (this.keywordTest && !this.keywordTest(u as unknown as Record<string, unknown>)) continue;
      this.buffer.push({ key, data: u as unknown as Record<string, unknown> });
      added++;
    }
    this.bump(added, fresh);
  }

  private bump(added: number, fresh: number) {
    if (fresh) {
      this.rawNew += fresh;
      this.idle = 0;
    }
    if (!added) return;
    this.count += added;
    this.scheduleFlush();
    if (this.opts && this.count >= this.opts.maxRows) this.stop('done', '설정한 최대 행 수까지 모았어요');
  }

  private scheduleFlush() {
    if (this.flushTimer != null) return;
    this.flushTimer = window.setTimeout(() => this.flush(), 400);
  }

  private flush() {
    if (this.flushTimer != null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.buffer.length || !this.opts) return;
    const rows = this.buffer;
    this.buffer = [];
    const msg: ToBackground = { type: 'kx:rows', jobId: this.opts.jobId, rows };
    browser.runtime.sendMessage(msg).catch(() => {});
    this.thumbs?.addRows(rows);
  }

  private scrollTarget(): HTMLElement | Window {
    const dialog = topDialog(document);
    if (dialog) {
      let best: HTMLElement | null = null;
      for (const el of dialog.querySelectorAll<HTMLElement>('*')) {
        if (el.scrollHeight <= el.clientHeight + 20 || !isShown(el)) continue;
        const cs = getComputedStyle(el);
        if (!/(auto|scroll)/.test(cs.overflowY)) continue;
        if (!best || el.scrollHeight > best.scrollHeight) best = el;
      }
      if (best) return best;
    }
    return window;
  }

  private scrollOnce(): number {
    const t = this.scrollTarget();
    if (t === window) {
      const before = window.scrollY;
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' as ScrollBehavior });
      return window.scrollY - before;
    }
    const el = t as HTMLElement;
    const before = el.scrollTop;
    el.scrollTop = el.scrollHeight;
    el.dispatchEvent(new Event('scroll', { bubbles: true }));
    return el.scrollTop - before;
  }

  private async loop() {
    const o = this.opts!;
    try {
      while (this.running) {
        const moved = this.scrollOnce();
        const wait = o.scrollMinMs + Math.random() * Math.max(0, o.scrollMaxMs - o.scrollMinMs);
        await new Promise((r) => setTimeout(r, wait));
        if (!this.running) break;
        const before = this.rawNew;
        this.ingestDom();
        // 응답 파싱은 이벤트로 비동기 반영되므로 한 템포 더 기다렸다 판단
        await new Promise((r) => setTimeout(r, 300));
        if (!this.running) break;
        // 새로 본 항목(키워드 통과 여부와 무관)이 없을 때만 idle 증가
        if (this.rawNew === before) this.idle += moved <= 0 ? 1 : 0.5;
        if (this.idle >= o.idleRounds) {
          this.stop('done', '끝까지 모았어요');
          break;
        }
      }
    } catch (e: any) {
      this.stop('error', `문제가 생겨 멈췄어요: ${String(e?.message ?? e)}`);
    }
  }
}
