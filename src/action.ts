// Всё, что летает, рвётся и вылупляется: яйцо, снаряды налёта, клубы пыли, песок на объективе.
import * as THREE from 'three';
import { rng, type Shot } from './sim.ts';
import { pbr } from './pbr.ts';
import { join, paint } from './models.ts';

// ---------- Яйцо ----------
export const EGG = 0.62;
/** Скорлупа из неровных кусков. Верхние разлетаются, нижние остаются чашей. */
function shellGeometry() {
  const g = new THREE.IcosahedronGeometry(EGG, 11), p = g.attributes.position!, r = rng(5), N = 34, seeds: THREE.Vector3[] = []; g.deleteAttribute('uv');
  for (let i = 0; i < N; i++) { const y = 1 - ((i + 0.5) / N) * 2, a = i * 2.39996 + (r() - 0.5) * 0.7, q = Math.sqrt(1 - y * y); seeds.push(new THREE.Vector3(Math.cos(a) * q, y + (r() - 0.5) * 0.12, Math.sin(a) * q).normalize()); }
  // Треугольник на границе входит в оба куска, а точную линию разлома режет шейдер по знаку edge.
  const pos: number[] = [], ctr: number[] = [], edge: number[] = [], rnd: number[] = [], v = [0, 1, 2].map(() => new THREE.Vector3()), dist = (w: THREE.Vector3) => { const n = w.clone().normalize(); return seeds.map((s, i) => s.distanceTo(n) + 0.03 * Math.sin(n.x * 17 + i) * Math.cos(n.z * 15 + n.y * 12) + 0.012 * Math.sin(n.y * 41 + n.x * 37 + i * 2)); };
  for (let i = 0; i < p.count; i += 3) { const ds = v.map((q, k) => dist(q.fromBufferAttribute(p, i + k))); for (const id of new Set(ds.map((d) => d.indexOf(Math.min(...d))))) { const s = seeds[id]!; v.forEach((q, k) => { const d = ds[k]!; pos.push(q.x, q.y, q.z); edge.push(Math.min(...d.filter((_, j) => j !== id)) - d[id]!); ctr.push(s.x * EGG, s.y * EGG, s.z * EGG); rnd.push((Math.sin(id * 91.7) * 4375.5) % 1); }); } }
  const F = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n), o = new THREE.BufferGeometry(); o.setAttribute('position', F(pos.map((q, i) => (i % 3 === 1 ? q * 1.06 : q)), 3)); o.setAttribute('normal', F(pos.map((q) => q / EGG), 3)); o.setAttribute('ctr', F(ctr, 3)); o.setAttribute('edge', F(edge, 1)); o.setAttribute('rnd', F(rnd, 1)); return o;
}
let shell: THREE.BufferGeometry | null = null;
export class Egg {
  mesh: THREE.Mesh; crack = { value: 0 }; open = { value: 0 }; floor = { value: -0.4 };
  constructor() {
    const m = new THREE.MeshStandardMaterial({ color: 0xe6ddcb, roughness: 0.62, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { crack: this.crack, open: this.open, fl: this.floor });
      s.vertexShader = `uniform float crack, open, fl; attribute vec3 ctr; attribute float edge, rnd; varying float vE, vR; varying vec3 vO;
        mat3 spin(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1. - c; return mat3(c + a.x*a.x*k, a.y*a.x*k + a.z*s, a.z*a.x*k - a.y*s, a.x*a.y*k - a.z*s, c + a.y*a.y*k, a.z*a.y*k + a.x*s, a.x*a.z*k + a.y*s, a.y*a.z*k - a.x*s, c + a.z*a.z*k); }\n` + s.vertexShader
        .replace('#include <beginnormal_vertex>', `vE = edge; vR = abs(rnd); vO = position; mat3 pr = mat3(1.); vec3 go = normalize(ctr) * .012 * smoothstep(vR * .7, 1., crack); if (open > 0. && ctr.y > -.02 + rnd * .1) { vec3 v = normalize(ctr + vec3(0., .1, 0.)) * (1.7 + 2.2 * vR) + vec3(0., 1.6 + 1.5 * vR, 0.); float land = (v.y + sqrt(v.y*v.y + 2. * 9. * max(.01, ctr.y - fl))) / 9., tt = min(open, land); pr = spin(normalize(vec3(rnd, .3, vR - .5)), tt * (5. + 9. * vR)); go = v * tt - vec3(0., 4.5 * tt * tt, 0.); }
          vec3 objectNormal = pr * normal;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = pr * (position - ctr) + ctr + go;');
      s.fragmentShader = 'uniform float crack, open; varying float vE, vR; varying vec3 vO;\nfloat hs(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.5); }\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (vE < 0.) discard; float line = (1. - smoothstep(.0, .022, vE)) * smoothstep(vR * .85, vR * .85 + .12, crack); float sp = hs(vO * 34.) * .5 + hs(vO * 90.) * .5; diffuseColor.rgb *= .9 + .14 * sp; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .47, .29), smoothstep(.1, -.45, vO.y) * (.35 + .45 * sp)); if (!gl_FrontFacing) diffuseColor.rgb *= vec3(.86, .76, .66); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .055, .035), line * (open > 0. ? .25 : .95));`);
    }; this.mesh = new THREE.Mesh((shell ??= shellGeometry()), m); this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
}

// ---------- Снаряды ----------
/** Створка ракушки: веер с рёбрами, выпуклый. */
const shellBody = () => { const n = 20, k = 6, pos: number[] = [], idx: number[] = []; for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 2.5, r = 0.4 * (j / k) * (1 - 0.1 * Math.abs(a) ** 3), rib = Math.cos((i / n) * Math.PI * 20) * 0.012 * (j / k); pos.push(Math.sin(a) * r, 0.13 * Math.sin((j / k) * 2.7) * (1 - 0.35 * a * a) + rib, Math.cos(a) * r - 0.2); } for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i; idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return paint(g, (x, _, z) => (Math.sin(Math.hypot(x, z + 0.2) * 46) > 0.35 ? 0xc98f72 : 0xf0dfcd), 0.08, 'keratin'); };
const plate = () => { const pr = [[0, 0.05], [0.5, 0.06], [0.66, 0.03], [0.74, -0.06], [0.7, -0.09], [0.64, -0.02], [0, 0]].map(([x, y]) => new THREE.Vector2(x!, y!)); return join(paint(new THREE.LatheGeometry(pr, 28), (x, _, z) => { const r = Math.hypot(x, z); return r > 0.44 && r < 0.52 ? 0xeae4d8 : 0xb5452f; }, 0.05)); };
const M = new THREE.Matrix4(), P = new THREE.Vector3(), R = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3();
export class ShotView {
  root = new THREE.Group(); private a: THREE.InstancedMesh; private b: THREE.InstancedMesh; private c: THREE.InstancedMesh;
  constructor() {
    const cap = 48, m = pbr({ side: THREE.DoubleSide }); this.a = new THREE.InstancedMesh(shellBody(), m, cap); this.b = new THREE.InstancedMesh(plate(), m, 12);
    // Трасса: две скрещённые полоски вдоль полёта, хвост тает.
    const q = join(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(Math.PI / 2)), p = q.attributes.position!, c = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) c.set([1, 1, 1, 1 - p.getY(i)], i * 4); q.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.c = new THREE.InstancedMesh(q, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), cap); this.c.renderOrder = 4; this.a.castShadow = this.b.castShadow = true;
    for (const i of [this.a, this.b, this.c]) { i.frustumCulled = false; i.count = 0; this.root.add(i); }
  }
  draw(shots: Shot[]) {
    let a = 0, b = 0, c = 0; for (const s of shots) {
      const x = s.x, y = s.y, z = -s.d; if (s.dead > 0 && s.kind === 'shell' && s.y < -0.5) continue; const k = s.dead > 0.35 ? Math.max(0, 1 - (s.dead - 0.35) * 4) : 1;
      if (s.kind === 'shell' && a < 48) this.a.setMatrixAt(a++, M.compose(P.set(x, y + 0.03, z), R.setFromEuler(E.set(s.dead ? 0.3 : s.spin, s.spin * 0.3, 0)), S.setScalar(k))); else if (s.kind === 'disc' && b < 12) this.b.setMatrixAt(b++, M.compose(P.set(x, y, z), R.setFromEuler(E.set(0.12, s.spin * 1.6, s.vx > 0 ? -0.18 : 0.18)), S.setScalar(k)));
      if (!s.dead && c < 48) { const w = y < 0 ? 0.06 : s.kind === 'shell' ? 0.13 : 0.08, v = Math.hypot(s.vx, s.vd, s.vy), L = Math.min(s.kind === 'shell' ? (y < 0 ? 1.5 : 4.6) : 2.2, s.t * v); this.c.setMatrixAt(c++, M.compose(P.set(x, y, z), R.setFromUnitVectors(UP, V.set(-s.vx, -s.vy, s.vd).normalize()), S.set(w, L, w))); }
    }
    for (const [m, n] of [[this.a, a], [this.b, b], [this.c, c]] as const) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
  }
}

// ---------- Клубы пыли ----------
export class Smoke {
  light = 1; points: THREE.Points; private n = 70; private i = 0; private p = new Float32Array(210).fill(-999); private c = new Float32Array(210); private a = new Float32Array(280); private v = new Float32Array(210); private life = new Float32Array(70); private len = new Float32Array(70).fill(1); private size = new Float32Array(70); private peak = new Float32Array(70);
  constructor(fog: { color: THREE.Color; density: number }) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 3)); g.setAttribute('sa', new THREE.BufferAttribute(this.a, 4));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 700 }, fc: { value: fog.color }, fk: { value: fog.density } },
      vertexShader: 'uniform float h; attribute vec3 color; attribute vec4 sa; varying vec3 vC; varying vec4 vA; varying float vD; void main(){ vC = color; vA = sa; vec4 q = viewMatrix * vec4(position, 1.); vD = -q.z; gl_Position = projectionMatrix * q; gl_PointSize = min(h * sa.x * projectionMatrix[1][1] / max(.4, -q.z), 420.); vA.y *= smoothstep(.5, 2.2, -q.z); }',
      fragmentShader: `uniform vec3 fc; uniform float fk; varying vec3 vC; varying vec4 vA; varying float vD; float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i + vec2(1,0)), f.x), mix(hs(i + vec2(0,1)), hs(i + 1.), f.x), f.y); }
        void main(){ vec2 q = gl_PointCoord * 2. - 1.; float c = cos(vA.z), s = sin(vA.z); q = mat2(c, s, -s, c) * q; float r = length(q), n = ns(q * 2.1 + vA.w) * .6 + ns(q * 4.7 + vA.w * 1.7) * .4; float a = smoothstep(1., .15, r + (n - .5) * .9) * vA.y; if (a < .01) discard; vec3 k = vC * (.8 + .35 * n - .16 * gl_PointCoord.y); gl_FragColor = vec4(mix(k, fc, 1. - exp(-pow(fk * vD, 2.))), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  puff(x: number, y: number, d: number, n: number, color: number, size: number, up: number, spread: number, alpha = 0.5, len = 2.2) { const c = new THREE.Color(color); for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.n, a = Math.random() * 6.283, q = Math.random(); this.p.set([x + Math.cos(a) * spread * q * 0.4, y + 0.2 + Math.random() * size * 0.3, -d + Math.sin(a) * spread * q * 0.4], i * 3); this.v.set([Math.cos(a) * spread * q, up * (0.3 + Math.random() * 0.7), Math.sin(a) * spread * q], i * 3); const b = (0.85 + Math.random() * 0.25) * this.light; this.c.set([c.r * b, c.g * b, c.b * b], i * 3); this.len[i] = this.life[i] = len * (0.6 + Math.random() * 0.7); this.size[i] = size * (0.6 + Math.random() * 0.7); this.peak[i] = alpha; this.a.set([0, 0, a, Math.random() * 40], i * 4); } }
  update(dt: number, height: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.h!.value = height * 0.5; let live = false; for (let i = 0; i < this.n; i++) { if (this.life[i]! <= 0) continue; live = true; this.life[i]! -= dt; const q = 1 - Math.max(0, this.life[i]!) / this.len[i]!, k = Math.exp(-dt * 2.4); for (let j = 0; j < 3; j++) { this.p[i * 3 + j]! += this.v[i * 3 + j]! * dt; this.v[i * 3 + j]! *= k; } this.p[i * 3]! += dt * 0.35; this.a[i * 4] = this.size[i]! * (0.45 + 1.5 * Math.sqrt(q)); this.a[i * 4 + 1] = this.peak[i]! * Math.min(1, q * 14) * (1 - q) ** 1.4; this.a[i * 4 + 2]! += dt * 0.25; }
    this.points.visible = live; if (live) for (const a of Object.values(this.points.geometry.attributes)) (a as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Песчинки на объективе: рисуются один раз, видны после близкого взрыва. */
export function drawGrit(c: HTMLCanvasElement) { const g = c.getContext('2d')!, r = rng(4), w = c.width = 960, h = c.height = 540; for (let i = 0; i < 520; i++) { const a = r() * 6.283, q = 0.5 + r() * 0.62, x = w / 2 + Math.cos(a) * w * 0.52 * q, y = h / 2 + Math.sin(a) * h * 0.56 * q, s = 0.8 + r() ** 5 * 13; g.globalAlpha = s > 5 ? 0.3 : 0.75; g.filter = 'none'; const k = 0.6 + r() * 0.5; g.fillStyle = `rgb(${150 * k},${118 * k},${80 * k})`; g.beginPath(); g.ellipse(x, y, s, s * (0.5 + r() * 0.5), r() * 3, 0, 7); g.fill(); } }

/** Много одинаковых животных одним рисованием на деталь: образец принимает позу, матрицы копируются в экземпляры. */
export class Herd<T extends { root: THREE.Object3D }> {
  root = new THREE.Group(); one: T; private parts: { inst: THREE.InstancedMesh; from: THREE.Mesh[] }[] = []; private n = 0;
  constructor(one: T, cap: number) { this.one = one; const by = new Map<THREE.BufferGeometry, THREE.Mesh[]>(); one.root.traverse((o) => { if (o instanceof THREE.Mesh) by.set(o.geometry, [...(by.get(o.geometry) ?? []), o]); }); for (const [g, from] of by) { const inst = new THREE.InstancedMesh(g, from[0]!.material as THREE.Material, cap * from.length); inst.castShadow = true; inst.frustumCulled = false; inst.count = 0; this.root.add(inst); this.parts.push({ inst, from }); } }
  begin() { this.n = 0; }
  add() { this.one.root.updateMatrixWorld(true); for (const p of this.parts) p.from.forEach((m, k) => p.inst.setMatrixAt(this.n * p.from.length + k, m.matrixWorld)); this.n++; }
  end() { for (const p of this.parts) { p.inst.count = this.n * p.from.length; p.inst.visible = this.n > 0; if (this.n) p.inst.instanceMatrix.needsUpdate = true; } }
}
