// 세로 스크린샷 (1080x1920, 9:16) 만들기. 앱 장터 상세페이지(검은망고 등)용.
// 준비: npx wxt build && sh dev/make-sim.sh && python -m http.server 5174 --directory .output/chrome-mv3
// 실행: node dev/tall-shots.mjs [컷 이름...]   → marketing/tall/*.png
// 크롬을 디버깅 포트로 띄워 실제 시간으로 기다린다 (dev/store-shots.mjs 와 같은 방식).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://localhost:5174';
const OUT = new URL('../marketing/tall/', import.meta.url);
const PORT = 9334;
// 파일 번호 = 보여 줄 순서. 첫 장이 대표 화면
const ORDER = ['dashboard', 'popup', 'data', 'views', 'leads', 'report', 'draw'];
// 'views' 는 예시 데이터에 조회수를 써 넣으므로 맨 마지막에 찍는다 (리포트 컷이 달라지지 않게)
const only = process.argv.slice(2);
const SHOTS = [...ORDER.filter((s) => s !== 'views'), 'views'].filter((s) => !only.length || only.includes(s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'tall-shots-'));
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

await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });

// 1) 예시 데이터 채우기 (스토어 모드: 아이디 가림). 채우고 나면 페이지가 스스로 다시 로드된다
await send('Page.navigate', { url: `${BASE}/sim-panel.html?store=1&plan=pro#/data` });
await waitFor(`sessionStorage.getItem('seeded') === 'store' && document.body.innerText.includes('2,340행')`);
console.log('예시 데이터 채움');

// 2) 컷마다 찍기
for (const shot of SHOTS) {
  await send('Page.navigate', { url: `${BASE}/tall-shot.html?shot=${shot}` });
  await waitFor(`document.title === 'ready'`);
  await sleep(1500); // 등장 애니메이션
  const { result } = await send('Page.captureScreenshot', { format: 'png' });
  const file = new URL(`${ORDER.indexOf(shot) + 1}-${shot}.png`, OUT);
  writeFileSync(file, Buffer.from(result.data, 'base64'));
  console.log('저장', file.pathname);
}

ws.close();
chrome.kill();
