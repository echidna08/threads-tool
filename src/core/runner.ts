/**
 * URL을 새 탭(비활성)으로 열고 → 콘텐츠 스크립트 준비 대기 → 수집 시작 → 끝날 때까지 대기 → 탭 닫기.
 * 제어판(다중 URL 일괄 수집)과 백그라운드(페이지 감시)가 같이 쓴다.
 */
import { browser } from 'wxt/browser';
import { db } from './db';
import type { ContentStatus, ToContent } from './messages';
import type { JobKind, Settings } from './types';
import { IS_IG, SITE } from './platform';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitTabComplete(tabId: number, timeoutMs: number) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const t = await browser.tabs.get(tabId);
      if (t.status === 'complete') return true;
    } catch {
      return false;
    }
    await sleep(300);
  }
  return false;
}

async function status(tabId: number): Promise<ContentStatus | null> {
  try {
    return (await browser.tabs.sendMessage(tabId, { type: 'kx:status' } satisfies ToContent)) as ContentStatus;
  } catch {
    return null;
  }
}

export interface RunInTabOpts {
  url: string;
  kind: JobKind;
  jobId: number;
  settings: Settings;
  batch?: boolean;
  /** 수집 완료 대기 최대 시간 */
  timeoutMs?: number;
  keepTabOpen?: boolean;
  /** true를 돌려주면 지금 탭의 수집을 멈추고 돌아온다 (일괄 수집의 "멈추기") */
  shouldStop?: () => boolean;
}

export interface RunInTabResult {
  ok: boolean;
  count: number;
  error?: string;
}

export async function runInTab(o: RunInTabOpts): Promise<RunInTabResult> {
  const timeoutMs = o.timeoutMs ?? 5 * 60 * 1000;
  let tab: { id?: number } | null = null;
  try {
    tab = await browser.tabs.create({ url: o.url, active: false });
    const tabId = tab.id!;
    if (!(await waitTabComplete(tabId, 30000))) return { ok: false, count: 0, error: '페이지가 열리지 않았어요' };

    // 콘텐츠 스크립트 준비 대기
    let st: ContentStatus | null = null;
    for (let i = 0; i < 40 && !st; i++) {
      await sleep(500);
      st = await status(tabId);
    }
    if (!st) return { ok: false, count: 0, error: `${SITE}가 응답하지 않아요. 로그인돼 있는지 확인해 주세요` };

    // 팔로워/팔로잉은 목록 창이 필요: 프로필의 팔로워 링크 클릭을 시도 (팔로잉이면 탭 전환까지 끝난 뒤 응답이 온다)
    const listOpen = (p: ContentStatus['page']) => (IS_IG ? (o.kind === 'followers' ? p.followersOpen : p.followingOpen) : p.dialogOpen);
    if ((o.kind === 'followers' || o.kind === 'following') && !listOpen(st.page)) {
      const opened = (await browser.tabs.sendMessage(tabId, { type: 'kx:open-dialog', which: o.kind } satisfies ToContent).catch(() => null)) as { ok: boolean } | null;
      if (!opened?.ok) return { ok: false, count: 0, error: '팔로워 목록 창을 열지 못했어요' };
      st = await status(tabId);
      if (!st || !listOpen(st.page)) return { ok: false, count: 0, error: '팔로워 목록 창을 열지 못했어요' };
    }
    if (o.shouldStop?.()) return { ok: false, count: 0, error: '멈춤' };

    // 감시·묶음 작업도 첫 계정의 사진을 남겨 둔다
    if (st.page.avatar) {
      const j = await db.jobs.get(o.jobId);
      if (j && !j.avatar) await db.jobs.update(o.jobId, { avatar: st.page.avatar });
    }

    const r = (await browser.tabs.sendMessage(tabId, {
      type: 'kx:start',
      jobId: o.jobId,
      kind: o.kind,
      maxRows: o.settings.maxRows,
      scrollMinMs: o.settings.scrollMinMs,
      scrollMaxMs: o.settings.scrollMaxMs,
      idleRounds: o.settings.idleRounds,
      batch: o.batch,
    } satisfies ToContent)) as any;
    if (!r?.ok) return { ok: false, count: 0, error: r?.error ?? '시작하지 못했어요' };

    const start = Date.now();
    let last: ContentStatus | null = null;
    while (Date.now() - start < timeoutMs) {
      await sleep(1000);
      last = await status(tabId);
      if (!last) return { ok: false, count: 0, error: '탭과 연결이 끊겼어요' };
      if (!last.running) break;
      if (o.shouldStop?.()) break;
    }
    if (last?.running) {
      await browser.tabs.sendMessage(tabId, { type: 'kx:stop' } satisfies ToContent).catch(() => {});
      await sleep(800);
    }
    return { ok: true, count: last?.count ?? 0 };
  } catch (e: any) {
    return { ok: false, count: 0, error: String(e?.message ?? e) };
  } finally {
    if (tab?.id != null && !o.keepTabOpen) await browser.tabs.remove(tab.id).catch(() => {});
  }
}
