import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBot } from '../src/bot.ts';
import { GOAL, LEVELS, noInput, rng, SHORE, Sim } from '../src/sim.ts';
const DT = 1 / 60;
function play(level: number, seed: number, skill: number) { const s = new Sim(level, 1 + level * 77), r = rng(seed); s.r = rng(seed + 5); const bot = makeBot(skill, r); while (s.state !== 'won' && s.state !== 'over' && s.time < 900) { s.step(DT, bot(s, DT)); assert.ok(Number.isFinite(s.x + s.d + s.y), 'координаты сломались'); s.events.length = 0; } return s; }
const l = Number(process.env.LEVEL ?? 0);
test(`уровень ${l + 1}: внимательный игрок проходит`, () => {
  for (const skill of [0.9, 0.6, 0.3]) { const runs = Array.from({ length: 16 }, (_, k) => play(l, k + 1, skill)), won = runs.filter((s) => s.state === 'won'); const avg = (f: (s: Sim) => number) => (runs.reduce((a, s) => a + f(s), 0) / runs.length).toFixed(1);
    console.log(`уровень ${l + 1}, навык ${skill}: победы ${won.length}/16, время ${avg((s) => s.time)} с, потеряно жизней ${avg((s) => LEVELS[l]!.lives - s.lives)}, спасено ${avg((s) => s.rescued)}, дошло ${avg((s) => s.reached)}, счёт ${avg((s) => s.score().total)}, звёзды ${avg((s) => s.stars())}`);
    assert.ok(runs.every((s) => s.time < 900), 'застрял'); if (skill === 0.9) assert.ok(won.length >= 13); }
});
