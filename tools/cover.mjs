// node tools/cover.mjs: сохранить обложку 1200×1500. Нужен запущенный npm run dev.
// После запуска открой в браузере http://localhost:8150/?cover=1&gfx=high&save=1: страница сама пришлёт кадр.
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const s = createServer((q, r) => { const a = []; q.on('data', (d) => a.push(d)); q.on('end', () => { r.end(); if (q.method !== 'POST') return; const b = Buffer.concat(a); if (b.readUInt32BE(0) !== 0x89504e47) return; writeFileSync(new URL('../cover.png', import.meta.url), b); console.log('cover.png', b.length); s.close(); process.exit(0); }); }).listen(8154, '127.0.0.1');
setTimeout(() => { console.log('кадр не пришёл'); process.exit(1); }, 50000);
