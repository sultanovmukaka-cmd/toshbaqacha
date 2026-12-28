import { type Input, noInput, type Sim } from './sim.ts';
/** Автоигрок для проверок. skill 0..1: как часто вовремя замечает угрозу и как быстро жмёт. */
export function makeBot(skill: number, r: () => number) {
  let tap = 0, side = 1, seen = new Map<object, boolean>(), stuck = 0, detour = 0, last = 0;
  const notice = (o: object) => { if (!seen.has(o)) seen.set(o, r() < skill); return seen.get(o)!; };
  return (s: Sim, dt: number): Input => {
    const i = noInput(); i.my = 1; i.hurry = s.stamina > 0.6; tap -= dt;
    if (s.state === 'caught') { if (tap <= 0) { i.mash = true; tap = 0.16 + (1 - skill) * 0.3; } return i; }
    if (s.state === 'flipped') { if (tap <= 0) { side = -side; i.left = side < 0; i.right = side > 0; tap = 0.18 + (1 - skill) * 0.25; } return i; }
    stuck = s.d - last < 0.004 ? stuck + dt : Math.max(0, stuck - dt); last = s.d; if (stuck > 0.5) { detour = 1.1; side = s.x > 0 ? -1 : 1; stuck = 0; } detour -= dt;
    i.yaw = detour > 0 ? side * 1.4 : Math.max(-0.5, Math.min(0.5, -s.x * 0.03)); const kid = s.kids.find((k) => k.state === 'flipped' && k.d > s.d && k.d < s.d + 9 && Math.abs(k.x - s.x) < 7); if (kid && detour <= 0) i.yaw = Math.atan2(kid.x - s.x, kid.d - s.d);
    for (const g of s.gulls) if (g.mode !== 'dive') seen.delete(g); else if (g.target < 0 && g.t > s.level.dive * 0.55 && notice(g)) i.hide = true;
    for (const b of s.balls) if (!b.down && b.t > b.T * 0.6 && Math.hypot(b.x - s.x, b.d - s.d) < 4 && notice(b)) i.hide = true;
    // Строчка ракушек: прячемся, когда она уже близко. От тарелок рывок не нужен, тоже ложимся.
    const line = s.raid?.kind === 'strafe' && s.raid.t > 1.1 && Math.hypot(s.raid.x - s.x, s.raid.d - s.d) < 7 && s.raid.t < 3.2; if (line && !s.swim && notice(s.raid!)) i.hide = true;
    for (const q of s.shots) if (!q.dead && q.kind === 'disc' && Math.abs(q.d - s.d) < 1.6 && Math.abs(q.x - s.x) < 6 && (s.x - q.x) * q.vx > 0 && notice(q)) i.hide = true;
    for (const c of s.crabs) if (c.mode === 'lunge' || (c.mode === 'raise' && c.t < 0.12)) { if (notice(c)) { i.hide = false; i.dodge = true; } } else if (c.mode === 'rest') seen.delete(c);
    for (const f of s.fish) if (f.mode === 'lunge' && Math.hypot(f.x - s.x, f.d - s.d, f.y - s.y) < 6 && notice(f)) { i.mx = 1; i.dodge = true; }
    if (s.d > 124 && s.d < 154 && s.wave - s.d > -0.2 && s.wave - s.d < 2.6) i.hide = true;
    i.pitch = s.d > 150 ? -0.15 : 0; return i;
  };
}
