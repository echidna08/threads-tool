/** 페이지 감시 실행 로직 (백그라운드에서 호출) */
import { browser } from 'wxt/browser';
import { db, jobKeys } from './db';
import { runInTab } from './runner';
import { getSettings } from './settings';
import { KIND_META, type Watch } from './types';
import { PLATFORM } from './platform';

let busy = false;

export function isDue(w: Watch, now = Date.now()) {
  if (!w.enabled) return false;
  if (!w.lastRunAt) return true;
  return now - w.lastRunAt >= w.intervalMin * 60 * 1000;
}

export async function runDueWatches() {
  const all = await db.watches.toArray();
  const due = all.filter((w) => isDue(w));
  for (const w of due) await runWatch(w.id!);
}

export async function runWatch(watchId: number): Promise<void> {
  if (busy) return;
  const w = await db.watches.get(watchId);
  if (!w) return;
  busy = true;
  await db.watches.update(watchId, { running: true, lastError: undefined });
  try {
    const settings = await getSettings();
    const jobId = (await db.jobs.add({
      platform: PLATFORM,
      kind: w.kind,
      label: `[감시] ${w.label}`,
      sourceUrl: w.url,
      status: 'running',
      count: 0,
      createdAt: Date.now(),
    } as any)) as number;

    const r = await runInTab({ url: w.url, kind: w.kind, jobId, settings, batch: true, timeoutMs: 6 * 60 * 1000 });
    // batch 모드라 여기서 작업 종료 처리
    await db.jobs.update(jobId, { status: r.ok ? 'done' : 'error', finishedAt: Date.now(), note: r.error });

    const rows = await db.rows.where('jobId').equals(jobId).toArray();
    const count = rows.length;
    const diff: Watch['lastDiff'] = { added: 0, removed: 0, followerDelta: null };
    if (w.lastJobId) {
      const prev = await jobKeys(w.lastJobId);
      const cur = new Set(rows.map((x) => x.key));
      for (const k of cur) if (!prev.has(k)) diff.added++;
      for (const k of prev) if (!cur.has(k)) diff.removed++;
      if (w.kind === 'profile') {
        const prevRow = (await db.rows.where('jobId').equals(w.lastJobId).first())?.data as any;
        const curRow = rows[0]?.data as any;
        if (prevRow?.follower_count != null && curRow?.follower_count != null) {
          diff.followerDelta = Number(curRow.follower_count) - Number(prevRow.follower_count);
        }
      }
    }

    await db.watches.update(watchId, {
      running: false,
      lastRunAt: Date.now(),
      lastJobId: r.ok ? jobId : w.lastJobId,
      prevCount: w.lastCount,
      lastCount: r.ok ? count : w.lastCount,
      lastDiff: r.ok ? diff : w.lastDiff,
      lastError: r.ok ? undefined : r.error,
    });

    const changed = r.ok && w.lastJobId && (w.kind === 'profile' ? !!diff.followerDelta : diff.added || diff.removed);
    if (changed) {
      const parts: string[] = [];
      if (diff.followerDelta != null && diff.followerDelta !== 0) parts.push(`팔로워 ${diff.followerDelta > 0 ? '+' : ''}${diff.followerDelta.toLocaleString()}`);
      if (w.kind !== 'profile') {
        if (diff.added) parts.push(`새로 ${diff.added.toLocaleString()}`);
        if (diff.removed) parts.push(`빠짐 ${diff.removed.toLocaleString()}`);
      }
      try {
        await browser.notifications.create(`watch-${watchId}-${Date.now()}`, {
          type: 'basic',
          iconUrl: browser.runtime.getURL('/icon/128.png'),
          title: `${w.label}에 변화가 있어요`,
          message: `${KIND_META[w.kind].label} · ${parts.join(', ')}`,
        });
      } catch {
        /* 알림 권한 없음 */
      }
    }
  } catch (e: any) {
    await db.watches.update(watchId, { running: false, lastRunAt: Date.now(), lastError: String(e?.message ?? e) });
  } finally {
    busy = false;
  }
}
