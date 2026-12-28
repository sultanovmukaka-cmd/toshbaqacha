// node tools/frame.mjs: готовая сборка dist в рамке, как на площадке. http://localhost:8152, игра с другого адреса (8153).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', txt: 'text/plain' };
const flags = 'allow-scripts allow-same-origin allow-pointer-lock';
const csp = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; sandbox ${flags}`;
createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><script>window.log=[];addEventListener('message',e=>log.push(e.data))</script><iframe sandbox="${flags}" allow="fullscreen; gamepad" referrerpolicy="no-referrer" src="http://localhost:8153/index.html?tz_lang=uz"></iframe>`); }).listen(8152);
createServer(async (q, r) => { const f = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'; try { if (!/^[\w.-]+$/.test(f)) throw 0; const b = await readFile(new URL(`../dist/${f}`, import.meta.url)); r.setHeader('content-type', type[f.split('.').pop()] ?? 'application/octet-stream'); r.setHeader('content-security-policy', csp); r.setHeader('x-content-type-options', 'nosniff'); r.end(b); } catch { r.statusCode = 404; r.end(); } }).listen(8153);
console.log('http://localhost:8152');
