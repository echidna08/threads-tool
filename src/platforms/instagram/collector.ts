/**
 * 인스타그램 수집기 (ISOLATED world 콘텐츠 스크립트).
 * 스레드 수집기와 같은 흐름: MAIN world 인터셉터가 넘긴 응답을 파싱하고, 자동 스크롤로 다음 페이지를 부른다.
 *
 * 인스타는 한 화면에 여러 종류의 응답이 섞여 온다(추천 계정, 프로필 정보, 게시물...).
 * 그래서 종류마다 받아들일 응답 주소·쿼리 이름을 정해 두고 그것만 읽는다 (예: 팔로워 목록에 추천 계정이 섞이지 않게).
 *
 * 키 규칙: 사용자 행은 `u:<아이디>`, 게시물·댓글 행은 pk.
 */
import { browser } from 'wxt/browser';
import { NS, type ContentStatus, type ToBackground, type ToContent } from '@/core/messages';
import { KIND_META, type JobKind } from '@/core/types';
import { createThumbQueue } from '@/core/thumbs';
import { profileUrl } from '@/core/platform';
import { availability, detectPage, isShown, shownHandles, topDialog } from './detect';
import { extractComments, extractPosts, extractUsers, parseEmbeddedJson, parseResponseText, toUser } from './extract';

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

interface Resp {
  url: string;
  name: string;
  text: string;
}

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

/**
 * 종류별로 읽을 응답. 주소(url)나 GraphQL 쿼리 이름(name)으로 가린다.
 * 같은 목록도 화면에 따라 길이 다르다: 그리드에서 연 게시물 창은 /api/v1/ (REST),
 * 게시물 주소로 바로 들어간 화면은 GraphQL (PolarisPostCommentsContainerQuery, PolarisPostLikedByListDialogQuery)
 */
const ACCEPT: Partial<Record<JobKind, (r: Resp) => boolean>> = {
  followers: (r) => /\/friendships\/\d+\/followers\//.test(r.url) || /FollowersList/i.test(r.name),
  following: (r) => /\/friendships\/\d+\/following\//.test(r.url) || /FollowingList/i.test(r.name),
  likers: (r) => /\/media\/\d+\/likers\//.test(r.url) || /LikedBy|Likers/i.test(r.name),
  replies: (r) =>
    /\/media\/\d+\/comments\/|\/comments\/\d+\/child_comments\//.test(r.url) || /PostComments|CommentsContainer|ChildComments/i.test(r.name) || r.text.includes('__comments__connection'),
  posts: (r) => /ProfilePostsTab|user_timeline/i.test(r.name) || r.text.includes('xdt_api__v1__feed__user_timeline_graphql_connection'),
  reels: (r) => /ProfileReelsTab/i.test(r.name) || r.text.includes('clips_connection'),
  search_posts: (r) => /KeywordSearch|TagPage|Hashtag|fbsearch/i.test(r.name) || /xdt_fbsearch|\/tags\//.test(r.text.slice(0, 400)) || /\/tags\/|fbsearch/.test(r.url),
  profile: (r) => /ProfilePageContent|web_profile_info/i.test(r.name + r.url),
};

/** 인스타가 잠시 막았다는 응답 */
const isThrottled = (text: string) =>
  /"(message|feedback_message)":"(Please wait a few minutes|잠시 후 다시)|"spam":true|"status":"fail"/i.test(text.length < 4000 ? text : text.slice(0, 600));

const REPLAY_MAX = 60;
const REPLAY_MAX_BYTES = 24 * 1024 * 1024;
/**
 * 팔로워·팔로잉·좋아요 목록은 인스타가 빨리 막는다: 스크롤 사이 간격을 3~5초로.
 * (같은 방식의 해외 확장도 목록 창 스크롤마다 4초를 쉰다. 설정의 "빠르게"를 골라도 이보다 빨라지지 않는다)
 */
const USER_LIST_MIN_MS = 3000;
const USER_LIST_MAX_MS = 5000;

const userKey = (username: string) => `u:${username.toLowerCase()}`;

export class Collector {
  private running = false;
  private opts: RunOpts | null = null;
  private ownerHandle: string | null = null;
  private postCode: string | null = null;
  private thumbs: ReturnType<typeof createThumbQueue> | null = null;
  private seen = new Set<string>();
  private count = 0;
  private rawNew = 0;
  private keywordTest: ((it: Record<string, unknown>) => boolean) | null = null;
  private buffer: { key: string; data: Record<string, unknown> }[] = [];
  private flushTimer: number | null = null;
  private idle = 0;
  private throttled = false;

  private replay: (Resp & { page: string })[] = [];
  private replayBytes = 0;
  /** 이 탭에서 본 게시물 (릴스 탭 응답엔 캡션·시각·길이·음원이 없어서 채워 넣는다) */
  private postInfo = new Map<string, Record<string, unknown>>();

  constructor() {
    document.addEventListener(`${NS}:graphql`, (e) => this.onResponse(e as CustomEvent<string>));
    // 콘텐츠 스크립트가 붙기 전에 온 응답(첫 화면의 계정 정보 등)을 다시 받는다
    document.dispatchEvent(new CustomEvent(`${NS}:replay`));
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
      if (msg.type === 'kx:open-dialog') {
        this.openDialog(msg.which)
          .then((ok) => sendResponse({ ok }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }
    });
  }

  /** 프로필 머리의 "팔로워 N" / "팔로잉 N"을 눌러 목록 창을 연다 (일괄 수집·감시용) */
  private async openDialog(which: 'followers' | 'following'): Promise<boolean> {
    const page = detectPage(location.href, document);
    if (!page.handle) return false;
    const re = which === 'followers' ? /팔로워|followers?/i : /팔로잉|following/i;
    const head = document.querySelector('header') ?? document.querySelector('main') ?? document.body;
    const target = [...head.querySelectorAll<HTMLElement>('a, [role="link"], [role="button"]')].find(
      (el) => re.test(el.textContent ?? '') && (el.textContent ?? '').length < 40 && isShown(el),
    );
    if (!target) return false;
    target.click();
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const p = detectPage(location.href, document);
      if (which === 'followers' ? p.followersOpen : p.followingOpen) return true;
    }
    return false;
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

  private isUserList() {
    return !!this.opts && KIND_META[this.opts.kind].rowType === 'user';
  }

  private async start(o: RunOpts) {
    if (this.running) throw new Error('이미 모으고 있어요. 끝나면 다시 시작해 주세요.');
    const page = detectPage(location.href, document);
    const av = availability(page)[o.kind];
    if (!av.ok) throw new Error(`지금 화면에서는 ${KIND_META[o.kind].label} 수집이 안 돼요. ${av.reason}.`);

    this.opts = o;
    this.ownerHandle = page.handle;
    this.postCode = page.postCode;
    this.running = true;
    this.seen.clear();
    this.count = 0;
    this.rawNew = 0;
    this.buffer = [];
    this.idle = 0;
    this.throttled = false;
    this.keywordTest = makeKeywordTest(o.keyword, KIND_META[o.kind].rowType);

    this.thumbs = createThumbQueue((items) => {
      browser.runtime.sendMessage({ type: 'kx:thumbs', items } satisfies ToBackground).catch(() => {});
    });
    this.thumbs.add(page.handle, page.avatar);

    browser.runtime.sendMessage({ type: 'kx:started', jobId: o.jobId, batch: !!o.batch } satisfies ToBackground).catch(() => {});

    // 이 화면에서 받은 응답만 재생 (다른 계정 응답이 섞이지 않게)
    const here = location.pathname;
    const replayNow = this.replay.filter((r) => r.page === here || (o.kind === 'profile' && r.page.startsWith(`/${page.handle}/`)));
    this.replay = [];
    this.replayBytes = 0;

    if (o.kind === 'profile') {
      this.collectProfile(replayNow);
      return;
    }

    // 1) 시작 전에 이미 도착한 응답 (목록 창을 먼저 열어 둔 경우 첫 페이지)
    for (const r of replayNow) this.ingestResp(r);
    // 2) 서버 렌더링된 첫 화면 게시물 (게시물 종류만, 이 계정 글만)
    if (o.kind === 'posts') for (const j of parseEmbeddedJson(document)) this.ingest(j, true);

    this.ingestDom();
    void this.loop();
  }

  /** 계정 정보 1건: 계정 정보 응답 → 없으면 페이지 설명(og:description)에서 숫자만 */
  private collectProfile(replayNow: Resp[]) {
    const handle = this.ownerHandle!;
    const merged: Record<string, any> = { username: handle, url: profileUrl(handle) };
    const sources: unknown[] = [];
    for (const r of [...replayNow].reverse()) if (ACCEPT.profile!(r) || r.text.includes('"follower_count"')) sources.push(...parseResponseText(r.text));
    sources.push(...parseEmbeddedJson(document));
    for (const s of sources)
      for (const u of extractUsers(s)) {
        if (u.username.toLowerCase() !== handle.toLowerCase()) continue;
        for (const [k, v] of Object.entries(u)) {
          if (v == null || v === '' || v === false) continue;
          if (merged[k] == null || merged[k] === '' || merged[k] === false) merged[k] = v;
        }
      }
    if (merged.follower_count == null) {
      // "2,296 Followers, 2 Following, 691 Posts - ..." / "팔로워 2,296명, 팔로잉 2명, 게시물 691개 - ..."
      const desc = document.querySelector<HTMLMetaElement>('meta[property="og:description"], meta[name="description"]')?.content ?? '';
      const pick = (re: RegExp) => {
        const m = desc.match(re);
        if (!m) return null;
        let n = parseFloat(m[1].replace(/,/g, ''));
        const unit = (m[2] ?? '').toLowerCase();
        if (unit === 'k' || unit === '천') n *= 1000;
        if (unit === 'm') n *= 1_000_000;
        if (unit === '만') n *= 10000;
        return Math.round(n);
      };
      merged.follower_count = pick(/([\d.,]+)\s*([KkMm만천])?\s*(Followers|팔로워)/) ?? pick(/팔로워\s*([\d.,]+)\s*(만|천)?/);
      merged.following_count ??= pick(/([\d.,]+)\s*([KkMm만천])?\s*Following/) ?? pick(/팔로잉\s*([\d.,]+)\s*(만|천)?/);
      merged.media_count ??= pick(/([\d.,]+)\s*([KkMm만천])?\s*Posts/) ?? pick(/게시물\s*([\d.,]+)\s*(만|천)?/);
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
    if (this.opts?.batch) return;
    browser.runtime.sendMessage({ type: 'kx:finish', jobId: this.opts!.jobId, status: reason, note } satisfies ToBackground).catch(() => {});
  }

  private onResponse(e: CustomEvent<string>) {
    let r: Resp;
    try {
      r = JSON.parse(e.detail) as Resp;
    } catch {
      return;
    }
    if (!r?.text) return;
    this.rememberPosts(r);
    if (this.running) {
      this.ingestResp(r);
      return;
    }
    this.replay.push({ ...r, page: location.pathname });
    this.replayBytes += r.text.length;
    while (this.replay.length > REPLAY_MAX || this.replayBytes > REPLAY_MAX_BYTES) {
      const d = this.replay.shift();
      if (d) this.replayBytes -= d.text.length;
    }
  }

  /** 게시물 탭·검색 응답의 게시물을 기억해 둔다 (릴스 탭 행을 채우려고) */
  private rememberPosts(r: Resp) {
    if (!r.text.includes('"caption"')) return;
    for (const j of parseResponseText(r.text))
      for (const p of extractPosts(j)) if (p.text || p.taken_at) this.postInfo.set(p.pk || p.code, p as unknown as Record<string, unknown>);
  }

  private ingestResp(r: Resp) {
    if (!this.running || !this.opts) return;
    const accept = ACCEPT[this.opts.kind];
    if (!accept || !accept(r)) return;
    if (isThrottled(r.text)) {
      this.throttled = true;
      this.stop('stopped', '인스타가 잠시 막았어요. 몇 분 쉬었다가 이어서 모아 주세요');
      return;
    }
    for (const j of parseResponseText(r.text)) this.ingest(j);
  }

  private ingest(json: unknown, fromEmbedded = false) {
    if (!this.running || !this.opts) return;
    const kind = this.opts.kind;
    const isUser = this.isUserList();
    const items: Record<string, any>[] = isUser ? extractUsers(json) : kind === 'replies' ? extractComments(json, this.postCode) : extractPosts(json);
    let added = 0;
    let fresh = 0;
    for (const it of items) {
      if (isUser && this.ownerHandle && String(it.username).toLowerCase() === this.ownerHandle.toLowerCase()) continue;
      // 프로필 게시물·릴스는 이 계정 글만 (추천 게시물 등이 섞이지 않게)
      if ((kind === 'posts' || kind === 'reels') && this.ownerHandle && String(it.username).toLowerCase() !== this.ownerHandle.toLowerCase()) continue;
      if (fromEmbedded && kind !== 'posts') continue;
      if (kind === 'reels') {
        // 비어 있는 칸만 게시물 탭에서 본 값으로 (조회수 등 릴스 탭 값은 그대로)
        const info = this.postInfo.get(it.pk || it.code);
        if (info) for (const [k, v] of Object.entries(info)) if ((it[k] == null || it[k] === '') && v != null && v !== '') it[k] = v;
      }
      const key = isUser ? (it.username ? userKey(String(it.username)) : '') : String(it.pk || it.code || '');
      if (!key || this.seen.has(key)) continue;
      this.seen.add(key);
      fresh++;
      if (this.keywordTest && !this.keywordTest(it)) continue;
      this.buffer.push({ key, data: it });
      added++;
    }
    this.bump(added, fresh);
  }

  /** 목록 창 안의 프로필 링크로 폴백 (응답을 놓쳤을 때) */
  private ingestDom() {
    if (!this.running || !this.isUserList()) return;
    const dialog = topDialog(document);
    if (!dialog) return;
    let added = 0;
    let fresh = 0;
    for (const username of shownHandles(dialog)) {
      if (this.ownerHandle && username.toLowerCase() === this.ownerHandle.toLowerCase()) continue;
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
    browser.runtime.sendMessage({ type: 'kx:rows', jobId: this.opts.jobId, rows } satisfies ToBackground).catch(() => {});
    this.thumbs?.addRows(rows);
  }

  /** 그 안에서 가장 긴 스크롤 상자 */
  private static scroller(root: Element): HTMLElement | null {
    let best: HTMLElement | null = null;
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (el.scrollHeight <= el.clientHeight + 20 || !isShown(el)) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
      if (!best || el.scrollHeight > best.scrollHeight) best = el;
    }
    return best;
  }

  private commentBox: HTMLElement | null = null;

  /** 스크롤할 곳: 목록·게시물 창이 떠 있으면 그 안, 게시물 주소로 들어온 화면이면 오른쪽 댓글 상자, 아니면 페이지 */
  private scrollTarget(): HTMLElement | Window {
    const dialog = topDialog(document);
    if (dialog) return Collector.scroller(dialog) ?? window;
    if (this.opts?.kind === 'replies') {
      if (!this.commentBox?.isConnected) this.commentBox = Collector.scroller(document.querySelector('main') ?? document.body);
      if (this.commentBox) return this.commentBox;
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

  /** 댓글은 스크롤이 아니라 "댓글 더 보기"(⊕) 버튼을 눌러야 더 온다 */
  private clickLoadMoreComments(): boolean {
    const root = topDialog(document) ?? document.querySelector('main') ?? document.body;
    const icon = [...root.querySelectorAll('svg[aria-label]')].find((s) => /load more comments|댓글 더/i.test(s.getAttribute('aria-label') ?? '') && isShown(s));
    const btn = icon?.closest<HTMLElement>('button, [role="button"]') ?? (icon?.parentElement as HTMLElement | null);
    if (!btn) return false;
    btn.click();
    return true;
  }

  private async loop() {
    const o = this.opts!;
    const minWait = this.isUserList() ? Math.max(o.scrollMinMs, USER_LIST_MIN_MS) : o.scrollMinMs;
    const maxWait = this.isUserList() ? Math.max(o.scrollMaxMs, USER_LIST_MAX_MS) : Math.max(minWait, o.scrollMaxMs);
    try {
      while (this.running) {
        let moved = this.scrollOnce();
        if (o.kind === 'replies' && this.clickLoadMoreComments()) moved = Math.max(moved, 1);
        const wait = minWait + Math.random() * (maxWait - minWait);
        await new Promise((r) => setTimeout(r, wait));
        if (!this.running) break;
        const before = this.rawNew;
        this.ingestDom();
        await new Promise((r) => setTimeout(r, 300));
        if (!this.running) break;
        if (this.rawNew === before) this.idle += moved <= 0 ? 1 : 0.5;
        // 좋아요 명단은 한 번에 다 오고 더 불러오지 않는다
        if (o.kind === 'likers' && this.rawNew > 0 && this.idle >= 2) {
          this.stop('done', '인스타가 보여 주는 만큼 다 모았어요 (최근 약 100명)');
          break;
        }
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
