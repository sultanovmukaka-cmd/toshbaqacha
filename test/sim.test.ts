import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL, noInput, SHORE, Sim } from '../src/sim.ts';
const DT = 1 / 60;
test('кто стоит на месте, тот не выигрывает', () => { const s = new Sim(1); while (s.state !== 'over' && s.time < 600) { s.step(DT, noInput()); s.events.length = 0; } assert.equal(s.state, 'over'); });
test('чайка не берёт спрятавшегося и берёт зазевавшегося', () => {
  for (const hide of [true, false]) { const s = new Sim(0); s.crabs = []; s.kids = []; const seen = new Set<string>(); while (s.time < 40 && !seen.has('caught')) { s.step(DT, { ...noInput(), hide: hide || s.time < 0 }); for (const e of s.events.splice(0)) seen.add(e.type); } assert.equal(seen.has('caught'), !hide); assert.ok(seen.has('gullwarn')); }
});
test('перевёрнутый встаёт только на чередование', () => {
  const s = new Sim(0); s.state = 'flipped'; for (let k = 0; k < 20; k++) s.step(DT, { ...noInput(), left: true }); assert.equal(s.state, 'flipped');
  for (let k = 0; k < 6; k++) s.step(DT, { ...noInput(), left: k % 2 === 1, right: k % 2 === 0 }); assert.equal(s.state, 'free');
});
test('волна отбрасывает, нырок спасает', () => {
  for (const hide of [true, false]) { const s = new Sim(0); s.d = SHORE + 12; s.y = -0.4; s.wave = s.d + 1.5; let type = ''; for (let k = 0; k < 60; k++) { s.step(DT, { ...noInput(), hide }); for (const e of s.events.splice(0)) if (e.type === 'wave' || e.type === 'under') type = e.type; } assert.equal(type, hide ? 'under' : 'wave'); }
});
test('пляж проходим на всей ширине', () => { for (let l = 0; l < 3; l++) { const b = new Sim(l).beach; for (let d = 0; d < GOAL; d += 0.5) for (let x = -28; x <= 28; x++) assert.ok(Math.abs(b.height(x, d + 0.5) - b.height(x, d)) < 0.8, `обрыв ${x} ${d}`); } });

/** Держит черепашонка на открытом месте и собирает события налётов. */
function raids(sec: number, hide: boolean, d = 40) { const s = new Sim(1); s.crabs = []; s.kids = []; s.gulls = []; s.d = s.best = d; s.x = 12; s.y = s.beach.height(s.x, s.d); const seen: Record<string, number> = {}; let low = 1, most = 0; while (s.time < sec) { s.step(DT, { ...noInput(), hide, left: Math.floor(s.time * 8) % 2 === 0, right: Math.floor(s.time * 8) % 2 === 1 }); s.x = 12; s.d = d; low = Math.min(low, s.hp); most = Math.max(most, s.shots.length); for (const e of s.events.splice(0)) seen[e.type] = (seen[e.type] ?? 0) + 1; } return { seen, low, most, s }; }
test('налёт бьёт стоящего на открытом месте, спрятавшегося не трогает', () => { const open = raids(90, false), dug = raids(90, true); assert.ok(open.seen.hit! > 0); assert.equal(dug.seen.hit, undefined); assert.equal(dug.low, 1); assert.ok(dug.seen.near! > 0); for (const k of ['raidstrafe', 'raidcross', 'raidsalvo']) assert.ok(open.seen[k], k); assert.ok(open.most < 40, `снарядов ${open.most}`); });
test('под зонтом ракушки не достают', () => { const s = new Sim(1), u = s.beach.shade[1]!; s.crabs = []; s.gulls = []; s.kids = []; s.d = s.best = u.d + 1; s.x = u.x + 1; let hits = 0, tock = 0; while (s.time < 60) { s.step(DT, noInput()); s.x = u.x + 1; s.d = u.d + 1; s.balls = []; for (const e of s.events.splice(0)) { if (e.type === 'hit' && e.by === 'shell') hits++; if (e.type === 'tock') tock++; } } assert.equal(hits, 0); assert.ok(tock > 0); });
test('налёт заранее предупреждает, здоровье восстанавливается', () => { const s = new Sim(2); s.crabs = []; s.gulls = []; s.kids = []; s.d = s.best = 40; s.x = 12; let warn = -1, first = -1; while (s.time < 40 && first < 0) { s.step(DT, noInput()); for (const e of s.events.splice(0)) { if (e.type.startsWith('raid') && warn < 0) warn = s.time; if (['spurt', 'throw'].includes(e.type) && warn >= 0 && first < 0) first = s.time; } } assert.ok(first - warn > 1.3); s.hp = 0.3; s.raid = null; s.shots = []; s.d = 2; for (let k = 0; k < 240; k++) s.step(DT, noInput()); assert.ok(s.hp > 0.9); });
