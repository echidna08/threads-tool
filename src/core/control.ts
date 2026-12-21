/** 팝업/제어판에서 스레드(인스타) 탭을 찾아 수집을 시작·중지·조회하는 공용 함수 */
import { browser, type Browser } from 'wxt/browser';
import type { ContentStatus, ToBackground, ToContent } from './messages';

export type Tab = Browser.tabs.Tab;
import type { Job, JobKind } from './types';
import { getSettings } from './settings';
import { labelFor } from '@/platforms/current';
import { PLATFORM, SITE, TAB_MATCH, TAB_RE } from './platform';

/** 이 확장이 다루는 사이트의 탭 (스레드 추출기는 스레드, 인스타 추출기는 인스타) */
export async function findSiteTab(preferActive = true): Promise<Tab | null> {
  if (preferActive) {
    const [active] = await browser.tabs.query({ active: true, currentWindow: true });
    if (active?.url && TAB_RE.test(active.url)) return active as any;
  }
  const tabs = await browser.tabs.query({ url: TAB_MATCH });
  return (tabs[0] as any) ?? null;
}

export async function tabStatus(tabId: number): Promise<ContentStatus | null> {
  try {
    const r = await browser.tabs.sendMessage(tabId, { type: 'kx:status' } satisfies ToContent);
    return (r as ContentStatus) ?? null;
  } catch {
    return null; // 콘텐츠 스크립트 미주입 (설치 직후 새로고침 필요)
  }
}

export async function startJob(tabId: number, kind: JobKind, keyword = ''): Promise<{ ok: true; jobId: number } | { ok: false; error: string }> {
  const st = await tabStatus(tabId);
  if (!st) return { ok: false, error: `${SITE} 탭을 새로고침한 뒤 다시 눌러 주세요.` };
  if (st.running) return { ok: false, error: '이미 모으고 있어요. 끝나면 다시 시작해 주세요.' };
  const settings = await getSettings();
  const kw = keyword.trim();
  const job: Omit<Job, 'id'> = {
    platform: PLATFORM,
    kind,
    label: labelFor(kind, st.page) + (kw ? ` · "${kw}"` : ''),
    sourceUrl: st.page.url,
    status: 'running',
    count: 0,
    createdAt: Date.now(),
    keyword: kw || undefined,
    avatar: st.page.avatar || undefined,
  };
  const created = (await browser.runtime.sendMessage({ type: 'kx:create-job', job } satisfies ToBackground)) as any;
  if (!created?.ok) return { ok: false, error: created?.error ?? '작업을 만들지 못했어요. 다시 시도해 주세요.' };
  const jobId = created.id as number;
  let r: any;
  try {
    r = await browser.tabs.sendMessage(tabId, {
      type: 'kx:start',
      jobId,
      kind,
      maxRows: settings.maxRows,
      scrollMinMs: settings.scrollMinMs,
      scrollMaxMs: settings.scrollMaxMs,
      idleRounds: settings.idleRounds,
      keyword: kw || undefined,
    } satisfies ToContent);
  } catch (e: any) {
    r = { ok: false, error: `${SITE} 탭과 연결이 끊겼어요. 탭을 새로고침한 뒤 다시 눌러 주세요.` };
  }
  if (!r?.ok) {
    // 시작 못 한 작업은 '모으는 중'으로 남지 않게 바로 정리
    await browser.runtime
      .sendMessage({ type: 'kx:finish', jobId, status: 'error', note: r?.error ?? '시작하지 못했어요' } satisfies ToBackground)
      .catch(() => {});
    return { ok: false, error: r?.error ?? '시작하지 못했어요. 다시 시도해 주세요.' };
  }
  return { ok: true, jobId };
}

export async function stopJob(tabId: number) {
  try {
    await browser.tabs.sendMessage(tabId, { type: 'kx:stop' } satisfies ToContent);
  } catch {
    /* ignore */
  }
}

export async function openPanel(hash = '#/') {
  await browser.runtime.sendMessage({ type: 'kx:open-panel', hash } satisfies ToBackground);
}

/**
 * 사진 사본이 없는 계정을 열린 스레드 탭에 맡겨 채운다 (제어판을 열 때 한 번).
 * 확장 화면에서는 스레드 사진이 막히므로, 사진이 잘 열리는 스레드 탭이 대신 만든다. 주소가 이미 만료된 건 못 살린다.
 */
export async function backfillThumbs(limit = 600) {
  const tab = await findSiteTab(false);
  if (!tab?.id) return;
  const { db } = await import('./db');
  const have = new Set((await db.thumbs.toCollection().primaryKeys()) as string[]);
  const items: { u: string; url: string }[] = [];
  const seen = new Set<string>();
  // 최근에 모은 것부터
  await db.rows
    .orderBy('id')
    .reverse()
    .until(() => items.length >= limit)
    .each((r) => {
      const u = String(r.data.username ?? '');
      const url = String(r.data.profile_pic_url ?? '');
      if (!u || !url || have.has(u) || seen.has(u)) return;
      seen.add(u);
      items.push({ u, url });
    });
  if (items.length) await browser.tabs.sendMessage(tab.id, { type: 'kx:make-thumbs', items } satisfies ToContent).catch(() => {});
}
