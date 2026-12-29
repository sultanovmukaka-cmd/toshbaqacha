import * as THREE from 'three';
import { Sound } from './audio.ts';
import { makeBot } from './bot.ts';
import { ballTexture, CrabView, FishView, GullView } from './models.ts';
import { Flock, type Pose, stand, turtleLook } from './turtle.ts';
import { seaLevel } from './water.ts';
import { Post } from './post.ts';
import { type Event, GOAL, LEVELS, noInput, type Raid, RAID_REACH, RAID_SPEED, RAID_WARN, SHORE, Sim } from './sim.ts';
import { firstLang, type Key, type Lang, lang, setLang, t } from './text.ts';
import { Blot, Dust, THEMES, World } from './world.ts';
import { Q, type Quality } from './pbr.ts';
import { reflects } from './mirror.ts';
import './fonts.ts';
import { INKS, postmark, stamp, starfish, turtle } from './stamps.ts';
import { drawGrit, Egg, EGG, Herd, ShotView, Smoke } from './action.ts';

declare const DEV: boolean;
declare global { interface Window { TezcodeSdk?: { createGameSdk(o: object): any }; game?: any } }
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const clamp = THREE.MathUtils.clamp, PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches || (DEV && location.search.includes('phone'));
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1;
document.body.classList.toggle('touch', PHONE);

// ---------- Площадка и сохранение ----------
type Screen = '' | 'loading' | 'start' | 'pause' | 'end';
let screen: Screen = 'loading', shell = false; const sound = new Sound();
const sdk = window.TezcodeSdk?.createGameSdk({ storageKey: 'toshbaqa', onStateChange: (s: string) => { shell = s === 'paused'; if (shell) sound.suspend(); else if (s === 'running' && screen === '') sound.start(); } });
const save = { stars: [0, 0, 0], best: [0, 0, 0], lang: '', muted: false, gfx: '' }; { const r = sdk?.loadProgress(); const d = r?.ok ? r.data : null; if (d && typeof d === 'object') { for (const k of ['stars', 'best'] as const) if (Array.isArray(d[k])) save[k] = [0, 1, 2].map((i) => Number(d[k][i]) || 0); if (typeof d.lang === 'string') save.lang = d.lang; save.muted = d.muted === true; if (typeof d.gfx === 'string') save.gfx = d.gfx; } }
const GFX: Quality[] = ['low', 'medium', 'high'], asked = DEV ? new URLSearchParams(location.search).get('gfx') : null; Q.level = GFX.find((q) => q === (asked || save.gfx)) ?? (PHONE ? 'low' : 'medium');
const store = () => sdk?.saveProgress({ ...save }); sound.muted = save.muted; setLang(firstLang(save.lang));

// ---------- Картинка ----------
const canvas = $<HTMLCanvasElement>('#scene'); let renderer: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !(DEV && location.search.includes('noaa')), powerPreference: 'high-performance' }); } catch (e) { $('#loading p').textContent = t('nogl'); sdk?.ready(); throw e; }
renderer.toneMapping = THREE.CustomToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; let odd = false, beat = 0; renderer.shadowMap.type = THREE.PCFShadowMap;
const cam = new THREE.PerspectiveCamera(54, 1, 0.1, 1100); cam.rotation.order = 'YXZ';
let ratio = Math.min(devicePixelRatio, PHONE ? 1.5 : Q.level === 'high' ? 2 : 1.25), slow = 0, W = 0, H = 0;
function resize() { if (W === innerWidth && H === innerHeight) return; W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); cam.aspect = W / H; view.fov = 0; }
/** Держим плавность: если кадры долгие, рисуем мельче, потом укорачиваем дальность растений. Не помогло (частоту держит система или батарея), возвращаем как было. */
let tried = 0, before = 0, wait = 0, was = 1, lean = 1; const top = ratio, low = Math.min(top, PHONE ? 0.75 : 0.8);
function tune(ms: number) {
  if (ms > 200 || hatch.on) return; slow += (ms - slow) * 0.05; if (++wait < 80) return; wait = 0;
  if (tried && slow > before * 0.95) { ratio = was; tried = 0; wait = -900; W = 0; } // не помогло: возвращаем чёткость, пробуем снова через полминуты
  else if (slow > 21 && ratio > low) { before = slow; was = ratio; tried = 1; ratio = slow > 29 ? low : Math.max(low, ratio * 0.86); W = 0; } else { if (slow > 21 && ratio <= low && !tried) world.lean = lean = 0.65; tried = 0; }
}

let world: World, sim: Sim, flock: Flock; let gulls: Herd<GullView>, crabs: Herd<CrabView>, shots: ShotView, smoke: Smoke, eggs: Egg[] = []; const fishes: FishView[] = [], balls: THREE.Mesh[] = [], blots: Blot[] = [], dust = new Dust();
const ballGeo = new THREE.SphereGeometry(1.05, 28, 18), ballMap = ballTexture(); let ballMat: THREE.Material;
/** Животные собираются заново, когда меняется графика: у них другие материалы. */
let post: Post | null = null;
/** На высоком качестве кадр идёт через затенение в щелях, на остальных сразу на экран. */
function paintFrame() { if (Q.level === 'high') (post ??= new Post()).render(renderer, world.scene, cam); else renderer.render(world.scene, cam); }
function cast() {
  for (const q of [gulls, gulls?.one, crabs, crabs?.one, shots, ...fishes]) { if (!q) continue; q.root.removeFromParent(); q.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); } for (const b of balls) b.removeFromParent(); fishes.length = balls.length = 0; ballMat?.dispose(); gulls = new Herd(new GullView(), 9); crabs = new Herd(new CrabView(), 15); shots = new ShotView(); eggs = [];
  ballMat = Q.level === 'low' ? new THREE.MeshLambertMaterial({ map: ballMap }) : new THREE.MeshStandardMaterial({ map: ballMap, roughness: 0.32 });
}
cast();
let index = 0;
function load(i: number) {
  index = i; world?.dispose(); sim = new Sim(i); world = new World(sim.beach, i, { aniso: Q.level !== 'high' ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy()), shadow: PHONE ? 1024 : Q.level === 'high' ? 2048 : 1536, light: PHONE, renderer }); world.lean = lean;
  renderer.toneMappingExposure = THEMES[i]!.expo; const s = world.scene; s.add(cam); flock = new Flock(sim.kids.length, renderer); s.add(flock.root);
  const fill = <T,>(a: T[], n: number, f: () => T) => { while (a.length < n) a.push(f()); }; fill(eggs, 7, () => new Egg()); smoke?.points.geometry.dispose(); smoke = new Smoke(s.fog as THREE.FogExp2); smoke.light = dust.light = [1, 0.8, 0.34][i]!; s.add(smoke.points, shots.root, ...eggs.map((e) => e.mesh)); fill(fishes, 3, () => new FishView()); fill(balls, 5, () => { const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; return m; }); fill(blots, 14, () => new Blot(0x1a0e04));
  s.add(gulls.root, crabs.root); for (const q of fishes) { q.root.visible = false; s.add(q.root); } for (const b of balls) { b.visible = false; s.add(b); } for (const b of blots) s.add(b.mesh); s.add(dust.points); for (const q of [flock.root, dust.points, ...balls, gulls.root, crabs.root]) reflects(q); for (const q of [gulls.root, crabs.root, shots.root, ...eggs.map((e) => e.mesh), ...fishes.map((v) => v.root), ...balls, flock.root]) world.lit(q); view.reset(); renderer.compile(s, cam);
}

// ---------- Управление ----------
let yaw = 0, pitch = 0; const down = new Set<string>(), hit = new Set<string>(); let stick = { x: 0, y: 0 }, locked = false;
const turn = (dx: number, dy: number, k: number) => { if (sim.state === 'caught' || sim.state === 'dead') k *= 0.4; yaw += dx * k; pitch = clamp(pitch - dy * k, -1.2, 1.2); };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (screen === '' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (screen === '') pause(); else if (screen === 'pause') resume(); return; } if (screen !== '') return; down.add(e.code); hit.add(e.code); });
addEventListener('keyup', (e) => { down.delete(e.code); }); addEventListener('blur', () => { down.clear(); });
const lock = () => { if (PHONE || locked) return; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* без захвата смотрим, удерживая кнопку */ } };
document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; if (was && !locked && screen === '') pause(); });
addEventListener('mousemove', (e) => { if (!PHONE && screen === '' && (locked || e.buttons)) turn(e.movementX, e.movementY, 0.0023); });
canvas.addEventListener('mousedown', () => { if (PHONE || screen !== '') return; if (!locked) lock(); else hit.add('Click'); }); addEventListener('contextmenu', (e) => e.preventDefault());
// Касания: левая часть экрана ведёт, правая поворачивает взгляд.
{ let mv = -1, lk = -1, lx = 0, ly = 0; const base = $('#stick'), knob = $('#stick i');
  const drag = (e: PointerEvent) => { const r = base.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / 50, y = (e.clientY - r.top - r.height / 2) / 50, l = Math.max(1, Math.hypot(x, y)); stick = { x: x / l, y: -y / l }; knob.style.transform = `translate(${stick.x * 42}px,${-stick.y * 42}px)`; };
  canvas.addEventListener('pointerdown', (e) => { if (screen === '') hit.add('Tap'); if (!PHONE || screen !== '') return; canvas.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * 0.42 && mv < 0) { mv = e.pointerId; drag(e); } else if (lk < 0) { lk = e.pointerId; lx = e.clientX; ly = e.clientY; } });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId === mv) drag(e); if (e.pointerId === lk) { turn(e.clientX - lx, e.clientY - ly, 0.0062); lx = e.clientX; ly = e.clientY; } });
  const up = (e: PointerEvent) => { if (e.pointerId === mv) { mv = -1; stick = { x: 0, y: 0 }; knob.style.transform = ''; } if (e.pointerId === lk) lk = -1; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  for (const [q, k] of [['#tHide', 'Space'], ['#tDodge', 'KeyE'], ['#tLeft', 'KeyA'], ['#tRight', 'KeyD']] as const) { const b = $(q); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); down.add(k); hit.add(k); b.classList.add('down'); }); const off = () => { down.delete(k); b.classList.remove('down'); }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off); } }
function read(dt: number) {
  const i = noInput(), on = (...k: string[]) => k.some((q) => down.has(q)), tap = (...k: string[]) => k.some((q) => hit.has(q)); if (on('ArrowLeft', 'KeyJ')) yaw -= dt * 1.9; if (on('ArrowRight', 'KeyL')) yaw += dt * 1.9;
  i.mx = clamp(Number(on('KeyD')) - Number(on('KeyA')) + stick.x, -1, 1); i.my = clamp(Number(on('KeyW', 'ArrowUp')) - Number(on('KeyS', 'ArrowDown')) + stick.y, -1, 1); i.yaw = yaw; i.pitch = pitch; i.hurry = on('ShiftLeft', 'ShiftRight') || (PHONE && Math.hypot(stick.x, stick.y) > 0.96 && sim.stamina > 0.3);
  i.hide = on('Space'); i.dodge = tap('KeyE', 'KeyQ', 'Click'); i.left = tap('KeyA', 'ArrowLeft'); i.right = tap('KeyD', 'ArrowRight'); i.mash = tap('Space', 'KeyE', 'Click'); hit.clear(); return i;
}

// ---------- Экраны ----------
function show(s: Screen) { screen = s; document.body.dataset.screen = s; down.clear(); hit.clear(); if (s !== '' && locked) document.exitPointerLock(); }
function begin(i: number) { sound.start(); show('loading'); setTimeout(() => { load(i); yaw = 0; pitch = 0; show(''); sdk?.start(); canvas.focus(); lock(); last = performance.now(); hud.reset(); hatch.start(); if (shell) sound.suspend(); }, 40); }
function pause() { show('pause'); sound.suspend(); } function resume() { show(''); sound.start(); lock(); canvas.focus(); last = performance.now(); }
function menu() { sound.suspend(); show('start'); drawMenu(); if (sim.time > 0 || index !== 0) load(0); }
const NAMES: Key[] = ['day', 'dusk', 'night'], opened = (i: number) => i === 0 || save.stars[i - 1]! > 0 || (DEV && location.search.includes('all'));
function drawMenu() {
  $('#levels').replaceChildren(...NAMES.map((n, i) => { const b = document.createElement('button'), open = opened(i), st = save.stars[i]!; b.disabled = !open; b.setAttribute('aria-label', `${t(n)}. ${open ? `${st}/3` : t('locked')}`); b.innerHTML = `<span class="lift">${stamp(i, t(n), LEVELS[i]!.lives, open)}${st ? postmark(t('mark'), `${st}/3`) : ''}</span>${open ? `${starfish(st)}<small>${save.best[i] ? `${t('record')} ${save.best[i]}` : ''}</small>` : `<small>${t('locked')}</small>`}`; b.onclick = () => begin(i); return b; }));
  const next = Math.max(0, NAMES.findIndex((_, i) => opened(i) && !save.stars[i])); $('#play').textContent = t('play'); $('#play').onclick = () => begin(next);
  for (const b of document.querySelectorAll<HTMLElement>('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang)); $('#soundBtn').textContent = t(sound.muted ? 'soundOff' : 'soundOn'); for (const b of document.querySelectorAll<HTMLElement>('[data-gfx]')) b.setAttribute('aria-pressed', String(b.dataset.gfx === Q.level));
}
/** Последний кадр забега становится снимком на открытке. Рисуем и забираем в одном такте, пока буфер цел. */
function snapshot() { view.draw(0, false); const c = $<HTMLCanvasElement>('#photo'), w = c.width = 720, h = c.height = 900, k = Math.max(w / canvas.width, h / canvas.height), sw = w / k, sh = h / k; c.getContext('2d')!.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h); }
function finish() {
  snapshot();  const s = sim.score(), won = sim.state === 'won', st = sim.stars(), fresh = s.total > save.best[index]! && save.best[index]! > 0; save.stars[index] = Math.max(save.stars[index]!, st); save.best[index] = Math.max(save.best[index]!, s.total); store();
  $('#endTitle').textContent = t(won ? 'won' : 'over'); $('#stars').innerHTML = starfish(st); $('#post').innerHTML = stamp(index, t(NAMES[index]!), LEVELS[index]!.lives) + (won ? postmark(t('mark'), `${st}/3`) : ''); $('#card').classList.toggle('lost', !won); const rows: [Key, string][] = [['sGoal', `${s.goal}`], ['sRescued', `${sim.rescued} × 150`], ['sReached', `${sim.reached} × 20`], ['sClose', `${sim.close} × 10`]]; if (won) rows.push(['sLives', `${sim.lives} × 100`], ['sTime', `${s.time}`]); if (s.mult > 1) rows.push(['sMult', `× ${s.mult}`]); $('#total b').textContent = `${s.total}`; $('#total span').textContent = t(fresh ? 'newBest' : 'sTotal');
  $('#sheet').replaceChildren(...rows.map(([k, v]) => { const r = document.createElement('tr'); for (const q of [t(k), v]) { const c = document.createElement('td'); c.textContent = q; r.append(c); } return r; })); $('#endTip').textContent = t(st < 3 ? 'starHint' : 'fact'); $('#nextBtn').hidden = !won || index === 2; $('#again').className = !won || index === 2 ? 'ink' : 'plain'; show('end'); sdk?.gameOver({ score: s.total });
}
$('#pauseBtn').onclick = pause; $('#resume').onclick = resume; $('#again').onclick = () => begin(index); $('#nextBtn').onclick = () => begin(Math.min(2, index + 1)); for (const b of document.querySelectorAll<HTMLElement>('.toMenu')) b.onclick = menu;
$('#soundBtn').onclick = () => { sound.mute(!sound.muted); save.muted = sound.muted; store(); $('#soundBtn').textContent = t(sound.muted ? 'soundOff' : 'soundOn'); };
for (const b of document.querySelectorAll<HTMLElement>('[data-lang]')) b.onclick = () => { setLang(b.dataset.lang as Lang); save.lang = lang; store(); drawMenu(); };
for (const b of document.querySelectorAll<HTMLElement>('[data-gfx]')) b.onclick = () => { const q = b.dataset.gfx as Quality; if (q === Q.level) return; Q.level = save.gfx = q; store(); show('loading'); setTimeout(() => { cast(); load(0); drawMenu(); show('start'); ratio = top; lean = world.lean = 1; W = tried = wait = slow = 0; probe(); last = performance.now(); }, 40); };

// ---------- Вылупление ----------
/** Каждый уровень начинается в яйце: толчки ломают скорлупу, потом черепашонок выбирается наружу. Правила игры в это время стоят. */
const hatch = {
  on: false, crack: 0, kick: 0, auto: 0, open: 0, lean: 0, popped: false, born: 0, D: 0.45,
  start() {
    this.on = true; this.crack = this.kick = this.open = this.lean = this.born = 0; this.auto = 0.9; this.popped = false; const b = sim.beach; eggs.forEach((e, i) => { const a = i * 1.05 + 0.5, q = i ? 1.25 + (i % 3) * 0.32 : 0, x = Math.cos(a) * q, d = this.D - 0.35 * Number(i > 0) - Math.abs(Math.sin(a)) * q, old = i % 3 === 1; e.mesh.visible = true; e.mesh.position.set(x, b.height(x, d) + EGG * (i ? 0.28 : 0.45), -d); e.mesh.rotation.set(i ? 0.25 * Math.sin(i * 7) : 0, i * 1.9, i ? 0.3 * Math.cos(i * 5) : 0); e.crack.value = old ? 1 : i % 2 ? 0.35 : 0; e.open.value = old ? 30 : 0; e.floor.value = -EGG * (i ? 0.25 : 0.42); }); this.pose(0);
  },
  /** Толчок изнутри. */
  push(own: boolean) { if (this.popped) return; this.kick = 1; this.lean = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6); this.crack = Math.min(1, this.crack + (own ? 0.17 : 0.12)); sound.play('crack', 0, own ? 1 : 0.6); view.shake = Math.max(view.shake, 0.45); const e = eggs[0]!.mesh.position; dust.burst(e.x, e.y + EGG * 0.7, -e.z, 7, 0xe6ddcb, 1.2, 1.8, 9, 0.35, 0.22); this.auto = 1.05; },
  step(dt: number, taps: boolean) {
    sim.time += dt; sim.born = sim.time; sim.yaw = yaw = 0; if (taps) this.push(true); this.auto -= dt; if (this.auto < 0) this.push(false); this.kick = Math.max(0, this.kick - dt * 3.2); const e = eggs[0]!, s = Math.sin(this.kick * 13) * this.kick * 0.2; e.mesh.rotation.set(s * 0.6, 0, s * this.lean); e.crack.value += (this.crack - e.crack.value) * Math.min(1, dt * 14);
    if (this.crack >= 1 && !this.popped) { this.popped = true; sound.play('hatch'); const p = e.mesh.position; dust.burst(p.x, p.y + 0.3, -p.z, 60, 0xe6ddcb, 2.6, 4.5, 11, 0.4, 0.25); smoke.puff(p.x, p.y, -p.z, 4, THEMES[index]!.sand, 0.8, 0.7, 1.2, 0.28, 1.4); view.shake = 0.9; hud.note('', 0); }
    if (this.popped) { this.open += dt; e.open.value = this.open; } this.born = clamp(this.open / 2.7, 0, 1);
    // Братья поднимаются из песка один за другим.
    sim.kids.forEach((k, i) => { const t0 = 0.4 + (i % 12) * 0.17; if (k.state === 'crawl' && this.open >= t0 && this.open - dt < t0) { const y = sim.beach.height(k.x, k.d); dust.burst(k.x, y, k.d, 26, THEMES[index]!.sand, 1.4, 2.6, 12, 0.35, 0.3); if (i < 6) smoke.puff(k.x, y, k.d, 1, THEMES[index]!.sand, 0.6, 0.4, 0.5, 0.2, 1.2); } });
    if (this.born >= 1) { this.on = false; sim.safeT = 2; view.fresh = false; hud.note(t('run'), 2.4); sound.play('go'); }
  },
  /** Насколько брат ещё под песком. */
  buried(i: number) { return this.on ? 0.75 * (1 - THREE.MathUtils.smoothstep(this.open, 0.4 + (i % 12) * 0.17, 1 + (i % 12) * 0.17)) : 0; },
  pose(dt: number) {
    const b = sim.beach, m = view.me, o = this.open, ez = (a: number, c: number) => THREE.MathUtils.smoothstep(o, a, c), climb = ez(0.75, 1.9), d = this.D + (sim.d - this.D) * climb, y = b.height(0, d); void dt; Object.assign(m, stand()); m.x = sim.x; m.z = -d; m.y = y + EGG * 0.12 * (1 - climb) + Math.sin(climb * Math.PI) * 0.24; m.scale = 0.86 + 0.26 * ez(0.2, 1.7); m.pitch = (0.55 * ez(0.1, 0.5) - 0.35) * (1 - climb) - Math.sin(climb * Math.PI) * 0.3 * Number(o > 1.35) + Math.atan2(b.height(0, d + 0.4) - b.height(0, d - 0.4), 0.8) * climb; m.roll = Math.sin(o * 9) * 0.12 * (1 - ez(1.4, 2.2)); m.tuck = 1 - ez(0.15, 0.7); m.move = climb > 0 && climb < 1 ? 1 : 0.15; m.gait = o * 11; m.t = sim.time; m.lookX = Math.sin(o * 3.3) * 0.45 * ez(0.3, 0.8) * (1 - ez(2, 2.7)); m.lookY = 0.25 * ez(0.3, 0.9) * (1 - ez(1.9, 2.7)); m.panic = 0.25 * ez(0.1, 0.4) * (1 - ez(1.2, 1.8)); turtleLook.wet.value = 1 - 0.5 * ez(0.5, 2.7);
    if (this.popped) flock.add(m); view.px = sim.x; view.pd = sim.d; view.head = 0;
  },
};

// ---------- Надписи ----------
const hud = {
  noteT: 0, last: '', seaTold: false,
  reset() { this.noteT = 0; this.seaTold = false; $('#fade').style.opacity = '0'; $('#lives').replaceChildren(...Array.from({ length: LEVELS[index]!.lives }, () => document.createElement('i'))); },
  note(s: string, sec = 2.2) { $('#note').textContent = s; this.noteT = sec; },
  key(k: Key) { return t(k).replace('{hide}', t(PHONE ? (sim.swim ? 'bDive' : 'bHide') : 'space')).replace('{dodge}', PHONE ? t('bDodge') : 'E'); },
  update(dt: number) {
    this.noteT -= dt; $('#fade').style.opacity = sim.state === 'dead' && sim.stateT > 1.3 ? '1' : '0'; $('#note').style.opacity = this.noteT > 0 ? '1' : '0'; $('#fill').style.width = `${sim.progress * 100}%`; $('#me').style.left = `${clamp(sim.d / GOAL, 0, 1) * 100}%`; [...$('#lives').children].forEach((e, i) => e.classList.toggle('off', i >= sim.lives)); $('#saved').textContent = `${t('sRescued')}: ${sim.rescued}`; $('#stamina i').style.transform = `scaleX(${sim.stamina})`; $('#stamina').classList.toggle('low', sim.tired);
    let text = '', cls = '', meter = 0; const threats: [number, number][] = []; const free = sim.state === 'free' && !hatch.on, raid = sim.raid;
    if (hatch.on) { if (!hatch.popped) { text = t(PHONE ? 'hatchT' : 'hatch'); cls = 'on meter'; meter = hatch.crack; } } else if (sim.state === 'caught') { text = `${t(`caught${sim.by}` as Key)} ${PHONE ? '' : this.key('mash')}`; cls = 'on hot meter'; meter = sim.got / sim.need; } else if (sim.state === 'flipped') { text = t('flipped'); cls = 'on pair meter'; meter = sim.flips / 6; } else if (sim.state === 'fall') { text = this.key('fall'); cls = 'on'; }
    else if (free) {
      const fish = sim.fish.find((f) => f.mode === 'warn' || f.mode === 'lunge'), gull = sim.gulls.find((g) => g.mode === 'dive' && g.target < 0), ball = sim.balls.find((b) => !b.down && Math.hypot(b.x - sim.x, b.d - sim.d) < 4.5), crab = sim.crabs.find((c) => (c.mode === 'raise' || c.mode === 'lunge' || c.mode === 'chase') && Math.hypot(c.x - sim.x, c.d - sim.d) < 7), wave = sim.d > SHORE - 5 && sim.d < SHORE + 23 && sim.wave > sim.d && sim.wave - sim.d < 9;
      if (fish) { threats.push([fish.x, fish.d]); text = this.key('fish'); } else if (gull) { threats.push([gull.x, gull.d]); text = this.key('gull'); } else if (raid && raid.kind !== 'salvo' && raid.t < 2.4) { threats.push([sim.x - raid.ux * 14, sim.d - raid.ud * 14]); text = this.key(raid.kind); } else if (ball) text = this.key('ball'); else if (crab) { threats.push([crab.x, crab.d]); if (crab.mode !== 'chase') text = this.key('crab'); } else if (wave) text = this.key('wave');
      if (text) cls = 'on hot'; else if (sim.kids.some((k) => k.state === 'flipped' && Math.hypot(k.x - sim.x, k.d - sim.d) < 6)) { text = t('kidnear'); cls = 'on'; } else if (Math.cos(yaw) < -0.3 && sim.time > 2) { text = t('turn'); cls = 'on'; } else if (sim.tired) { text = t('tired'); cls = 'on'; }
      if (sim.swim && sim.d > SHORE + 20 && !this.seaTold) { this.seaTold = true; this.note(t('sea'), 4); }
    }
    if (text !== this.last) { this.last = text; $('#ptext').textContent = text; } $('#prompt').className = cls; $('#meter i').style.transform = `scaleX(${clamp(meter, 0, 1)})`; if (sim.state === 'flipped') { const a = sim.lastFlip >= 0; for (const [q, on] of [['#kA', a], ['#kD', !a], ['#tLeft', a], ['#tRight', !a]] as const) $(q).classList.toggle('now', on); }
    const T = $('#touch'); T.className = sim.state === 'flipped' ? 'flip' : sim.state === 'caught' ? 'fight' : ''; const label = t(sim.state === 'caught' ? 'bFight' : sim.swim ? 'bDive' : 'bHide'); if ($('#tHide').textContent !== label) $('#tHide').textContent = label;
    const box = $("#arrows"); while (box.children.length < threats.length) box.append(document.createElement('b')); [...box.children].forEach((e, i) => { const q = threats[i]; (e as HTMLElement).hidden = !q; if (q) (e as HTMLElement).style.transform = `rotate(${Math.atan2(q[0] - sim.x, q[1] - sim.d) - yaw}rad)`; });
  },
};

// ---------- Что видно ----------
const view = {
  faces: [] as number[], fov: 0, rush: 0, kick: 0, grit: 0, slowT: 0, farT: 3, fly: null as null | { r: Raid; t: number }, shake: 0, roll: 0, hide: 0, eye: 0.5, hurt: 0, swimK: 0, buoy: 0, tilt: 0, under: false,
  reset() { this.kick = this.grit = this.slowT = 0; this.fly = null; this.farT = 3; this.shake = this.hide = this.hurt = this.roll = this.tilt = 0; this.fresh = true; this.swimK = 0; this.px = sim.x; this.pd = sim.d; },
  event(e: Event) {
    const l = e.x === undefined ? 0 : Math.hypot(e.x - sim.x, e.d! - sim.d), vol = 1 / (1 + l * 0.05), pan = e.x === undefined || l < 0.5 ? 0 : clamp(Math.sin(Math.atan2(e.x - sim.x, e.d! - sim.d) - yaw) * 0.8, -1, 1), P = (s: string, v = vol) => sound.play(s, pan, v), S = new THREE.Color(THEMES[index]!.sand).multiplyScalar(0.72).getHex(), y = sim.y;
    switch (e.type) {
      case 'step': if (sim.swim) P('stroke'); else { P('step', 1); { const k = Math.floor(sim.gait / Math.PI) % 2 ? 0.45 : -0.45; dust.burst(sim.x + Math.cos(this.head) * k, y, sim.d - Math.sin(this.head) * k, 14, sim.d > SHORE - 16 ? THEMES[index]!.wet : S, 0.8, 1.3, 11, 0.15, 0.24); } } break;
      case 'gullwarn': P('gull', 1.5); break; case 'gullkid': P('gull', 0.5); break; case 'incoming': P('whistle', vol); break; case 'claw': P('claw', 1); break; case 'fishwarn': P('growl', 1); break; case 'lunge': P('rush', 1); break;
case 'blast': { P('blast', Math.max(0.2, vol)); this.boom(e.x!, e.d!, 1, l); world.ground?.stamp(e.x!, e.d!, Math.random() * 6, 1.9, 1.9, 2, 0.24); break; }
      case 'raidstrafe': this.fly = { r: sim.raid!, t: 0 }; P('gull', 1.6); sound.play('swoop', pan, 1); break; case 'raidcross': P('gull', 0.3); sound.play('horn', pan, 0.8); break; case 'raidsalvo': sound.play('horn', 0, 1); break; case 'throw': P('throw', 0.8); break;
      case 'spurt': { const h = sim.beach.height(e.x!, e.d!), wet = e.d! > SHORE - 14; P('spurt', vol * (l < 6 ? 1 : 0.6)); dust.burst(e.x!, h, e.d!, l < 12 ? 26 : 9, wet ? THEMES[index]!.wet : S, 1.1, 6.5, 17, 0.12, 0.34); if (Math.random() < 0.45) smoke.puff(e.x!, h, e.d!, 1, THEMES[index]!.sand, 0.6, 3, 0.4, 0.7, 0.9); world.ground?.stamp(e.x!, e.d!, Math.random() * 6, 0.42, 0.42, 2, 0.13); if (l < 5) this.shake = Math.max(this.shake, 0.55 - l * 0.07); break; }
      case 'skid': P('spurt', 0.7 * vol); dust.burst(e.x!, sim.beach.height(e.x!, e.d!), e.d!, 40, S, 3, 3, 14, 0.3, 0.32); break; case 'tock': P('tock', vol); dust.burst(e.x!, Math.max(sim.beach.height(e.x!, e.d!), 0) + 1, e.d!, 8, 0xd8b48c, 2.5, 2, 12, 0.1, 0.4); break;
      case 'plop': P('plop', vol); dust.burst(e.x!, 0.1, e.d!, 16, 0xf0f8f6, 1.2, 4, 12, 0.15, 0.6); dust.burst(e.x!, -0.6, e.d!, 7, 0xd8fff6, 0.4, 0.6, -2.5, 0.2, 0.6); break;
      case 'near': P('whizz', 1); this.shake = Math.max(this.shake, 0.5); this.kick = Math.max(this.kick, 0.4); break;
      case 'hit': P('hit', 1); this.shake = Math.max(this.shake, 1); this.hurt = 0.75; this.grit = Math.max(this.grit, 0.5); break; case 'push': hud.note(t('push'), 2.6); sound.play('go'); break;
      case 'caught': P('caught'); this.shake = 0.8; this.hurt = 1; if (e.by === 'gull') dust.burst(sim.x, y + 0.5, sim.d, 25, 0xffffff, 3, 3, 3); break; case 'struggle': P('struggle'); this.shake = Math.max(this.shake, 0.35); break;
      case 'escaped': P('free'); break; case 'land': P('land'); world.ground?.stamp(sim.x, sim.d, 0, 1, 1, 2, 0.12); dust.burst(sim.x, y, sim.d, 110, S, 4, 5, 16, 0.3, 0.35); this.shake = 0.7; break; case 'flipped': P('flipped'); break; case 'rock': P('rock'); break; case 'upright': P('free'); break; case 'dodge': P('dodge'); if (!sim.swim) dust.burst(sim.x, y, sim.d, 24, S, 3, 3); else dust.burst(sim.x, y, sim.d, 18, 0xd8fff6, 1.5, 2, -2); break;
      case 'missed': P('dodge', 0.7); if (l < 4) { hud.note(t('braced'), 1.2); dust.burst(e.x!, y + 0.4, e.d!, 20, S, 4, 3); } break; case 'braced': hud.note(t('braced'), 1.2); this.shake = 1; break;
      case 'wave': P('splash', 1); this.shake = 0.9; dust.burst(sim.x, 0.2, sim.d, 90, 0xf4fbf7, 5, 5); break; case 'under': P('rush', 0.7); break; case 'sting': P('sting'); this.hurt = 0.6; hud.note(t('sting')); break;
      case 'rescue': P('rescue', 1); hud.note(t('rescued')); dust.burst(e.x!, sim.beach.height(e.x!, e.d!) + 0.3, e.d!, 26, 0xffe07a, 2, 4, 6); break; case 'kidsea': P('kidsea', vol); break;
      case 'lost': P('lost', 1); hud.note(`${t(`lost${e.by}` as Key)}. ${sim.lives > 0 ? `${t('nextkid')}. ${t('left')}: ${sim.lives}` : ''}`, 3.2); break; case 'respawn': yaw = 0; pitch = 0; this.fresh = true; this.roll = 0; break; case 'won': P('won', 1); break;
    }
  },
  // Поза героя сглаживается отдельно от правил: физика знает только точку, тело поворачивается и наклоняется плавно.
  me: stand(), head: 0, slopeP: 0, slopeR: 0, look: new THREE.Vector3(), at: new THREE.Vector3(), fresh: true, dist: 3.6, lift: 0, deep: false, moveK: 0, px: 0, pd: 0, glanceX: 0, glanceY: 0,
  /** Взрыв песка: столб, клубы пыли, толчок камеры. Совсем рядом глохнет слух и время на миг вязнет. */
  boom(x: number, d: number, k: number, l: number) {
    const T = THEMES[index]!, wet = d > SHORE - 14, h = sim.beach.height(x, d), c = new THREE.Color(wet ? T.wet : T.sand).multiplyScalar(0.72).getHex(); dust.burst(x, h, d, Math.round(230 * k), c, 6, 15 * k, 17, 1, 0.8); dust.burst(x, h, d, Math.round(110 * k), c, 2.2, 22 * k, 19, 0.6, 0.6); smoke.puff(x, h, d, 7, c, 1.5 * k, 9 * k, 1.6, 0.9, 2.2); smoke.puff(x, h, d, 7, T.sand, 2.2 * k, 2.2, 7, 0.75, 2.6);
    const f = clamp(1 - l / 16, 0, 1); this.shake = Math.max(this.shake, 1.35 * f); this.kick = Math.max(this.kick, f * 1.2); if (l < 4.5) { this.grit = 1; this.slowT = 0.3; sound.daze(1 - l / 7); }
  },
  /** Вдалеке тоже рвётся: пляж воюет целиком, а не только рядом с героем. */
  war(dt: number) {
    this.kick = Math.max(0, this.kick - dt * 3); this.grit = Math.max(0, this.grit - dt * 0.38); this.slowT = Math.max(0, this.slowT - dt); if (this.fly) { this.fly.t += dt; if ((this.fly.t - RAID_WARN) * RAID_SPEED > 60) this.fly = null; }
    if (hatch.on || sim.state === 'dead' || sim.swim || sim.d < 6) return; this.farT -= dt; if (this.farT > 0) return; this.farT = (sim.pushed ? 0.7 : sim.raid ? 1.1 : 2.4) * (0.6 + Math.random() * 0.8); const a = yaw + (Math.random() - 0.5) * 1.5, q = 19 + Math.random() * 24, x = sim.x + Math.sin(a) * q, d = sim.d + Math.cos(a) * q; if (d > SHORE - 4 || d < 0 || Math.abs(x) > 44) return;
    const T = THEMES[index]!, h = sim.beach.height(x, d), c = new THREE.Color(T.sand).multiplyScalar(0.7).getHex(); dust.burst(x, h, d, 70, c, 4, 15, 17, 1, 1.3); smoke.puff(x, h, d, 3, c, 2, 9, 1.5, 0.95, 2.2); smoke.puff(x, h, d, 3, T.sand, 2.8, 2.5, 4, 0.8, 2.8); sound.play('far', clamp(Math.sin(a - yaw) * 1.2, -1, 1), 0.5 + Math.random() * 0.3); this.shake = Math.max(this.shake, 0.22);
  },
  /** Камера вылупления: смотрит в мордочку у самой скорлупы, потом облетает сбоку и встаёт за спину. */
  birth(dt: number) {
    hatch.pose(dt); const o = hatch.open, k = THREE.MathUtils.smoothstep(o, 1.15, 2.7), b = sim.beach, m = this.me, e = eggs[0]!.mesh.position, wide = W < H ? 1.35 : 1; const a = 2.55 * (1 - k), r = (2.35 * wide - hatch.crack * 0.3 + THREE.MathUtils.smoothstep(o, 0, 0.7) * 0.35) * (1 - k) + 3.6 * wide * k, tx = e.x + (m.x - e.x) * k, tz = e.z + (m.z - e.z) * k, x = tx - Math.sin(a) * r, z = tz + Math.cos(a) * r, el = 0.5 + 0.45 * k, q = this.shake * this.shake * 0.05 * CALM, j = () => (Math.random() - 0.5) * q;
    const ty = (e.y + 0.12) * (1 - k) + (m.y + 0.92) * k; cam.position.set(x + j(), Math.max(b.height(x, -z) + 0.3, e.y + el), z + j()); this.look.set(tx, ty, tz - 2.2 * k).sub(cam.position); cam.rotation.set(Math.atan2(this.look.y, Math.hypot(this.look.x, this.look.z)), Math.atan2(-this.look.x, -this.look.z), j() * 0.3); this.at.set(sim.x, m.y + 0.42, -sim.d - 0.35); this.dist = 3.7 * wide; this.lift = 0; this.fresh = o < 2.3;
  },
  hero(dt: number, ease: (k: number) => number) {
    const s = sim, b = s.beach, T = s.time, m = this.me, vx = s.x - this.px, vd = s.d - this.pd, v = Math.hypot(vx, vd); this.px = s.x; this.pd = s.d; const free = s.state === 'free', flip = s.state === 'flipped', caught = s.state === 'caught';
    const want = free && s.speed > 0.4 && v > 1e-4 && v < 2 && s.dodgeT <= 0 ? Math.atan2(vx, vd) : s.swim ? s.yaw : this.head; if (this.fresh) this.head = s.yaw; else this.head += Math.atan2(Math.sin(want - this.head), Math.cos(want - this.head)) * ease(s.swim ? 5 : 7);
    this.swimK += (Number(s.swim) - this.swimK) * ease(4); this.hide += (Number(s.hiding && !s.swim) - this.hide) * ease(8); this.moveK += ((free ? clamp(s.speed / 2.4, 0, 1) : 0) - this.moveK) * ease(8);
    const c = Math.cos(this.head), q = Math.sin(this.head), e = 0.42, H = (f: number, r: number) => b.height(s.x + q * f + c * r, s.d + c * f - q * r); const sp = s.swim ? clamp(Math.sin(s.pitch) * 0.8 * this.moveK, -0.7, 0.6) : Math.atan2(H(e, 0) - H(-e, 0), 2 * e), sr = s.swim ? 0 : Math.atan2(H(0, e * 0.7) - H(0, -e * 0.7), 1.4 * e); this.slopeP += (sp - this.slopeP) * ease(9); this.slopeR += (sr - this.slopeR) * ease(9);
    const turnBody = flip ? Math.PI + s.lastFlip * Math.min(0.55, 0.12 + s.flips * 0.08) * Math.max(0.25, Math.cos(s.stateT * 3)) : s.state === 'fall' ? s.stateT * 5 : 0; this.roll += (turnBody - this.roll) * ease(s.state === 'fall' ? 30 : 9); const lean = s.dodgeT > 0 ? (s.dodgeX * c - s.dodgeD * q) * -0.45 : 0; this.tilt += (lean - this.tilt) * ease(12);
    // Время от времени осматривается; в покое чаще.
    const g = Math.sin(T * 0.63) + Math.sin(T * 1.17 + 2); this.glanceX += ((Math.abs(g) > 1.1 ? Math.sign(g) * 0.5 : 0) * (1 - this.moveK * 0.6) - this.glanceX) * ease(3.5); this.glanceY += ((Math.sin(T * 0.41 + 1) > 0.55 ? 0.3 : 0.05) - this.glanceY) * ease(3);
    const surf = seaLevel(s.x, s.d, T), float = s.d > SHORE - 9 && !s.swim && free && surf > s.y + 0.06 ? Math.min(0.5, surf - 0.06 - s.y) : 0; this.buoy += (float - this.buoy) * ease(5); const top = THREE.MathUtils.smoothstep(s.y, -1.15, -0.4) * this.swimK; m.x = s.x; m.z = -s.d; m.y = s.y + this.buoy + (surf - 0.13 - s.y) * top - this.hide * 0.17 + (flip ? 0.3 : 0); m.yaw = this.head; m.pitch = this.slopeP * (1 - top * 0.7) + (caught ? 0.25 : 0); m.roll = this.roll + this.tilt - this.slopeR * (flip ? -1 : 1); m.gait = s.gait * (s.swim ? 1.15 : 1) + (s.swim ? T * 1.6 * (1 - this.moveK) : 0); m.move = s.swim ? 0.55 + 0.45 * this.moveK : this.moveK; m.swim = this.swimK; m.panic = caught || flip ? 1 : s.state === 'fall' ? 0.8 : 0; m.tuck = this.hide; m.lookX = -this.glanceX; m.lookY = this.glanceY + this.swimK * 0.12; m.t = T; m.near = true; m.scale = 1.12;
    turtleLook.wet.value += ((s.swim || s.d > SHORE - 3 ? 1 : 0) - turtleLook.wet.value) * ease(s.swim ? 3 : 0.25); turtleLook.sand.value = 1 - turtleLook.wet.value;
    if (s.state !== 'dead') flock.add(m);
    // Песок из-под ласт, пока черепашонок ползёт.
    if (dt > 0 && free && !s.swim && this.moveK > 0.35 && Math.random() < dt * 26 * this.moveK) { const side = Math.random() < 0.5 ? -1 : 1, x = s.x + c * side * 0.42 - q * 0.1, d = s.d - q * side * 0.42 - c * 0.1; dust.burst(x, b.height(x, d), d, 5, s.d > SHORE - 16 ? THEMES[index]!.wet : THEMES[index]!.sand, 0.5, 0.9, 9, 0.12, 0.2); }
  },
  follow(dt: number, ease: (k: number) => number) {
    const s = sim, b = s.beach, m = this.me, up = s.state === 'caught' && s.by === 'gull'; this.rush += (clamp((s.speed - 2.6) / 1.3, 0, 1) * Number(s.state === 'free') - this.rush) * ease(5); const el = clamp(0.235 - this.rush * 0.055 - pitch * (s.swim ? 0.75 : 0.95), 0.03, 1.2), far = (s.swim ? 4.1 : 3.7) * (W < H ? 1.12 : 1) + (up ? 2.5 : 0) + (s.state === 'flipped' ? -0.6 : 0) - this.rush * 0.55;
    const tx = s.x + Math.sin(yaw) * 0.35, td = s.d + Math.cos(yaw) * 0.35, ty = m.y + 0.42; if (this.fresh || Math.hypot(tx - this.at.x, td + this.at.z) > 7) { this.at.set(tx, ty, -td); this.dist = far; this.lift = 0; } else { const k = ease(11); this.at.x += (tx - this.at.x) * k; this.at.z += (-td - this.at.z) * k; this.at.y += (ty - this.at.y) * ease(6); }
    // Предметы между камерой и героем: подъезжаем ближе, а не смотрим сквозь них.
    const cx = -Math.sin(yaw), cd = -Math.cos(yaw); let free = far; for (const p of b.props) { if (Math.abs(p.d - s.d) > 8 || p.kind === 'bottle' || p.kind === 'sandal') continue; for (const [x, d, r] of p.solid) { const ax = x - this.at.x, ad = d + this.at.z, on = ax * cx + ad * cd; if (on < 0.6 || on > far + r) continue; const off = Math.abs(ax * cd - ad * cx); if (off < r + 0.25) free = Math.min(free, Math.max(2.1, on - r - 0.35)); } } this.dist += (free - this.dist) * ease(free < this.dist ? 12 : 2.5);
    const h = Math.cos(el) * this.dist, x = this.at.x + cx * h, d = -this.at.z + cd * h; let y = this.at.y + Math.sin(el) * this.dist + Math.max(0, far - this.dist) * 0.3; const bed = b.height(x, d); if (s.swim) this.deep = bed < -1.5 && s.y < (this.deep ? -0.95 : -1.2); else this.deep = false;
    let need = 0; for (let i = 1; i <= 4; i++) { const f = i / 4; need = Math.max(need, b.height(this.at.x + cx * h * f, -this.at.z + cd * h * f) + 0.3 * f + 0.1 - (this.at.y + (y - this.at.y) * f)); } this.lift += (need - this.lift) * ease(need > this.lift ? 10 : 3); y += this.lift; if (this.deep) y = Math.min(y, -0.42); else if (s.swim) y = Math.max(y, 0.62); y = Math.max(y, bed + 0.3);
    const run = Math.sin(s.gait) * 0.035 * this.rush * CALM, q = (this.shake * this.shake * 0.085 + s.press * 0.012) * CALM, j = () => (Math.random() - 0.5) * q; cam.position.set(x + j(), this.fresh ? y : cam.position.y + (y - cam.position.y) * ease(9) + j(), -d); if (cam.position.y > -0.3 && cam.position.y < 0.45 && d > SHORE) cam.position.y = y; cam.position.y = Math.max(cam.position.y, bed + 0.25);
    this.look.set(this.at.x + Math.sin(yaw) * 2.2, this.at.y + 0.5 - Math.min(1.1, Math.max(0, this.lift) * 0.7) + pitch * (pitch > 0 ? 2.2 : 0.5) + (up ? 0.6 : 0), this.at.z - Math.cos(yaw) * 2.2); const v = this.look.sub(cam.position); cam.rotation.set(Math.atan2(v.y, Math.hypot(v.x, v.z)) + j() * 0.3, Math.atan2(-v.x, -v.z), j() * 0.4 + run * 0.35 - this.tilt * 0.16); this.fresh = false;
  },
  /** Меню: герой ползёт к морю, камера медленно обходит его. */
  menu(dt: number) {
    const s = sim, b = s.beach, T = s.time, D = SHORE - 21 + Math.sin(T * 0.05) * 3; void dt; const place = (x: number, d: number, yaw: number, i: number, look: number) => { const p = stand(), e = 0.42; p.x = x; p.z = -d; p.y = b.height(x, d); p.yaw = yaw; p.gait = T * 5 + i * 1.7; p.pitch = Math.atan2(b.height(x, d + e) - b.height(x, d - e), 2 * e); p.roll = -Math.atan2(b.height(x + e, d) - b.height(x - e, d), 2 * e); p.lookX = look; p.lookY = 0.12; p.t = T + i; flock.add(p); return p; };
    const m = place(0, D, 0.12, 0, Math.sin(T * 0.5) * 0.25); place(-2.1, D + 2.6, 0.05, 1, 0); place(1.9, D + 4.6, -0.12, 2, 0.1); place(-0.6, D + 7.4, 0.1, 3, 0); place(3.6, D + 9, -0.05, 4, 0); place(-4.4, D + 8, 0.1, 5, 0); const w = Math.sin(T * 0.06) * 0.22 - (W > H * 1.3 ? 0.45 : 0), r = W < H ? 4.6 : 2.9; cam.position.set(m.x + Math.sin(w) * r, 0, m.z + Math.cos(w) * r); cam.position.y = Math.max(m.y + 0.85, b.height(cam.position.x, -cam.position.z) + 0.4); { const wide = W > H * 1.3; cam.lookAt(m.x, m.y + (wide ? 0.72 : 1.1), m.z); if (wide) cam.rotation.set(-0.1, w + 0.46, 0); } this.px = s.x; this.fresh = true; Object.assign(this.me, m); sim.wave = SHORE + 34 - ((T * 7.5) % 43);
  },
  draw(dt: number, demo: boolean) {
    const s = sim, T = s.time, b = s.beach; this.shake = Math.max(0, this.shake - dt * 1.7); this.hurt = Math.max(0, this.hurt - dt * 1.4); const ease = (k: number) => 1 - Math.exp(-dt * k);
    eggs.forEach((e) => { e.mesh.visible = !demo && s.d < 26; }); if (!demo) this.war(dt); if (demo) this.menu(dt); else if (hatch.on) this.birth(dt); else { this.hero(dt, ease); this.follow(dt, ease); }
    { const f = (W < H ? 72 : 54) + (demo ? 0 : (this.rush * 7 + (s.dodgeT > 0 ? 5 : 0) + this.kick * 5) * CALM); if (Math.abs(f - this.fov) > 0.02) { cam.fov = this.fov = this.fov ? this.fov + (f - this.fov) * (dt ? ease(9) : 1) : f; cam.updateProjectionMatrix(); } }
    const mx = this.me.x, md = -this.me.z, ax = demo ? 0 : Math.sin(yaw), ad = demo ? 1 : Math.cos(yaw); if (world.ground) { const G = world.ground; if (dt > 0) { const near = (d: number) => Math.abs(d + cam.position.z) < 34; if (demo) G.trail(-1, mx, md, 0.12, 1.05); else if (s.state === 'free' && !s.swim) G.trail(-1, s.x, s.d, this.head, 1.05); s.kids.forEach((k, i) => { if (k.state === 'crawl' && near(k.d)) G.trail(i, k.x, k.d, k.yaw, 0.85); }); s.crabs.forEach((c, i) => { if (near(c.d)) G.trail(100 + i, c.x, c.d, c.face, 0.7); }); } G.contact(0, mx, md, 0.62, s.swim || this.me.y - b.height(mx, md) > 0.9 ? 0 : 1); }
    this.under = world.update(T, cam.position, s.wave, { x: mx, d: md, y: demo ? 0 : s.y }, { x: ax, d: ad });
    if (!demo) { let near = 1; const F = 0.42; s.kids.forEach((k, i) => { const dx = k.x - cam.position.x, dz = -k.d - cam.position.z, on = dx * Math.sin(yaw) - dz * Math.cos(yaw); if (k.state === 'gone' || on < -2 || on > 58) return; const p = stand(), close = Math.hypot(k.x - s.x, k.d - s.d) < 7.5, sw = k.state === 'swim', fl = k.state === 'flipped' || k.state === 'taken'; p.x = k.x; p.z = -k.d; p.y = sw && k.y > -0.8 ? seaLevel(k.x, k.d, T) - 0.14 : k.y + (k.state === 'flipped' ? 0.3 : 0) - hatch.buried(i); if (hatch.on && hatch.buried(i) > 0.7) return; p.yaw = k.yaw; p.gait = T * (sw ? 3 : 5.5) * (0.8 + k.speed * 0.2) + i; p.swim = Number(sw); p.t = T + i * 1.3; p.near = close; p.panic = fl ? 0.7 : 0; if (k.state === 'flipped') p.roll = Math.PI + Math.sin(T * 2.2 + i) * 0.16; if (close && !sw && !fl) { p.pitch = Math.atan2(b.height(k.x, k.d + F) - b.height(k.x, k.d - F), 2 * F); p.roll = -Math.atan2(b.height(k.x + F, k.d) - b.height(k.x - F, k.d), 2 * F); p.lookX = Math.sin(T * 0.7 + i * 2) * 0.25; } if (close && !sw && k.state !== 'taken' && near < 7) world.ground?.contact(near++, k.x, k.d, 0.58, 0.9 * clamp((6.6 - Math.hypot(k.x - s.x - Math.sin(yaw) * 2, k.d - s.d - Math.cos(yaw) * 2)) / 1.2, 0, 1)); flock.add(p); }); for (; near < 7; near++) world.ground?.contact(near, 0, -99, 1, 0); }
    flock.flush();
    let blot = 0; gulls.begin(); if (!this.under && !demo) { const v = gulls.one, shade = (x: number, d: number, r: number, k: number) => { if (blot < 14) blots[blot++]!.put(b, x, d, r, k); }; s.gulls.forEach((g, i) => { const dive = g.mode === 'dive' ? clamp(g.t / s.level.dive, 0, 1) : 0, hold = g.mode === 'carry' || (g.mode === 'leave' && g.prey >= 0), glide = Math.sin(T * 0.7 + i * 2.3) > -0.2; v.root.position.set(g.x, g.y, -g.d); if (v.root.position.distanceTo(cam.position) < 2.4) return; /* не закрываем весь экран перьями */ v.root.rotation.set(dive ? -0.75 * Math.sin(dive * Math.PI * 0.85) : g.mode === 'leave' ? 0.3 : 0, -g.heading, g.mode === 'circle' ? -0.3 + Math.sin(T * 0.9 + i) * 0.06 : 0); v.flap(T * (hold || g.mode === 'leave' ? 13 : 5.5) + i * 2, dive > 0.8 ? 0.5 : dive ? 0.06 : g.mode === 'circle' ? (glide ? 0.05 : 0.45) : 0.75, dive < 0.8 ? Math.min(1, dive * 2.2) * 0.8 : (1 - dive) * 4 * 0.8, hold ? 1 : dive > 0.6 ? (dive - 0.6) * 2.5 : 0); gulls.add(); if (g.mode === 'dive') { const me = g.target < 0; shade(g.x + (g.ax - g.x) * dive, g.d + (g.ad - g.d) * dive, 1.3 + dive * 1.2, (me ? 0.6 : 0.35) * (0.3 + dive * 0.7)); } });
      // Стая налёта: клином вдоль строчки попаданий, тени бегут по песку перед ней.
      if (this.fly) { const { r, t: ft } = this.fly, q = (ft - RAID_WARN) * RAID_SPEED - RAID_REACH; for (let i = 0; i < 3; i++) { const lane = (i - 1) * 2.6, back = i === 1 ? 0 : 2.4, x = r.x + r.ux * (q - back) + r.ud * lane, d = r.d + r.ud * (q - back) - r.ux * lane, h = Math.max(0, b.height(clamp(x, -40, 40), d)); v.root.position.set(x, h + 8.2 + Math.sin(T * 2 + i * 2) * 0.4 + Math.max(0, Math.abs(q) - 18) * 0.22, -d); v.root.rotation.set(q < -16 ? -0.2 : 0.02, -Math.atan2(r.ux, r.ud), Math.sin(T * 1.7 + i) * 0.12); v.flap(T * 9 + i * 1.9, 0.5, 0.12); gulls.add(); if (Math.abs(q) < 34) shade(x, d, 1.7, 0.42); } } } gulls.end();
    s.balls.forEach((q) => { if (!q.down && blot < 14) blots[blot++]!.put(b, q.x, q.d, 0.8 + 2.2 * (q.t / q.T), 0.25 + 0.4 * (q.t / q.T)); }); for (; blot < 14; blot++) blots[blot]!.mesh.visible = false;
    balls.forEach((m, i) => { const q = s.balls[i]; m.visible = !!q && Math.hypot(q.x - cam.position.x, q.y - cam.position.y, q.d + cam.position.z) > 2.3; if (q) { m.position.set(q.x, q.y, -q.d); m.rotation.set(-q.spin * 0.8, 0.4, q.spin * 0.5); m.scale.setScalar(clamp((9 - q.t) * 2, 0, 1)); } });
    crabs.begin(); if (!demo) s.crabs.forEach((c, i) => { if (Math.abs(c.d - s.d) > 40) return; const v = crabs.one, to = -c.face, was = this.faces[i] ?? to; this.faces[i] = was + Math.atan2(Math.sin(to - was), Math.cos(to - was)) * ease(8); v.root.position.set(c.x, b.height(c.x, c.d), -c.d); v.root.rotation.y = this.faces[i]!; v.pose(T + i, c.mode === 'chase' || c.mode === 'lunge' || c.mode === 'hold' ? 1 : c.mode === 'idle' && c.t > 1 ? 0.6 : 0, c.mode === 'raise' ? 1 : c.mode === 'lunge' ? 0.7 : c.mode === 'chase' ? 0.35 : 0.1, c.mode === 'hold' ? 1 : c.mode === 'lunge' ? 0.8 : 0); crabs.add(); }); crabs.end(); shots.draw(demo ? [] : s.shots); smoke.update(dt, H * ratio);
    // Гребень рвётся брызгами там, где он ближе всего.
    if (dt > 0 && !demo && !this.under && Math.abs(s.wave - s.d) < 26 && s.wave < SHORE + 24 && s.wave > SHORE - 2 && Math.random() < dt * 40) { const x = s.x + (Math.random() - 0.5) * 34, d = s.wave - 1 - 1.3 * Math.sin(x * 0.07 + 1) - 0.5 * Math.sin(x * 0.21); dust.burst(x, 1.35, d, 7, 0xf2f8f6, 0.9, 2.2, 10, 1.2, 0.45); if (Math.random() < 0.2) smoke.puff(x, 1, d, 1, 0xe8f0ee, 0.9, 0.8, 0.8, 0.2, 1); }
    fishes.forEach((v, i) => { const f = s.fish[i]; v.root.visible = !!f; if (!f) return; v.root.position.set(f.x, f.y, -f.d); v.root.rotation.set(Math.atan2(f.vy, Math.hypot(f.vx, f.vd)), -Math.atan2(f.vx, f.vd), 0); v.pose(T, f.mode === 'lunge' ? 1 : f.mode === 'hold' ? 0.5 : 0.25, Math.hypot(f.vx, f.vd)); });
    dust.update(dt); for (const [q, v] of [['#burrow', this.hide * 0.35 + s.press * 0.12], ['#hurt', Math.max(this.hurt * 0.7, (1 - s.hp) * 0.85)], ['#grit', Math.min(1, this.grit * 1.3)]] as const) { const e = $(q), o = demo ? 0 : v; e.style.opacity = `${o}`; e.style.visibility = o > 0.01 ? 'visible' : 'hidden'; } odd = !odd; beat++; world.prepare(renderer, cam, Q.level === 'high' || (demo ? !odd : s.d > SHORE - 34 ? beat % 3 === 1 : s.d > SHORE - 60 ? beat % 6 === 1 : beat % 12 === 1)); /* вдали от воды отражение почти не видно */ renderer.shadowMap.needsUpdate = odd || !world.sun.shadow.map; paintFrame(); // тени и отражение по очереди
  },
};

// ---------- Цикл ----------
const DT = 1 / 60; let last = performance.now(), acc = 0, bot: ReturnType<typeof makeBot> | null = null, wonT = 0;
function step(dt: number) {
  resize(); const demo = screen !== '' && screen !== 'pause' && screen !== 'end';
  if (demo) { // в меню живёт только стая
    acc += dt; while (acc >= DT) { sim.time += DT; (sim as any).kidsStep(DT); acc -= DT; } sim.events.length = 0; view.draw(dt, true); sim.time ||= DT; return;
  }
  if (screen === '' && !shell) {
    if (view.slowT > 0) dt *= 0.45; const taps = hit.size > 0; acc += dt; if (hatch.on) { read(acc); while (acc >= DT) acc -= DT; hatch.step(dt, taps); } else if (acc >= DT) { let i = read(acc); while (acc >= DT) { if (DEV && bot) { i = bot(sim, DT); yaw += (i.yaw - yaw) * 0.12; pitch = i.pitch; } sim.step(DT, i); acc -= DT; i.dodge = i.left = i.right = i.mash = false; } }
    const hidden = view.hide; for (const e of sim.events.splice(0)) view.event(e); if (sim.hiding && hidden < 0.05 && !sim.swim) { sound.play('hide'); world.ground?.stamp(sim.x, sim.d, sim.yaw, 0.75, 0.85, 2, 0.1); }
    hud.update(dt); const danger = sim.state === 'caught' ? 1 : sim.gulls.some((g) => g.mode === 'dive' && g.target < 0) || sim.balls.some((b) => !b.down) || sim.fish.length || sim.crabs.some((c) => c.mode === 'raise' || c.mode === 'lunge') ? 0.8 : hatch.on ? 0.05 : 0.3 + 0.5 * Number(!!sim.raid || (sim.pushed && sim.d < SHORE)) + sim.press * 0.3; sound.update(clamp(sim.d / SHORE, 0, 1), view.under, danger, sim.time, true);
    if (sim.state === 'won' || sim.state === 'over') { wonT += dt; if (wonT > (sim.state === 'won' ? 1.8 : 0.2)) { wonT = 0; finish(); } } else wonT = 0;
  }
  view.draw(screen === '' && !shell ? dt : 0, false);
}
function frame(now: number) { requestAnimationFrame(frame); const raw = now - last; last = now; if (document.hidden && !DEV) return; if (screen === '') tune(raw); if (!(DEV && window.game?.hold)) step(Math.min(0.1, Math.max(0, raw / 1000))); }
$('#crawl').innerHTML = `<svg viewBox="-46 -40 92 78">${turtle('#eef0e6', '#123c47')}</svg>`; drawGrit($<HTMLCanvasElement>('#grit')); load(0); drawMenu(); show('start'); if (DEV) window.game = { hatch, smoke: () => smoke, skip: () => { hatch.on = false; }, get sim() { return sim; }, get world() { return world; }, view, cam, renderer, begin, step, show, finish, sound, look: (y: number, p: number) => { yaw = y; pitch = p; }, auto: (k = 0.9) => { bot = makeBot(k, Math.random); }, manual: () => { bot = null; }, info: () => ({ screen, ratio, slow, gfx: Q.level, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, locked }) };
/** До первого кадра меряем видеокарту и сразу берём разрешение, которое она тянет. При первом запуске на совсем слабой включаем низкую графику; выбор игрока не трогаем. */
function probe() {
  const gl = renderer.getContext(), px = new Uint8Array(4), one = () => { const a = performance.now(); view.draw(0.001, true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
  resize(); for (let i = 0; i < 3; i++) one(); const ms = Math.min(one(), one(), one(), one()); if (ms > 80 && !save.gfx && !asked && Q.level !== 'low') { Q.level = 'low'; cast(); load(0); drawMenu(); } if (ms > 22 && ratio > low) { ratio = ms > 30 ? low : Math.max(low, ratio * 0.8); W = 0; }
}
probe();
requestAnimationFrame((n) => { last = n; frame(n); sdk?.ready(); sdk?.autoPause(document); });
// Обложка: http://localhost:8150/?cover=1 в сборке для разработки, снимает tools/cover.mjs.
if (DEV && location.search.includes('cover')) setTimeout(() => {
  load(0); window.game.hold = true; document.body.dataset.screen = ''; for (const q of ['#hud', '#touch']) $(q).style.display = 'none'; resize(); sim.crabs = []; sim.gulls = []; sim.time = 11.4;
  for (let i = 0; i < 60; i++) { sim.time += 1 / 30; const D = SHORE - 21.4; world.ground?.trail(-1, 5 - (60 - i) * 0.05, D + 1.4 - (60 - i) * 0.028, 1.05, 1.05); }
  const put = (x: number, d: number, yaw: number, i: number) => { const p = stand(), b = sim.beach; p.x = x; p.z = -d; p.y = b.height(x, d); p.yaw = yaw; p.gait = i * 1.7 + 0.7; p.pitch = Math.atan2(b.height(x, d + 0.4) - b.height(x, d - 0.4), 0.8); p.lookY = 0.16; p.lookX = i ? 0 : -0.55; p.t = i; flock.add(p); return p; };
  const D = SHORE - 20, X = 5, shot = () => { const m = put(X, D, 1.05, 0); put(X - 2.6, D + 4.2, 0.1, 1); put(X + 1.3, D + 5, -0.1, 2); put(X - 0.4, D + 8, 0, 3); flock.flush(); cam.position.set(X + 1.25, m.y + 1.05, m.z + 2.65); cam.fov = 50; cam.updateProjectionMatrix(); cam.lookAt(X + 0.12, m.y + 0.7, m.z); world.ground?.contact(0, X, D, 0.62, 1); world.update(sim.time, cam.position, SHORE + 7, { x: X, d: D, y: 0 }, { x: 0, d: 1 }); world.prepare(renderer, cam, true); renderer.shadowMap.needsUpdate = true; paintFrame(); };
  view.draw = () => {}; shot(); shot();
  // Марка, как в меню. Размер окна должен совпадать с окошком марки: обложка 992×1060, широкая (&wide=1) 1712×650.
  const wide = location.search.includes('wide'), CW = wide ? 1920 : 1200, CH = wide ? 1080 : 1500, k = INKS[0]!, PAD = 104, artH = CH - (wide ? 430 : 440);
  if (location.search.includes('save')) document.fonts.load('100px Dela').then(() => { // готовая картинка уходит в tools/cover.mjs
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = CW; c.height = CH; shot();
    g.fillStyle = k.dark; g.fillRect(0, 0, CW, CH); const M = 44, w = CW - M * 2, H = CH - M * 2; g.shadowColor = '#0007'; g.shadowBlur = 26; g.shadowOffsetY = 8; g.fillStyle = k.paper; g.fillRect(M, M, w, H); g.shadowColor = 'transparent';
    g.fillStyle = k.dark; const nx = Math.round(w / 46), ny = Math.round(H / 46), hole = (x: number, y: number) => { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); };
    for (let i = 0; i <= nx; i++) { hole(M + (w * i) / nx, M); hole(M + (w * i) / nx, M + H); } for (let i = 1; i < ny; i++) { hole(M, M + (H * i) / ny); hole(M + w, M + (H * i) / ny); }
    const aw = CW - PAD * 2; g.drawImage(canvas, PAD, PAD, aw, artH);
    g.textBaseline = 'alphabetic'; g.letterSpacing = '-4px'; let fs = 260; do g.font = `${--fs}px Dela`; while (g.measureText('Toshbaqacha').width > (wide ? 1180 : aw)); g.fillText('Toshbaqacha', PAD - 4, PAD + artH + (CH - M - PAD - artH) / 2 + fs * 0.27);
    // Штемпель в углу, наполовину на картинке, наполовину на поле
    g.save(); g.translate(wide ? CW - 330 : CW - 300, PAD + (wide ? artH + 20 : 170)); g.rotate(-0.16); g.strokeStyle = g.fillStyle = '#c5402a'; g.globalAlpha = 0.92; g.letterSpacing = '0px';
    const R = 128; for (const [r, l] of [[R, 8], [R * 0.6, 5]] as const) { g.lineWidth = l; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } g.font = '800 31px Alegreya'; g.textAlign = 'center';
    const T = 'TEZCODE GAMES • 2026 • '; for (let i = 0; i < T.length; i++) { g.save(); g.rotate((i / T.length) * Math.PI * 2 - 1.2); g.fillText(T[i]!, 0, -R * 0.72); g.restore(); }
    g.scale(1.25, 1.25); g.translate(0, 4); g.fill(new Path2D('M11-14C19-25 33-27 41-15C44-10 44-4 42 0C36-8 27-11 15-6ZM-11-14C-19-25-33-27-41-15C-44-10-44-4-42 0C-36-8-27-11-15-6ZM9 17C16 17 23 24 23 32C16 32 9 28 5 22ZM-9 17C-16 17-23 24-23 32C-16 32-9 28-5 22ZM0-37C5-37 6.6-32 5.8-27L4-19H-4L-5.8-27C-6.6-32-5-37 0-37ZM0-22C11-22 18-12 18 0C18 13 9 23 0 26C-9 23-18 13-18 0C-18-12-11-22 0-22Z')); g.restore();
    c.toBlob((b) => fetch('http://127.0.0.1:8154/' + (wide ? 'banner' : 'cover'), { method: 'POST', mode: 'no-cors', body: b }), 'image/png');
  });
}, 400);
