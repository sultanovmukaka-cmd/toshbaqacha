// Логика игры без графики. Единица длины: 10 см. d растёт от гнезда к океану, x вбок, y вверх, вода на y = 0.
export const SHORE = 130, GOAL = 280, HALF = 28;
export const CHECKPOINTS = [0, 48, 92, SHORE + 24];

export interface Input { mx: number; my: number; yaw: number; pitch: number; hurry: boolean; hide: boolean; dodge: boolean; left: boolean; right: boolean; mash: boolean }
export const noInput = (): Input => ({ mx: 0, my: 0, yaw: 0, pitch: 0, hurry: false, hide: false, dodge: false, left: false, right: false, mash: false });

export interface Level { lives: number; gulls: number; gullEvery: number; dive: number; ballEvery: number; crabs: number; fishEvery: number; mash: number; mult: number; raidEvery: number; hit: number }
export const LEVELS: Level[] = [
  { lives: 5, gulls: 3, gullEvery: 9, dive: 2.3, ballEvery: 12, crabs: 7, fishEvery: 8, mash: 8, mult: 1, raidEvery: 5.5, hit: 0.24 },
  { lives: 4, gulls: 4, gullEvery: 6.5, dive: 2, ballEvery: 8, crabs: 11, fishEvery: 6, mash: 10, mult: 1.5, raidEvery: 4.6, hit: 0.3 },
  { lives: 3, gulls: 5, gullEvery: 5, dive: 1.75, ballEvery: 6, crabs: 15, fishEvery: 4.8, mash: 11, mult: 2, raidEvery: 3.8, hit: 0.34 },
];

export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

export type PropKind = 'log' | 'cross' | 'castle' | 'bucket' | 'umbrella' | 'rock' | 'bottle' | 'sandal' | 'chair';
export interface Prop { kind: PropKind; x: number; d: number; rot: number; size: number; solid: [number, number, number][] }
export interface Pit { x: number; d: number; r: number; deep: number }
export interface Spot { x: number; d: number; r: number }

/** Пляж уровня: рельеф, предметы, заросли. Одинаковый при одинаковом seed. */
export class Beach {
  pits: Pit[] = []; props: Prop[] = []; kelp: Spot[] = []; jelly: (Spot & { y: number })[] = []; shade: Spot[] = [];
  constructor(seed: number) {
    const r = rng(seed), side = () => (r() * 2 - 1) * (HALF - 3);
    // Следы людей: цепочки ямок поперёк и вдоль пляжа.
    for (let k = 0; k < 7; k++) {
      let x = side(), d = 14 + r() * 95; const a = r() * Math.PI * 2;
      for (let i = 0; i < 9; i++) { const s = i % 2 ? 0.8 : -0.8; this.pits.push({ x: x + Math.cos(a) * s, d: d - Math.sin(a) * s, r: 1.5 + r() * 0.3, deep: 0.5 }); x += Math.sin(a) * 4.6; d += Math.cos(a) * 4.6; if (d < 10 || d > SHORE - 10) break; }
    }
    // Окопы, которые вырыли дети.
    for (const d of [34, 70, 104]) { const x0 = side() * 0.6; for (let i = -5; i <= 5; i++) this.pits.push({ x: x0 + i * 1.7, d: d + Math.sin(i * 0.9) * 0.9, r: 1.9, deep: 0.55 }); }
    for (const d of [30, 63, 96]) { const x = side() * 0.5; this.shade.push({ x, d, r: 5 }); this.add('umbrella', x, d, r() * 6, 1); this.add('chair', x + 3.2, d + 1.5, r() * 0.8 - 0.4, 1); }
    const put = (kind: PropKind, n: number, from: number, to: number) => {
      for (let i = 0; i < n; i++) for (let t = 0; t < 20; t++) {
        const x = side(), d = from + r() * (to - from), size = 0.8 + r() * 0.5;
        if (this.props.some((p) => Math.hypot(p.x - x, p.d - d) < (p.kind === 'umbrella' ? 7 : 4.5))) continue;
        this.add(kind, x, d, r() * Math.PI * 2, size); break;
      }
    };
    put('cross', 16, 14, SHORE - 14); put('log', 7, 14, SHORE - 8); put('castle', 5, 40, SHORE - 14); put('rock', 9, 12, SHORE + 4);
    put('bucket', 4, 24, 110); put('bottle', 6, 10, SHORE - 6); put('sandal', 5, 16, 100);
    for (let i = 0; i < 26; i++) this.kelp.push({ x: side(), d: SHORE + 34 + r() * 108, r: 1.8 });
    for (let i = 0; i < 26; i++) { const d = SHORE + 42 + r() * 100; this.jelly.push({ x: side(), d, r: 0.9, y: -1.5 - r() * 8 }); }
  }
  private add(kind: PropKind, x: number, d: number, rot: number, size: number) {
    const c = Math.cos(rot), s = Math.sin(rot); const at = (u: number, v: number, q: number): [number, number, number] => [x + u * c + v * s, d + u * s - v * c, q];
    const solid = { log: [-2.4, -1.2, 0, 1.2, 2.4].map((u) => at(u * size, 0, 0.75 * size)), cross: [at(0, 0, 0.55)], castle: [at(0, 0, 1.9 * size)], bucket: [at(0, 0, 1 * size)], umbrella: [at(0, 0, 0.35)], rock: [at(0, 0, 1.05 * size)], bottle: [at(0, 0, 0.45), at(0.9, 0, 0.35)], sandal: [at(-0.6, 0, 0.6), at(0.6, 0, 0.6)], chair: [at(-1.4, -1.6, 0.25), at(1.4, -1.6, 0.25), at(-1.4, 1.6, 0.25), at(1.4, 1.6, 0.25)] }[kind];
    this.props.push({ kind, x, d, rot, size, solid });
  }
  private near = new Map<number, Pit[]>();
  /** Ямы рядом с полосой d: высоту спрашивают тысячи раз за кадр. */
  private pitsAt(d: number) { const k = Math.floor(d / 4); let a = this.near.get(k); if (!a) this.near.set(k, (a = this.pits.filter((p) => p.d > k * 4 - 3.2 && p.d < k * 4 + 7.2))); return a; }
  height(x: number, d: number) {
    const t = clamp(d / SHORE, 0, 1);
    let h = d < SHORE ? 9 * Math.pow(1 - t, 1.25) : -15 * smooth(0, 62, d - SHORE) - 0.035 * (d - SHORE);
    const rough = d < SHORE ? 1 - smooth(SHORE - 26, SHORE - 4, d) * 0.92 : 0.08 + smooth(SHORE + 10, SHORE + 50, d) * 1.6;
    h += (noise(x * 0.11 + 7, d * 0.13) - 0.5) * 2 * rough + (noise(x * 0.42, d * 0.4 + 31) - 0.5) * 0.42 * rough;
    h += smooth(HALF - 4, HALF + 26, Math.abs(x)) * 5 * (1 - smooth(SHORE - 60, SHORE, d));
    if (d < SHORE) {
      let cut = 0, rim = 0; // ямы не складываются: иначе на пересечении следов получались обрывы
      for (const p of this.pitsAt(d)) { const ad = d - p.d; if (ad > 3.1 || ad < -3.1) continue; const q = Math.hypot(x - p.x, ad) / p.r; if (q < 1) cut = Math.max(cut, p.deep * (1 - q * q) ** 1.5); if (q < 1.6) rim = Math.max(rim, 0.1 * Math.max(0, 1 - Math.abs(q - 1) / 0.6)); }
      h += rim * (1 - Math.min(1, cut * 5)) - cut;
    }
    return h;
  }
}

export type Kind = 'gull' | 'crab' | 'ball' | 'fish' | 'wave' | 'shell' | 'disc';
export interface Gull { id: number; mode: 'circle' | 'dive' | 'carry' | 'leave'; x: number; d: number; y: number; t: number; a: number; sx: number; sd: number; sy: number; ax: number; ad: number; target: number; prey: number; heading: number }
export interface Crab { x: number; d: number; hx: number; hd: number; mode: 'idle' | 'chase' | 'raise' | 'lunge' | 'hold' | 'rest'; t: number; dx: number; dd: number; face: number }
export interface Ball { x: number; d: number; y: number; t: number; T: number; down: boolean; vx: number; vd: number; vy: number; spin: number }
export interface Fish { x: number; d: number; y: number; vx: number; vd: number; vy: number; mode: 'warn' | 'lunge' | 'hold' | 'gone'; t: number; side: number }
export interface Kid { x: number; d: number; y: number; speed: number; phase: number; yaw: number; state: 'crawl' | 'flipped' | 'taken' | 'swim' | 'gone'; t: number }
/** Летящая мелочь: ракушка сверху или тарелка сбоку. dead > 0: уже упала. */
export interface Shot { kind: 'shell' | 'disc'; x: number; d: number; y: number; vx: number; vd: number; vy: number; t: number; spin: number; dead: number; near: boolean }
/** Налёт: strafe — стая проходит над головой и сыплет ракушки строчкой, cross — тарелки летят поперёк пляжа, salvo — мячи накрывают площадь. */
export interface Raid { kind: 'strafe' | 'cross' | 'salvo'; t: number; x: number; d: number; ux: number; ud: number; n: number; next: number; birds: number }
export const RAID_WARN = 1.5, RAID_SPEED = 13, RAID_REACH = 15, RAID_FALL = 0.6;
export interface Event { type: string; x?: number; d?: number; by?: Kind }

export class Sim {
  beach: Beach; level: Level; r: () => number; time = 0; events: Event[] = [];
  x = 0; d = 1.5; y = 0; yaw = 0; pitch = 0; speed = 0; gait = 0; stamina = 1; tired = false;
  state: 'free' | 'flipped' | 'caught' | 'fall' | 'dead' | 'won' | 'over' = 'free';
  hidden = 0; hiding = false; swim = false; dodgeT = 0; dodgeX = 0; dodgeD = 0; safeT = 3; stung = 0; kx = 0; kd = 0; vy = 0;
  flips = 0; lastFlip = 0; by: Kind = 'gull'; holder = 0; got = 0; need = 8; holdT = 0; stateT = 0;
  lives: number; best = 0; rescued = 0; reached = 0; lost = 0;
  gulls: Gull[] = []; crabs: Crab[] = []; balls: Ball[] = []; fish: Fish[] = []; kids: Kid[] = [];
  wave = SHORE + 30; waveT = 0; private gullT = 7; private ballT = 9; private fishT = 3;
  /** Здоровье: восстанавливается, если несколько секунд не попадали. press — насколько прижали огнём. */
  born = 0; hp = 1; hpT = 0; press = 0; close = 0; pushed = false; shots: Shot[] = []; raid: Raid | null = null; private raidT = 2.5; private lastRaid = '';
  index: number;
  constructor(index: number, seed = 1 + index * 77) {
    this.index = index;
    const L = this.level = LEVELS[index]!; this.r = rng(seed * 991); this.beach = new Beach(seed); this.lives = L.lives; const r = this.r;
    for (let i = 0; i < L.gulls; i++) this.gulls.push({ id: i, mode: 'circle', x: 0, d: 20, y: 18, t: 0, a: (i / L.gulls) * 6.283, sx: 0, sd: 0, sy: 0, ax: 0, ad: 0, target: -1, prey: -1, heading: 0 });
    for (let i = 0; i < L.crabs; i++) { const x = (r() * 2 - 1) * (HALF - 8), d = 24 + ((i + r()) / L.crabs) * (SHORE - 34); this.crabs.push({ x, d, hx: x, hd: d, mode: 'idle', t: r() * 3, dx: 0, dd: 0, face: r() * 6 }); }
    for (let i = 0; i < 34; i++) this.kids.push({ x: (r() * 2 - 1) * 15, d: -1 + r() * 13, y: 0, speed: 1.5 + r() * 1.1, phase: r() * 6, yaw: 0, state: 'crawl', t: 0 });
    // Первые перевёрнутые лежат рядом с дорогой: на них игрок учится помогать.
    for (const [x, d] of [[2.2, 11], [-4, 26], [7, 45], [-8, 66], [5, 88], [-3, 108]] as const) this.kids.push({ x: x + r() * 2 - 1, d, y: 0, speed: 1.5, phase: r() * 6, yaw: 0, state: 'flipped', t: 0 });
    this.y = this.beach.height(this.x, this.d);
  }
  private emit(type: string, x?: number, d?: number, by?: Kind) { this.events.push({ type, x, d, by }); }
  shaded(x: number, d: number) { return this.beach.shade.some((s) => Math.hypot(s.x - x, s.d - d) < s.r); }
  inKelp() { return this.swim && this.beach.kelp.some((k) => Math.hypot(k.x - this.x, k.d - this.d) < k.r); }
  get immune() { return this.safeT > 0 || this.dodgeT > 0 || this.state !== 'free'; }
  get progress() { return clamp(this.best / GOAL, 0, 1); }
  score() {
    const won = this.state === 'won'; const parts = { goal: won ? 1000 : Math.round(this.progress * 500), rescued: this.rescued * 150, close: this.close * 10, reached: this.reached * 20, lives: won ? this.lives * 100 : 0, time: won ? Math.max(0, Math.round((210 - this.time + this.born) * 5)) : 0 };
    return { ...parts, mult: this.level.mult, total: Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * this.level.mult) };
  }
  stars() { return this.state !== 'won' ? 0 : 1 + Number(this.rescued >= 4) + Number(this.lives >= this.level.lives - 1); }

  step(dt: number, i: Input) {
    if (this.state === 'over' || this.state === 'won') return;
    this.time += dt; this.stateT += dt; this.yaw = i.yaw; this.pitch = i.pitch;
    this.safeT = Math.max(0, this.safeT - dt); this.dodgeT = Math.max(0, this.dodgeT - dt); this.stung = Math.max(0, this.stung - dt);
    this.player(dt, i); this.waves(dt, i); this.kidsStep(dt); this.gullStep(dt); this.crabStep(dt); this.ballStep(dt); this.raidStep(dt); this.shotStep(dt); this.fishStep(dt);
  }
  private set(s: Sim['state']) { this.state = s; this.stateT = 0; this.hiding = false; }
  private collide(p: { x: number; d: number }, r: number) {
    p.x = clamp(p.x, -HALF, HALF);
    for (const q of this.beach.props) { if (Math.abs(q.d - p.d) > 5) continue; for (const [x, d, s] of q.solid) { const ax = p.x - x, ad = p.d - d, l = Math.hypot(ax, ad), m = s + r; if (l < m && l > 1e-4) { p.x = x + (ax / l) * m; p.d = d + (ad / l) * m; } } }
  }
  private player(dt: number, i: Input) {
    const ground = this.beach.height(this.x, this.d);
    if (this.state === 'dead') { if (this.stateT > 2.4) this.respawn(); return; }
    if (this.state === 'caught') {
      if (i.mash || i.dodge || i.left || i.right) { this.got++; this.emit('struggle'); }
      this.holdT -= dt; this.got = Math.max(0, this.got - dt); // хватка медленно восстанавливается
      if (this.got >= this.need) return this.release();
      if (this.holdT <= 0) return this.lose();
      if (this.by === 'gull') { this.y += (ground + 11 - this.y) * Math.min(1, dt * 1.3); this.d = Math.max(0, this.d - dt * 3); }
      if (this.by === 'crab') { const c = this.crabs[this.holder]!; this.x += (c.x - this.x) * dt * 3; this.d += (c.d - 1.45 - this.d) * dt * 5; this.y = this.beach.height(this.x, this.d); }
      if (this.by === 'fish') this.y = clamp(this.y - dt * 0.8, ground + 0.6, -0.4);
      return;
    }
    if (this.state === 'fall') {
      this.vy -= 22 * dt; this.y += this.vy * dt;
      if (this.y <= ground) { this.y = ground; this.safeT = 2; this.emit('land'); if (i.hide) this.set('free'); else this.flip(); }
      return;
    }
    if (this.state === 'flipped') {
      const s = i.left ? -1 : i.right ? 1 : 0; if (s && s !== this.lastFlip) { this.lastFlip = s; this.flips++; this.emit('rock'); }
      this.y = ground; if (this.flips >= 6) { this.set('free'); this.safeT = Math.max(this.safeT, 1.2); this.emit('upright'); }
      return;
    }
    this.swim = ground < -0.75;
    this.hiding = i.hide && this.dodgeT <= 0; this.hidden = clamp(this.hidden + (this.hiding ? dt * 5 : -dt * 6), 0, 1);
    const len = Math.hypot(i.mx, i.my), mx = len > 1 ? i.mx / len : i.mx, my = len > 1 ? i.my / len : i.my;
    if (i.dodge && this.dodgeT <= 0 && this.stamina > 0.25 && !this.hiding) {
      this.stamina -= 0.28; this.dodgeT = 0.5; const ux = len > 0.2 ? mx / Math.min(1, len) : 0, uy = len > 0.2 ? my / Math.min(1, len) : 1;
      this.dodgeX = Math.sin(this.yaw) * uy + Math.cos(this.yaw) * ux; this.dodgeD = Math.cos(this.yaw) * uy - Math.sin(this.yaw) * ux; this.emit('dodge');
    }
    const fast = i.hurry && len > 0.3 && !this.tired && !this.hiding;
    this.stamina = clamp(this.stamina + (fast ? -0.2 : this.hiding ? 0.3 : 0.16) * dt, 0, 1); if (this.stamina <= 0) this.tired = true; else if (this.stamina > 0.35) this.tired = false;
    let top = this.swim ? (fast ? 7 : 4.8) : fast ? 3.9 : 2.5; if (this.stung) top *= 0.45; if (this.hiding && !this.swim) top = 0; if (my < 0) top *= 0.6;
    let vx = (Math.sin(this.yaw) * my + Math.cos(this.yaw) * mx) * top, vd = (Math.cos(this.yaw) * my - Math.sin(this.yaw) * mx) * top;
    if (this.dodgeT > 0) { const s = this.swim ? 12 : 8.5; vx = this.dodgeX * s; vd = this.dodgeD * s; }
    const k = Math.exp(-dt * 4); this.kx *= k; this.kd *= k; const ox = this.x, od = this.d;
    this.x += (vx + this.kx) * dt; this.d = Math.max(-2, this.d + (vd + this.kd) * dt); this.collide(this, 0.38);
    this.speed = Math.hypot(this.x - ox, this.d - od) / dt; const g0 = Math.floor(this.gait / Math.PI); this.gait += this.speed * dt * (this.swim ? 1.1 : 2.6); if (Math.floor(this.gait / Math.PI) !== g0) this.emit('step');
    const g = this.beach.height(this.x, this.d);
    if (this.swim) {
      const want = this.hiding ? -4 : Math.sin(this.pitch) * top * my; this.y = clamp(this.y + want * dt, g + 0.5, -0.35);
      if (!this.stung && this.dodgeT <= 0) for (const j of this.beach.jelly) if (Math.hypot(j.x - this.x, j.d - this.d, j.y - this.y) < j.r + 0.5) { this.stung = 2.5; this.emit('sting'); }
    } else this.y = Math.max(g, Math.min(this.y, g + 0.3) - dt * 6);
    this.best = Math.max(this.best, this.d);
    for (const q of this.kids) if (q.state === 'flipped' && Math.hypot(q.x - this.x, q.d - this.d) < 1.15) { q.state = 'crawl'; q.speed = 2.1; this.rescued++; this.emit('rescue', q.x, q.d); }
    if (this.d >= GOAL) { this.set('won'); this.emit('won'); }
  }
  private flip() { this.set('flipped'); this.flips = 0; this.lastFlip = 0; this.emit('flipped'); this.gullT = Math.min(this.gullT, 3.2); }
  private grab(by: Kind, holder: number, time: number) { this.set('caught'); this.by = by; this.holder = holder; this.got = 0; this.need = this.level.mash; this.holdT = time; this.emit('caught', this.x, this.d, by); }
  private letGo() {
    if (this.by === 'gull') { const g = this.gulls[this.holder]!; g.mode = 'leave'; g.t = 0; } if (this.by === 'crab') { const c = this.crabs[this.holder]!; c.mode = 'rest'; c.t = 4; } if (this.by === 'fish') for (const f of this.fish) if (f.mode === 'hold') { f.mode = 'gone'; f.t = 0; }
  }
  private release() { this.letGo(); this.emit('escaped', this.x, this.d, this.by); this.safeT = 2.5; if (this.by === 'gull') { this.set('fall'); this.vy = 0; } else this.set('free'); }
  private lose() { this.letGo(); this.lives--; this.lost++; this.set('dead'); this.emit('lost', this.x, this.d, this.by); }
  private respawn() {
    if (this.lives <= 0) { this.set('over'); this.emit('over'); return; }
    const d = [...CHECKPOINTS].reverse().find((c) => c <= this.best) ?? 0; this.d = Math.max(1.5, d); this.x = (this.r() - 0.5) * 8; this.collide(this, 0.5); this.y = d > SHORE ? -1.5 : this.beach.height(this.x, this.d);
    this.set('free'); this.stamina = 1; this.tired = false; this.safeT = 3; this.kx = this.kd = 0; this.stung = 0; this.balls = []; this.fish = []; this.shots = []; this.raid = null; this.raidT = 5; this.hp = 1; this.press = 0; this.gullT = Math.max(this.gullT, 4); this.fishT = 4; this.emit('respawn');
  }
  private waves(dt: number, i: Input) {
    const was = this.wave; this.wave -= dt * 7.5; if (this.wave < SHORE - 9) { this.wave = SHORE + 34; return; }
    if (this.state === 'free' && this.d > SHORE - 5 && this.d < SHORE + 23 && was >= this.d && this.wave < this.d) {
      if (this.hiding || this.dodgeT > 0 || this.y < -3) this.emit('under'); else { this.kd = -26; this.emit('wave', this.x, this.d, 'wave'); }
    }
  }
  private kidsStep(dt: number) {
    for (const k of this.kids) {
      k.t += dt; if (k.state === 'gone' || k.state === 'taken' || k.state === 'flipped') { if (k.state === 'flipped') k.y = this.beach.height(k.x, k.d); continue; }
      const a = Math.sin(this.time * 0.35 + k.phase * 3) * 0.45; k.yaw = a; const v = k.state === 'swim' ? 4 : k.speed * (0.75 + 0.25 * Math.sin(this.time * 1.3 + k.phase));
      k.x += Math.sin(a) * v * dt; k.d += Math.cos(a) * v * dt; k.phase += v * dt * 0.02; this.collide(k, 0.3); const px = k.x - this.x, pd = k.d - this.d, pl = Math.hypot(px, pd); if (pl < 1.05 && pl > 1e-4 && k.state === 'crawl') { k.x = this.x + (px / pl) * 1.05; k.d = this.d + (pd / pl) * 1.05; } const g = this.beach.height(k.x, k.d);
      if (k.state === 'crawl') { k.y = g; if (g < -0.6) { k.state = 'swim'; this.reached++; this.emit('kidsea', k.x, k.d); } } else { k.y = Math.max(g + 0.5, k.y + (-2.2 + Math.sin(this.time + k.phase * 9) - k.y) * dt); if (k.d > GOAL + 10) k.state = 'gone'; }
    }
  }
  private gullStep(dt: number) {
    this.gullT -= dt; const dry = this.d < SHORE + 3 && !this.swim;
    if (this.gullT <= 0) {
      this.gullT = this.level.gullEvery * (0.75 + this.r() * 0.5); const g = this.gulls.find((q) => q.mode === 'circle');
      if (g && dry) {
        const near = this.kids.map((k, n) => [k, n] as const).filter(([k]) => (k.state === 'crawl' || k.state === 'flipped') && k.d > this.d + 2 && k.d < this.d + 24 && Math.abs(k.x - this.x) < 18 && !this.shaded(k.x, k.d));
        const can = (this.state === 'free' || this.state === 'flipped') && this.safeT <= 0 && !this.shaded(this.x, this.d);
        const kid = near.length ? near[Math.floor(this.r() * near.length)]![1] : -1; const me = can && (this.r() < 0.62 || kid < 0);
        if (me || kid >= 0) { g.mode = 'dive'; g.t = 0; g.sx = g.x; g.sd = g.d; g.sy = g.y; g.target = me ? -1 : kid; this.emit(me ? 'gullwarn' : 'gullkid', g.x, g.d, 'gull'); }
      }
    }
    for (const g of this.gulls) {
      g.t += dt; const ox = g.x, od = g.d;
      if (g.mode === 'circle') {
        g.a += dt * 0.55; const R = 13 + g.id * 2.5, tx = this.x + Math.cos(g.a) * R, td = Math.min(this.d, SHORE + 10) + 9 + Math.sin(g.a) * R, k = Math.min(1, dt * 1.4);
        g.x += (tx - g.x) * k; g.d += (td - g.d) * k; g.y += (17 + g.id * 1.6 + Math.max(0, this.beach.height(this.x, this.d)) - g.y) * k;
      } else if (g.mode === 'dive') {
        const T = this.level.dive, q = Math.min(1, g.t / T), kid = g.target >= 0 ? this.kids[g.target]! : null;
        if (q < 0.8) { g.ax = kid ? kid.x : this.x; g.ad = kid ? kid.d : this.d; }
        const e = q * q * (1.6 - 0.6 * q), gy = Math.max(0, this.beach.height(g.ax, g.ad)) + 0.9; g.x = g.sx + (g.ax - g.sx) * e; g.d = g.sd + (g.ad - g.sd) * e; g.y = g.sy + (gy - g.sy) * Math.pow(q, 1.5);
        if (q >= 1) {
          g.mode = 'leave'; g.t = 0; g.prey = -1;
          if (kid) { if ((kid.state === 'crawl' || kid.state === 'flipped') && Math.hypot(kid.x - g.ax, kid.d - g.ad) < 1.6) { kid.state = 'taken'; g.prey = g.target; this.lost++; this.emit('kidtaken', kid.x, kid.d); } }
          else if (Math.hypot(this.x - g.ax, this.d - g.ad) < 1.25 && this.dodgeT <= 0 && this.safeT <= 0 && !(this.hiding && this.hidden > 0.6) && !this.shaded(this.x, this.d) && (this.state === 'free' || this.state === 'flipped')) { g.mode = 'carry'; this.grab('gull', g.id, 4.2); }
          else this.emit('missed', g.x, g.d, 'gull');
        }
      } else if (g.mode === 'carry') { g.x = this.x; g.d = this.d + 0.9; g.y = this.y + 2.5; if (this.state === 'dead') { g.mode = 'leave'; g.t = 0; } }
      else { g.y += dt * 7; g.d -= dt * 5; g.x += Math.cos(g.a) * dt * 7; if (g.prey >= 0) { const k = this.kids[g.prey]!; k.x = g.x; k.d = g.d; k.y = g.y - 1; } if (g.t > 2.6) { g.mode = 'circle'; if (g.prey >= 0) this.kids[g.prey]!.state = 'gone'; g.prey = -1; } }
      if (g.mode !== 'carry' && Math.hypot(g.x - ox, g.d - od) > 1e-3) g.heading = Math.atan2(g.x - ox, g.d - od); else if (g.mode === 'carry') g.heading = Math.PI;
    }
  }
  private crabStep(dt: number) {
    this.crabs.forEach((c, n) => {
      if (Math.abs(c.d - this.d) > 45) return; c.t -= dt; const ax = this.x - c.x, ad = this.d - c.d, l = Math.hypot(ax, ad) || 1, free = this.state === 'free' && this.safeT <= 0;
      const move = (x: number, d: number, v: number) => { c.x += x * v * dt; c.d += d * v * dt; this.collide(c, 0.5); };
      if (c.mode === 'idle') { if (c.t < 0) { c.t = 1.5 + this.r() * 2; const a = this.r() * 6.283; c.dx = Math.cos(a); c.dd = Math.sin(a); if (Math.hypot(c.hx - c.x, c.hd - c.d) > 4) { c.dx = Math.sign(c.hx - c.x); c.dd = 0; } } if (c.t > 1) move(c.dx, c.dd, 1); if (free && l < 6.5 && this.dodgeT <= 0) { c.mode = 'chase'; c.t = 5; this.emit('crabwarn', c.x, c.d, 'crab'); } }
      else if (c.mode === 'chase') { move(ax / l, ad / l, 1.95); if (l < 2.3) { c.mode = 'raise'; c.t = 0.75; this.emit('claw', c.x, c.d, 'crab'); } else if (c.t < 0 || !free || Math.hypot(c.hx - c.x, c.hd - c.d) > 11) { c.mode = 'rest'; c.t = 2.5; } }
      else if (c.mode === 'raise') { if (c.t < 0.2) { c.dx = ax / l; c.dd = ad / l; } if (c.t < 0) { c.mode = 'lunge'; c.t = 0.3; } }
      else if (c.mode === 'lunge') { move(c.dx, c.dd, 7); if (l < 1.05 && !this.immune) { c.mode = 'hold'; this.grab('crab', n, 4.2); } else if (c.t < 0) { c.mode = 'rest'; c.t = 2.6; } }
      else if (c.mode === 'hold') { const h = Math.hypot(c.hx - c.x, c.hd - c.d); if (h > 0.3) move((c.hx - c.x) / h, (c.hd - c.d) / h, 1); }
      else if (c.t < 0) { c.mode = 'idle'; c.t = 1; }
      if (c.mode !== 'idle' && c.mode !== 'rest') c.face = Math.atan2(this.x - c.x, this.d - c.d);
    });
  }
  /** Мяч сверху: падает две секунды, off — промах от места, где будет игрок. */
  private lob(off: number) {
    if (this.balls.length >= 5) return; const a = this.r() * 6.283, T = 2, lead = this.state === 'free' ? Math.min(this.speed, 3.5) * T * 0.8 : 0;
    const x = clamp(this.x + Math.cos(a) * off + Math.sin(this.yaw) * lead, -HALF, HALF), d = this.d + Math.sin(a) * off + Math.cos(this.yaw) * lead; this.balls.push({ x, d, y: 40, t: 0, T, down: false, vx: 0, vd: 0, vy: 0, spin: 0 }); this.emit('incoming', x, d, 'ball');
  }
  /** Налёты идут волнами: чем ближе вода, тем чаще. */
  private raidStep(dt: number) {
    const deep = this.d > SHORE + 26, on = this.d > 9 && this.d < GOAL - 25 && (this.d < SHORE - 3 || deep) && (this.state === 'free' || this.state === 'flipped');
    if (!this.pushed && this.d > 92 && this.d < SHORE) { this.pushed = true; this.raidT = Math.min(this.raidT, 1); this.emit('push'); }
    if (!this.raid) {
      if (!on || this.safeT > 0) return; this.raidT -= dt; if (this.raidT > 0) return;
      const near = clamp(this.d / SHORE, 0, 1); this.raidT = this.level.raidEvery * (0.75 + this.r() * 0.5) * (deep ? 1.25 : this.pushed ? 0.55 : 1 - 0.3 * near);
      const all: Raid['kind'][] = deep ? ['strafe'] : ['strafe', 'cross', 'salvo'], can = all.filter((k) => k !== this.lastRaid || all.length === 1), kind = this.d < 20 ? 'strafe' : can[Math.floor(this.r() * can.length)]!; this.lastRaid = kind;
      // Стая заходит спереди или сбоку, чтобы её было видно; тарелки летят строго поперёк.
      const side = this.r() < 0.5 ? -1 : 1, a = kind === 'cross' ? side * 1.571 : this.yaw + Math.PI + side * (0.25 + this.r() * 1.1);
      this.raid = { kind, t: 0, x: this.x, d: this.d, ux: Math.sin(a), ud: Math.cos(a), n: 0, next: RAID_WARN, birds: this.index ? 3 : 2 }; this.emit(`raid${kind}`, this.x - this.raid.ux * 14, this.d - this.raid.ud * 14, kind === 'strafe' ? 'shell' : kind === 'cross' ? 'disc' : 'ball'); return;
    }
    const q = this.raid; q.t += dt; const lead = this.state === 'free' ? Math.min(this.speed, 3) : 0;
    if (q.t < RAID_WARN) { const k = q.kind === 'strafe' ? 1.2 : 0; q.x = clamp(this.x + Math.sin(this.yaw) * lead * k, -HALF, HALF); q.d = this.d + Math.cos(this.yaw) * lead * k; return; }
    while (q.t >= q.next) {
      if (q.kind === 'strafe') {
        const s = (q.t - RAID_WARN) * RAID_SPEED - RAID_REACH, lane = ((q.n % q.birds) - (q.birds - 1) / 2) * 1.25 + (this.r() - 0.5) * 1.1, tx = q.x + q.ux * s + q.ud * lane, td = q.d + q.ud * s - q.ux * lane, g = Math.max(0, this.beach.height(tx, td)), h = 11, back = RAID_SPEED * RAID_FALL * 0.75;
        this.shots.push({ kind: 'shell', x: tx - q.ux * back, d: td - q.ud * back, y: g + h, vx: (q.ux * back) / RAID_FALL, vd: (q.ud * back) / RAID_FALL, vy: -h / RAID_FALL, t: 0, spin: this.r() * 6, dead: 0, near: false }); q.next += 0.05; if (s > RAID_REACH) { this.raid = null; return; }
      } else if (q.kind === 'cross') {
        const T = 1.15, v = 17, d = this.d + Math.cos(this.yaw) * lead * T * 0.85 + (this.r() - 0.5) * (q.n % 2 ? 5 : 1.4), x = this.x - q.ux * v * T, g = this.beach.height(this.x, d);
        this.shots.push({ kind: 'disc', x, d, y: g + 1.9, vx: q.ux * v, vd: 0, vy: -1.45 / T, t: 0, spin: 0, dead: 0, near: false }); this.emit('throw', x, d, 'disc'); q.next += 0.42; if (q.n >= 4 + this.index) { this.raid = null; return; }
      } else { this.lob(q.n ? 2.5 + this.r() * 3.5 : 0.6); q.next += 0.38; if (q.n >= 2 + Number(this.index > 0)) { this.raid = null; return; } }
      q.n++;
    }
  }
  private strike(q: Shot, power: number) {
    if (this.immune || (this.hiding && this.hidden > 0.6)) return; this.hp -= power; this.hpT = 3.2; this.press = 1; const l = Math.hypot(q.vx, q.vd) || 1; this.kx += (q.vx / l) * 5; this.kd += (q.vd / l) * 5; this.emit('hit', q.x, q.d, q.kind);
    if (this.hp <= 0) { this.hp = 0.6; this.flip(); }
  }
  private shotStep(dt: number) {
    this.press = Math.max(0, this.press - dt * 0.45); this.hpT -= dt; if (this.hpT <= 0) this.hp = Math.min(1, this.hp + dt * 0.35);
    for (const q of this.shots) {
      q.t += dt; q.spin += dt * 14; if (q.dead > 0) { q.dead += dt; continue; }
      if (q.y < 0 && this.beach.height(q.x, q.d) < -0.5 && q.vy < -7.5) { q.vy = -7.5; q.vx *= 0.35; q.vd *= 0.35; this.emit('plop', q.x, q.d, 'shell'); } // в воде ракушка теряет скорость и тянет за собой пузыри
      q.x += q.vx * dt; q.d += q.vd * dt; q.y += q.vy * dt; const g = this.beach.height(q.x, q.d), wet = this.swim, l = Math.hypot(q.x - this.x, q.d - this.d), ly = q.y - this.y;
      if (wet ? Math.hypot(l, ly) < 0.75 : q.kind === 'disc' && l < 0.75 && ly < 1.3) { if (!this.immune && !(this.hiding && !wet)) { this.strike(q, this.level.hit * (wet ? 0.8 : 1.5)); q.dead = 0.001; continue; } }
      if (!q.near && l < 1.8 && Math.abs(ly) < 2 && (q.kind === 'disc' || wet)) this.graze(q);
      if (q.kind === 'shell' && q.y < g + 6 && q.y > 0 && this.beach.shade.some((s) => Math.hypot(s.x - q.x, s.d - q.d) < s.r)) { q.dead = 0.001; this.emit('tock', q.x, q.d, 'shell'); continue; }
      if (q.kind === 'disc' && this.beach.props.some((p) => Math.abs(p.d - q.d) < 4 && p.kind !== 'bottle' && p.kind !== 'sandal' && p.solid.some(([x, d, r]) => Math.hypot(x - q.x, d - q.d) < r + 0.35))) { q.dead = 0.001; this.emit('tock', q.x, q.d, 'disc'); continue; }
      if (q.y <= g || (q.y < -9 && wet)) {
        q.y = g; q.dead = 0.001; if (g < -0.5) continue; this.emit(q.kind === 'shell' ? 'spurt' : 'skid', q.x, q.d, q.kind);
        if (q.kind === 'shell') { if (l < 0.8 && !wet) this.strike(q, this.level.hit); else if (l < 2.2 && !wet) this.graze(q); for (const k of this.kids) if (k.state === 'crawl' && Math.hypot(k.x - q.x, k.d - q.d) < 0.6 && this.r() < 0.3) k.state = 'flipped'; }
      }
      if (Math.abs(q.x) > HALF + 22) q.dead = 0.001;
    }
    this.shots = this.shots.filter((q) => q.dead < 0.6 && q.t < 6);
  }
  /** Пролетело рядом: прижимает, но даёт сил на рывок. */
  private graze(q: Shot) { q.near = true; this.press = Math.min(1, this.press + 0.16); if (this.state !== 'free') return; if (!this.hiding) { this.stamina = Math.min(1, this.stamina + 0.035); this.close++; } this.emit('near', q.x, q.d, q.kind); }
  private ballStep(dt: number) {
    this.ballT -= dt;
    if (this.ballT <= 0) {
      this.ballT = this.level.ballEvery * (0.7 + this.r() * 0.6);
      if (this.d > 14 && this.d < SHORE - 8 && this.state !== 'dead') this.lob(this.r() * 2.2);
    }
    for (const b of this.balls) {
      b.t += dt; b.spin += dt * (b.down ? Math.hypot(b.vx, b.vd) / 1.05 : 4); const g = Math.max(this.beach.height(b.x, b.d), -0.4) + 1.05;
      if (!b.down) {
        const q = 1 - b.t / b.T; b.y = g + 40 * q * (0.6 + 0.4 * q);
        if (b.t >= b.T) {
          b.down = true; b.vy = 9; const a = this.r() * 6.283; b.vx = Math.cos(a) * 5; b.vd = Math.sin(a) * 5; this.emit('blast', b.x, b.d, 'ball');
          const l = Math.hypot(this.x - b.x, this.d - b.d);
          if (l < 3 && !this.immune) { if (this.hiding && this.hidden > 0.6) this.emit('braced'); else { const m = Math.max(l, 0.3); this.kx = ((this.x - b.x) / m) * 9; this.kd = ((this.d - b.d) / m) * 9; this.x += this.kx * 0.12; this.d += this.kd * 0.12; this.collide(this, 0.38); this.flip(); } }
          for (const k of this.kids) if (k.state === 'crawl' && Math.hypot(k.x - b.x, k.d - b.d) < 2.6) k.state = 'flipped';
        }
      } else { b.vy -= 22 * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.d += b.vd * dt; if (b.y < g) { b.y = g; b.vy = Math.abs(b.vy) > 2 ? -b.vy * 0.55 : 0; const f = b.vy ? 0.8 : Math.exp(-dt * 0.8); b.vx *= f; b.vd *= f; } }
    }
    this.balls = this.balls.filter((b) => b.t < 6);
  }
  private fishStep(dt: number) {
    this.fishT -= dt;
    if (this.fishT <= 0) {
      this.fishT = this.level.fishEvery * (0.8 + this.r() * 0.4);
      if (this.swim && this.d > SHORE + 30 && this.d < GOAL - 12 && this.state === 'free') { const side = this.r() < 0.5 ? -1 : 1, a = this.yaw + side * (0.35 + this.r() * 0.5); this.fish.push({ x: this.x + Math.sin(a) * 24, d: this.d + Math.cos(a) * 24, y: clamp(this.y - 1 + this.r() * 3, this.beach.height(this.x, this.d) + 1.5, -1), vx: 0, vd: 0, vy: 0, mode: 'warn', t: 0, side }); this.emit('fishwarn', this.x + Math.sin(a) * 24, this.d + Math.cos(a) * 24, 'fish'); }
    }
    for (const f of this.fish) {
      f.t += dt; const ax = this.x - f.x, ad = this.d - f.d, ay = this.y - f.y, l = Math.hypot(ax, ad, ay) || 1;
      if (f.mode === 'warn') { const v = l > 13 ? 12 : 3; f.vx = (ax / l) * v; f.vd = (ad / l) * v; f.vy = (ay / l) * v; if (f.t > 1.5) { f.mode = 'lunge'; f.t = 0; const lost = this.inKelp(); f.vx = (ax / l) * 23 + (lost ? 8 : 0); f.vd = (ad / l) * 23; f.vy = (ay / l) * 23; this.emit('lunge', f.x, f.d, 'fish'); } }
      else if (f.mode === 'lunge') { if (l < 1.5 && !this.immune && !this.inKelp()) { f.mode = 'hold'; this.grab('fish', 0, 4); } else if (f.t > 1.5) { f.mode = 'gone'; f.t = 0; } }
      else if (f.mode === 'hold') { const a = this.yaw; f.x = this.x + Math.sin(a) * 1.9; f.d = this.d + Math.cos(a) * 1.9; f.y = this.y - 0.15; f.vx = -Math.sin(a); f.vd = -Math.cos(a); f.vy = 0; if (this.state !== 'caught') { f.mode = 'gone'; f.t = 0; } continue; }
      else { f.vx = f.side * 12; f.vd = 6; f.vy = 0; }
      f.x += f.vx * dt; f.d += f.vd * dt; f.y = clamp(f.y + f.vy * dt, this.beach.height(f.x, f.d) + 0.8, -0.5);
    }
    this.fish = this.fish.filter((f) => f.mode !== 'gone' || f.t < 2.5);
  }
}
