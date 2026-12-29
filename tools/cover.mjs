// node tools/cover.mjs: сохранить cover.png (1200×1500) и banner.png (1920×1080). Нужен запущенный npm run dev.
// После запуска открой http://localhost:8150/?cover=1&gfx=high&save=1 в окне 992×1060 и то же с &wide=1 в окне 1712×650: страница сама пришлёт кадр.
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const left = new Set(['cover', 'banner']);
const s = createServer((q, r) => { const a = []; q.on('data', (d) => a.push(d)); q.on('end', () => { r.end(); const n = q.url.slice(1), b = Buffer.concat(a); if (q.method !== 'POST' || !left.has(n) || b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) return; writeFileSync(new URL(`../${n}.png`, import.meta.url), b); console.log(n, b.length); left.delete(n); if (!left.size) process.exit(0); }); }).listen(8154, '127.0.0.1');
setTimeout(() => { console.log('не пришло:', ...left); process.exit(1); }, 150000);
