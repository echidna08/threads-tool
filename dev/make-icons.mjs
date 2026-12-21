// 확장 아이콘(public/icon/*.png)을 로고(src/components/brand-mark.tsx)와 같은 모양으로 만든다.
// 실행: node dev/make-icons.mjs  (크롬 헤드리스로 SVG를 투명 배경 PNG로 찍음)
//       PLATFORM=instagram node dev/make-icons.mjs → public-instagram/icon (가운데 줄 분홍)
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9334;
const SIZES = [16, 32, 48, 96, 128];
const IG = process.env.PLATFORM === 'instagram';
const INK = '#171717', PAPER = '#ffffff', MARK = IG ? '#ff5c8a' : '#cdf24a';
const OUT = IG ? '../public-instagram/icon/' : '../public/icon/';

// 16px에선 줄이 뭉개지니 형광펜 띠 하나만
const svg = (n) =>
  n <= 16
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${INK}"/><rect x="6" y="12" width="20" height="8" rx="2" fill="${MARK}"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${INK}"/><rect x="8" y="8.6" width="16" height="2.6" rx="1.3" fill="${PAPER}" opacity="0.55"/><rect x="6.5" y="13.2" width="19" height="5.6" rx="1.6" fill="${MARK}"/><rect x="8" y="14.7" width="12" height="2.6" rx="1.3" fill="${INK}"/><rect x="8" y="20.8" width="11" height="2.6" rx="1.3" fill="${PAPER}" opacity="0.55"/></svg>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'icons-'))}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(200);
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  pending.get(m.id)?.(m);
  pending.delete(m.id);
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

mkdirSync(new URL(OUT, import.meta.url), { recursive: true });
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
for (const n of SIZES) {
  await send('Emulation.setDeviceMetricsOverride', { width: n, height: n, deviceScaleFactor: 1, mobile: false });
  const html = `<html><body style="margin:0;background:transparent">${svg(n)}</body></html>`;
  await send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(html).toString('base64') });
  await sleep(300);
  const { result } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } });
  writeFileSync(new URL(`${OUT}${n}.png`, import.meta.url), Buffer.from(result.data, 'base64'));
  console.log('icon', n);
}
ws.close();
chrome.kill();
