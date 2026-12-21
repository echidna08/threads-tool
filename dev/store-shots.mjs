// 크롬 웹스토어 스크린샷 5장 (1280x800) 만들기.
// 준비: npx wxt build && sh dev/make-sim.sh && python -m http.server 5174 --directory .output/chrome-mv3
// 실행: node dev/store-shots.mjs   → marketing/store/*.png
// 크롬을 디버깅 포트로 띄워 실제 시간으로 기다린다 (헤드리스 가상 시간으론 예시 데이터 채우기가 안 끝남).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// 인스타 추출기: PLATFORM=instagram node dev/store-shots.mjs (5175 포트에 .output-instagram/chrome-mv3, make-sim.sh .output-instagram/chrome-mv3)
const IG = process.env.PLATFORM === 'instagram';
const BASE = IG ? 'http://localhost:5175' : 'http://localhost:5174';
const OUT = new URL(IG ? '../marketing/store-ig/' : '../marketing/store/', import.meta.url);
const PORT = 9333;
const SHOTS = IG ? ['reels', 'report', 'popup', 'collectors', 'dashboard'] : ['dashboard', 'leads', 'popup', 'data', 'report'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'store-shots-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('크롬 디버깅 포트에 연결하지 못했어요');
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
const send = (method, params = {}) =>
  new Promise((r) => {
    const id = ++seq;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
async function waitFor(expr, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await evalJs(expr)) return true;
    await sleep(300);
  }
  throw new Error(`시간 초과: ${expr}`);
}

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

// 1) 예시 데이터 채우기 (스토어 모드: 아이디 가림). 채우고 나면 페이지가 스스로 다시 로드된다
await send('Page.navigate', { url: `${BASE}/sim-panel.html?store=1&plan=pro${IG ? '&ig=1' : ''}#/data` });
await waitFor(`sessionStorage.getItem('seeded') === 'store' && document.body.innerText.includes(${IG ? "'2,296행'" : "'2,340행'"})`);
console.log('예시 데이터 채움');

// 2) 컷마다 찍기
for (const [i, shot] of SHOTS.entries()) {
  await send('Page.navigate', { url: `${BASE}/store-shot.html?shot=${shot}${IG ? '&ig=1' : ''}` });
  await waitFor(`document.title === 'ready'`);
  await sleep(1200); // 등장 애니메이션
  const { result } = await send('Page.captureScreenshot', { format: 'png' });
  const file = new URL(`${i + 1}-${shot}.png`, OUT);
  writeFileSync(file, Buffer.from(result.data, 'base64'));
  console.log('저장', file.pathname);
}

ws.close();
chrome.kill();
