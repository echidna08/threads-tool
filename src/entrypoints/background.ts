import { browser } from 'wxt/browser';
import { addRows, db } from '@/core/db';
import type { ToBackground } from '@/core/messages';
import { runDueWatches, runWatch } from '@/core/watch';
import { authConfigured, refreshEntitlement } from '@/core/auth';

const WATCH_ALARM = 'kx:watch-tick';
const LICENSE_ALARM = 'kx:license-tick';

/** 탭별로 진행 중인 (일괄 아닌) 작업. 탭이 닫히면 멈춤 처리 */
const activeByTab = new Map<number, number>();

async function sweepStale(note: string) {
  const stale = await db.jobs.where('status').equals('running').toArray();
  for (const j of stale) await db.jobs.update(j.id!, { status: 'stopped', note });
  const watches = await db.watches.toArray();
  for (const w of watches) if (w.running) await db.watches.update(w.id!, { running: false });
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: ToBackground, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'kx:create-job') {
      db.jobs
        .add(msg.job as any)
        .then((id) => sendResponse({ ok: true, id }))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }

    if (msg.type === 'kx:started') {
      const tabId = sender.tab?.id;
      if (tabId != null && !msg.batch) activeByTab.set(tabId, msg.jobId);
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === 'kx:rows') {
      addRows(msg.jobId, msg.rows)
        .then(async (n) => {
          // 읽고-더하고-쓰기 경쟁을 피하려고 modify 로 원자적으로 더한다
          if (n > 0) await db.jobs.where('id').equals(msg.jobId).modify((j) => { j.count = (j.count ?? 0) + n; });
          sendResponse({ ok: true, added: n });
        })
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }

    if (msg.type === 'kx:thumbs') {
      const t = Date.now();
      db.thumbs
        .bulkPut(msg.items.map((i) => ({ u: i.u, d: i.d, t })))
        .then(() => sendResponse({ ok: true }))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }

    if (msg.type === 'kx:finish') {
      const tabId = sender.tab?.id;
      if (tabId != null) activeByTab.delete(tabId);
      db.jobs
        .update(msg.jobId, { status: msg.status, finishedAt: Date.now(), note: msg.note })
        .then(() => sendResponse({ ok: true }))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }

    if (msg.type === 'kx:open-panel') {
      const url = browser.runtime.getURL('/panel.html') + (msg.hash ?? '');
      browser.tabs.create({ url }).then(() => sendResponse({ ok: true }));
      return true;
    }

    if (msg.type === 'kx:run-watch') {
      sendResponse({ ok: true });
      void runWatch(msg.watchId);
      return true;
    }
  });

  // 수집 중이던 탭이 닫히면 작업을 멈춤 처리
  browser.tabs.onRemoved.addListener((tabId) => {
    const jobId = activeByTab.get(tabId);
    if (jobId == null) return;
    activeByTab.delete(tabId);
    void db.jobs.where('id').equals(jobId).and((j) => j.status === 'running').modify({ status: 'stopped', finishedAt: Date.now(), note: '탭이 닫혀서 멈췄어요' });
  });

  // 페이지 감시: 5분마다 깨어나 기한이 된 감시를 실행
  browser.runtime.onInstalled.addListener(() => {
    browser.alarms.create(WATCH_ALARM, { periodInMinutes: 5 });
    void sweepStale('확장이 업데이트되면서 멈췄어요');
  });
  browser.runtime.onStartup?.addListener(() => {
    browser.alarms.create(WATCH_ALARM, { periodInMinutes: 5 });
    void sweepStale('브라우저가 다시 켜지면서 멈췄어요');
  });
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === WATCH_ALARM) void runDueWatches();
    if (a.name === LICENSE_ALARM && authConfigured) void refreshEntitlement().catch(() => {});
  });
  // 서비스워커가 새로 뜰 때 알람이 없으면 보장
  browser.alarms.get(WATCH_ALARM).then((a) => {
    if (!a) browser.alarms.create(WATCH_ALARM, { periodInMinutes: 5 });
  });
  // 이용권은 6시간마다 서버와 맞춘다 (만료·해지 반영)
  browser.alarms.get(LICENSE_ALARM).then((a) => {
    if (!a) browser.alarms.create(LICENSE_ALARM, { periodInMinutes: 360 });
  });
  if (authConfigured) void refreshEntitlement().catch(() => {});
});
