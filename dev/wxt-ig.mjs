// 인스타 추출기 빌드: node dev/wxt-ig.mjs [build|zip]  (윈도우 npm 스크립트에서 환경변수 앞붙이기가 안 돼서 대신 띄워 준다)
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const p = spawn('npx', ['wxt', ...args], { stdio: 'inherit', shell: true, env: { ...process.env, PLATFORM: 'instagram' } });
p.on('exit', (code) => process.exit(code ?? 0));
