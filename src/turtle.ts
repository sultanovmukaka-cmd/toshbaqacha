// Черепашонок: анатомия, кожа, панцирь и походка. Нос смотрит в -z. Герой и братья используют одну модель.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bake } from './bake.ts';
import { Q } from './pbr.ts';

type G = THREE.BufferGeometry;
// Атлас 2×2: панцирь сверху, живот, голова, ласты и кожа.
const SKIN = `
  vec2 S[14]; float seam(vec2 p, vec2 a, vec2 b){ return dot(p - .5 * (a + b), normalize(a - b)); }
  struct M { vec3 c; float h; float r; };
  M shell(vec2 p){ // p: -1..1, y вперёд
    S[0]=vec2(0.,.74); S[1]=vec2(0.,.4); S[2]=vec2(0.,.03); S[3]=vec2(0.,-.34); S[4]=vec2(0.,-.68); S[5]=vec2(.47,.56); S[6]=vec2(.58,.18); S[7]=vec2(.56,-.22); S[8]=vec2(.4,-.58);
    float l = length(p), an = atan(p.x, p.y); vec2 q = vec2(abs(p.x), p.y); q += (vec2(fbm(p * .5 + .5, 7., 3), fbm(p.yx * .5 + .5, 7., 3)) - .5) * .035; int k = 0; float m = 9.; for (int i = 0; i < 9; i++) { float d = distance(q, S[i]); if (d < m) { m = d; k = i; } }
    float e = 9.; for (int i = 0; i < 9; i++) if (i != k) e = min(e, seam(q, S[k], S[i])); vec2 c = q - S[k]; if (k > 4) c += vec2(.05, .03);
    float rim = .845 + .012 * sin(an * 3.), mg = 0.; if (l > rim) { float w = 6.28318 / 25., a = an + w * .5 * step(0., 1.); float f = abs(fract(a / w) - .5); e = min(l - rim, (.5 - f) * w); c = vec2((fract(a / w) - .5) * w, l - .93); mg = 1.; } else e = min(e, rim - l);
    float n = fbm(p * .5 + .5, 24., 4), dc = length(c * vec2(1.1, 1.)), ring = .5 + .5 * sin(dc * 105. + n * 5.), ray = fbm(vec2(atan(c.x, c.y) / 6.28318 + .5, dc * .25), 26., 3), s = smoothstep(.0, .022, e);
    M o; o.c = mix(vec3(.062, .05, .037), vec3(.165, .118, .066), smoothstep(.36, .7, ray * .7 + n * .35) * smoothstep(.3, .04, dc)); o.c = mix(o.c, vec3(.03, .025, .02), smoothstep(.12, .3, dc) * .45); o.c *= .86 + .28 * n; o.c = mix(o.c, vec3(.2, .165, .115), mg * smoothstep(.93, .985, l + (n - .5) * .03) * .85); o.c = mix(vec3(.022, .019, .016), o.c, s);
    o.h = s * .5 + smoothstep(.0, .13, e) * .32 + ring * .045 * smoothstep(.02, .06, e) + n * .1; o.r = mix(.82, .43 + n * .22, s); return o; }
  M belly(vec2 p){ float n = fbm(p * .5 + .5, 20., 4), e = abs(p.x + (n - .5) * .03); for (int i = 0; i < 5; i++) e = min(e, abs(p.y - .66 + float(i) * .31 + abs(p.x) * .08)); e = min(e, abs(abs(p.x) - .56)); float s = smoothstep(.0, .022, e); M o; o.c = mix(vec3(.2, .16, .1), vec3(.52, .43, .29) * (.8 + n * .35), s); o.h = s * .5 + n * .15; o.r = .6; return o; }
  M scaly(vec2 u, float n, float j, vec3 a, vec3 b, vec3 line){ vec3 v = vor(u, n, j); float s = smoothstep(.02, .12, v.x), g = fbm(u, 32., 3); M o; o.c = mix(line, mix(a, b, v.y * .7 + g * .3) * (.8 + .4 * g), s); o.h = s * .55 + smoothstep(.0, .4, v.x) * .35 + g * .08; o.r = mix(.8, .48 + g * .16, s); return o; }
  M head(vec2 u){ // u: вокруг оси (0.5 сверху), v: 0 нос, 1 затылок
    float a = abs(u.x - .5) * 2., v = u.y; vec2 w = vec2(a * .5, v * .5); float top = smoothstep(.62, .3, a); M big = scaly(w + .03, 9., .75, vec3(.05, .046, .036), vec3(.105, .088, .058), vec3(.2, .17, .115)), sm = scaly(w, 21., .85, vec3(.075, .068, .05), vec3(.14, .118, .08), vec3(.24, .205, .14)); M o = big; o.c = mix(sm.c, big.c, top); o.h = mix(sm.h, big.h, top); o.r = mix(sm.r, big.r, top);
    float n = fbm(u, 16., 4), jaw = smoothstep(.6, .74, a + (n - .5) * .08); o.c = mix(o.c, vec3(.44, .36, .24) * (.8 + .4 * n), jaw * .85); float beak = smoothstep(.27, .17, v); o.c = mix(o.c, mix(vec3(.085, .07, .045), vec3(.3, .24, .15), smoothstep(.5, .66, a)) * (.75 + .5 * n), beak * .9); o.h = mix(o.h, .75 + n * .08, beak); o.r = mix(o.r, .4, beak);
    float mouth = abs(a - .585 - .05 * smoothstep(.2, .5, v) + .05 * smoothstep(.12, .0, v)); float mk = smoothstep(.5, .42, v) * smoothstep(.013, .004, mouth); o.c *= 1. - .85 * mk; o.h -= .7 * mk; float no = smoothstep(.022, .012, distance(vec2(a * .5, v), vec2(.045, .105))); o.c *= 1. - .9 * no; o.h -= .6 * no; return o; }
  M flip(vec2 u){ // u: 0 плечо, 1 кончик; v: 0 передний край, 1 задний
    float lead = smoothstep(.5, .16, u.y); vec2 w = vec2(u.x * 1.0, u.y * .42); M a = scaly(w + .01, 12., .7, vec3(.045, .042, .034), vec3(.1, .084, .056), vec3(.19, .165, .115)), b = scaly(w, 26., .85, vec3(.055, .05, .038), vec3(.11, .094, .064), vec3(.2, .172, .12)); M o = b; o.c = mix(b.c, a.c, lead); o.h = mix(b.h, a.h, lead); o.r = mix(b.r, a.r, lead);
    float n = fbm(u, 14., 4), ed = min(min(1. - u.y, u.y * 1.6), (1. - u.x) * 1.5) + (n - .5) * .07; float k = smoothstep(.115, .05, ed); o.c = mix(o.c, vec3(.47, .4, .28) * (.8 + .35 * n), k * .85); return o; }
  M skin(vec2 u){ M o = scaly(u, 14., .9, vec3(.075, .067, .05), vec3(.15, .125, .085), vec3(.23, .195, .135)); float f = .5 + .5 * sin(u.y * 60. + 3. * fbm(u, 6., 3)); o.h += f * .35; return o; }
  M at(vec2 u){ if (u.y < .5) { if (u.x < .5) return shell(u * 4. - 1.); return belly((u - vec2(.5, 0.)) * 4. - 1.); } if (u.x < .5) return head((u - vec2(0., .5)) * 2.); if (u.y < .75) return flip((u - vec2(.5, .5)) * vec2(2., 4.)); return skin((u - vec2(.5, .75)) * vec2(2., 4.)); }`;
let atlas: { a: THREE.Texture; b: THREE.Texture; size: number } | null = null;
function maps(r: THREE.WebGLRenderer) {
  const size = Q.level === 'high' ? 2048 : 1024; if (atlas?.size === size) return atlas; atlas?.a.dispose(); atlas?.b.dispose();
  return (atlas = { size, a: bake(r, size, `${SKIN} vec4 tile(vec2 u){ M m = at(u); return vec4(sqrt(clamp(m.c, 0., 1.)), 1.); }`, 8), b: bake(r, size, `${SKIN} vec4 tile(vec2 u){ float e = 1.5 / ${size}.; M m = at(u); vec2 n = vec2(at(u - vec2(e, 0.)).h - at(u + vec2(e, 0.)).h, at(u - vec2(0., e)).h - at(u + vec2(0., e)).h) * ${size === 2048 ? 1.5 : 1.05}; n /= sqrt(1. + dot(n, n)); return vec4(n * .5 + .5, clamp(m.r, 0., 1.), clamp(m.h, 0., 1.)); }`, 8) });
}
/** wet: мокрый после моря, sand: песок в складках. */
export const turtleLook = { wet: { value: 0 }, sand: { value: 1 } };
function material(r: THREE.WebGLRenderer) {
  const t = maps(r), m = new THREE.MeshStandardMaterial({ map: t.a, normalMap: t.b, vertexColors: true, envMapIntensity: 0.7 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = turtleLook.wet; s.uniforms.uSand = turtleLook.sand;
    s.vertexShader = 'attribute float flex, gloss; varying float vGl; varying vec3 vLoc;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = gloss; vLoc = position; { float b = position.x * position.x; transformed.y += flex * b * 1.7; transformed.x *= 1. - abs(flex) * abs(position.x) * .35; }');
    s.fragmentShader = 'uniform float uWet, uSand; varying float vGl; varying vec3 vLoc;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `vec4 cA = texture2D(map, vMapUv), cB = texture2D(normalMap, vNormalMapUv); vec3 skin = cA.rgb * cA.rgb * mix(.55, 1.06, cB.a); float gr = fract(sin(dot(floor(vMapUv * 900.), vec2(12.9898, 78.233))) * 43758.5453), grit = uSand * (1. - vGl) * smoothstep(.62, .2, cB.a + gr * .25) * .55; skin = mix(skin, vec3(.42, .31, .18) * (.75 + gr * .5), grit); diffuseColor.rgb *= mix(skin * mix(1., .72, uWet), vec3(.011, .009, .008), vGl);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(max(cB.b, grit), cB.b * .72, uWet), .07, vGl);')
      .replace('#include <normal_fragment_maps>', 'vec3 mn = vec3((cB.xy * 2. - 1.) * (1. - vGl), 0.); mn.z = sqrt(max(.05, 1. - dot(mn.xy, mn.xy))); normal = normalize(tbn * mn);');
  }; m.customProgramCacheKey = () => 'turtle'; return m;
}

// ---------- Геометрия ----------
/** Сетка (i, j) с координатами текстуры в четверти атласа. ao: затенение в вершинах. */
function grid(n: number, m: number, f: (u: number, v: number) => [number, number, number, number, number, number?], q: [number, number, number, number]): G {
  const pos: number[] = [], uv: number[] = [], co: number[] = [], idx: number[] = [], W = n + 1; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const [x, y, z, a, b, ao = 1] = f(i / n, j / m); pos.push(x, y, z); uv.push(q[0] + a * q[2], q[1] + b * q[3]); co.push(ao, ao, ao); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setAttribute('gloss', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1)); g.setIndex(idx); g.computeVertexNormals();
  { // грани всегда наружу
    const c = new THREE.Vector3(), N = pos.length / 3; for (let i = 0; i < N; i++) c.add(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).divideScalar(N)); const o = g.attributes.normal!; let s = 0; for (let i = 0; i < N; i++) s += (pos[i * 3]! - c.x) * o.getX(i) + (pos[i * 3 + 1]! - c.y) * o.getY(i) + (pos[i * 3 + 2]! - c.z) * o.getZ(i); if (s < 0) { for (let k = 0; k < idx.length; k += 3) { const a = idx[k]!; idx[k] = idx[k + 1]!; idx[k + 1] = a; } g.setIndex(idx); g.computeVertexNormals(); } }
  const p = g.attributes.normal!; if (Math.hypot(pos[0]! - pos[n * 3]!, pos[1]! - pos[n * 3 + 1]!, pos[2]! - pos[n * 3 + 2]!) < 1e-5 || Math.hypot(pos[(W * (m >> 1)) * 3]! - pos[(W * (m >> 1) + n) * 3]!, pos[(W * (m >> 1)) * 3 + 1]! - pos[(W * (m >> 1) + n) * 3 + 1]!) < 1e-5) for (let j = 0; j <= m; j++) { const a = j * W, b = a + n, v = new THREE.Vector3(p.getX(a) + p.getX(b), p.getY(a) + p.getY(b), p.getZ(a) + p.getZ(b)).normalize(); p.setXYZ(a, v.x, v.y, v.z); p.setXYZ(b, v.x, v.y, v.z); } // шов кольца
  return g;
}
const SHELL: [number, number, number, number] = [0, 0, 0.5, 0.5], BELLY: [number, number, number, number] = [0.5, 0, 0.5, 0.5], HEAD: [number, number, number, number] = [0, 0.5, 0.5, 0.5], FLIP: [number, number, number, number] = [0.5, 0.5, 0.5, 0.25], SKINQ: [number, number, number, number] = [0.5, 0.75, 0.5, 0.25];
const gauss = (v: number) => Math.exp(-v * v);
function outline(a: number): [number, number] { const s = Math.sin(a), c = -Math.cos(a), back = Math.max(0, c), front = Math.max(0, -c); const saw = 1 + back * 0.022 * Math.abs(Math.sin(a * 12.5)) - 0.045 * front ** 14; return [s * 0.315 * (1 - 0.2 * back * back + 0.05 * front) * saw, c * 0.4 * (1 + 0.1 * back ** 3) * saw]; }
/** 2: герой, 1: братья рядом, 0: вдали. */
type Detail = 0 | 1 | 2;
function bodyGeometry(f: Detail): G {
  const n = [18, 33, 60][f]!, m = [5, 9, 15][f]!;
  const top = grid(n, m, (u, v) => { const a = u * Math.PI * 2, r = Math.sin(v * Math.PI * 0.5) ** 0.92, [ox, oz] = outline(a), x = ox * r, z = oz * r, px = Math.sin(a) * r, pz = Math.cos(a) * r; const dome = 0.185 * Math.pow(Math.max(0, 1 - r ** 2.5), 0.72), seg = 0.65 + 0.35 * Math.cos((pz - 0.03) * 17), keel = (gauss(px * 9) * 0.02 * seg + gauss((Math.abs(px) - 0.5) * 9) * 0.01) * (1 - r ** 4), lip = 0.014 * gauss((r - 0.95) * 11); return [x, 0.075 + dome + keel + lip, z, px * 0.496 + 0.5, pz * 0.496 + 0.5, 1]; }, SHELL);
  const low = grid(n, [3, 4, 6][f]!, (u, v) => { const a = u * Math.PI * 2, r = 1 - v, [ox, oz] = outline(a); return [ox * r, 0.075 - 0.1 * Math.min(1, (1 - r) * 3.2) ** 0.7, oz * r, Math.sin(a) * r * 0.49 + 0.5, Math.cos(a) * r * 0.49 + 0.5, 0.5 + 0.35 * v]; }, BELLY);
  const neck = grid([8, 10, 18][f]!, [2, 4, 7][f]!, (u, v) => { const a = u * Math.PI * 2, r = 0.092 - 0.012 * v + (f ? 0.004 * Math.sin(v * 22) : 0); return [Math.sin(a) * r, 0.085 + 0.018 * v + Math.cos(a) * r * 0.86, -0.27 - v * 0.2, u, v, 0.5 + 0.5 * v]; }, SKINQ);
  const tail = grid([5, 6, 10][f]!, 3, (u, v) => { const a = u * Math.PI * 2, r = 0.034 * (1 - v) + 0.001; return [Math.sin(a) * r, 0.045 - v * 0.02 + Math.cos(a) * r, 0.4 + v * 0.12, u * 0.3, v * 0.3]; }, SKINQ);
  // Плечи и бёдра: мягкий переход от ласта к телу.
  const joints = [[0.2, -0.24, 0.085], [-0.2, -0.24, 0.085], [0.17, 0.28, 0.065], [-0.17, 0.28, 0.065]].map(([x, z, r]) => grid([6, 7, 12][f]!, [4, 5, 8][f]!, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [x! + Math.sin(a) * Math.sin(b) * r!, 0.055 + Math.cos(b) * r! * 0.62, z! + Math.cos(a) * Math.sin(b) * r!, u * 0.5, v * 0.5, 0.62]; }, SKINQ));
  return mergeGeometries([top, low, neck, tail, ...joints])!;
}
function headGeometry(f: Detail): G {
  const eyeAt = new THREE.Vector3(0.79, 0.3, -0.54).normalize(), d = new THREE.Vector3(), sculpt = (x: number, y: number, z: number): [number, number, number] => {
    const t = Math.max(0, -z), side = Math.abs(x), e = Math.hypot(side - eyeAt.x, y - eyeAt.y, z - eyeAt.z), brow = Math.hypot(side - 0.66, y - 0.6, z + 0.45); let k = 1 - 0.13 * gauss(e * 3.4) + 0.075 * gauss(brow * 4) + 0.05 * gauss(Math.hypot(side - 0.85, y + 0.28, z - 0.1) * 2.6);
    return [x * 0.118 * k * (1 - 0.5 * t ** 2.4), (y > 0 ? y * 0.094 * k - t ** 4 * 0.026 : y * 0.086 * (1 - 0.3 * t ** 3)) + (t > 0.93 ? (t - 0.93) * -0.12 : 0), z * (z < 0 ? 0.158 : 0.13)];
  };
  const skull = grid([14, 22, 40][f]!, [8, 16, 28][f]!, (u, v) => { const a = (u - 0.5) * Math.PI * 2, b = v * Math.PI; d.set(Math.sin(a) * Math.sin(b), Math.cos(a) * Math.sin(b), -Math.cos(b)); const [x, y, z] = sculpt(d.x, d.y, d.z); return [x, y, z, u, v, 1 - 0.35 * gauss((v - 1) * 3)]; }, HEAD);
  const parts: G[] = [skull]; for (const s of [1, -1]) {
    const c = new THREE.Vector3(...sculpt(eyeAt.x, eyeAt.y, eyeAt.z)); c.x *= s; const R = 0.031, look = new THREE.Vector3(s * 0.86, 0.2, -0.47).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), look); c.addScaledVector(look, -0.012);
    const eye = grid([7, 9, 16][f]!, [5, 6, 10][f]!, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [Math.sin(a) * Math.sin(b) * R, Math.cos(a) * Math.sin(b) * R, Math.cos(b) * R, 0.5, 0.5]; }, SKINQ); (eye.attributes.gloss!.array as Float32Array).fill(1); eye.applyQuaternion(q).translate(c.x, c.y, c.z); parts.push(eye);
    if (f) for (const k of [1, -1]) { // веки: верхнее нависает, нижнее поддерживает
      const lid = grid(16, 5, (u, v) => { const a = (u - 0.5) * Math.PI * 1.02, r = R * (1.13 - 0.05 * v); const th = k > 0 ? 0.5 + v * 0.95 : 0.78 + v * 0.7; return [Math.sin(a) * Math.sin(th) * r, k * Math.cos(a) * Math.sin(th) * r, Math.cos(th) * r, 0.25 + u * 0.3, v * 0.2, 0.8]; }, SKINQ); lid.applyQuaternion(q).translate(c.x, c.y, c.z); parts.push(lid);
    }
  } return mergeGeometries(parts)!;
}
/** Ласт вправо (+x): толстый передний край, тонкий задний, загиб назад. */
function finGeometry(f: Detail, len: number, wide: number, sweep: number, round: number): G {
  return grid([8, 11, 20][f]!, [7, 13, 22][f]!, (u, v) => { // u вокруг сечения, v вдоль
    const a = u * Math.PI * 2, c = 0.5 - 0.5 * Math.cos(a), up = Math.sin(a), s = v; const w = wide * (0.62 + 0.5 * Math.sin(Math.min(1, s * 1.35) * Math.PI) * (1 - s * 0.5)) * Math.pow(Math.max(0, 1 - s ** round), 0.55); const th = wide * 0.17 * (1.25 - s * 0.95) * Math.pow(Math.max(0, 1 - s ** 6), 0.5) * (0.35 + 0.65 * Math.pow(1 - c, 0.6)) * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, c * 0.94 + 0.03)))); const mid = -0.05 * wide - sweep * 0.2 * Math.sin(s * Math.PI) + sweep * s * s;
    return [s * len, up * th - s * s * len * 0.05, mid + (c - 0.42) * w, s * 0.985 + 0.007, c * 0.97 + 0.015, 0.72 + 0.28 * Math.min(1, s * 4)]; }, FLIP);
}
function mirrored(g: G): G { const q = g.clone(); const p = q.attributes.position!, n = q.attributes.normal!, i = q.index!; for (let k = 0; k < p.count; k++) { p.setX(k, -p.getX(k)); n.setX(k, -n.getX(k)); } for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } return q; }

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; gait: number; move: number; swim: number; panic: number; tuck: number; lookX: number; lookY: number; t: number; near: boolean; scale: number }
export const stand = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, gait: 0, move: 1, swim: 0, panic: 0, tuck: 0, lookX: 0, lookY: 0, t: 0, near: true, scale: 1.12 });
/** Все черепашата. Вблизи подробные, вдали простые, на каждую деталь одно рисование. */
export class Flock {
  root = new THREE.Group(); private lods: { parts: THREE.InstancedMesh[]; n: number }[]; private m = new THREE.Matrix4(); private b = new THREE.Matrix4(); private f = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private s = new THREE.Vector3(); static NEAR = 8; private top = Q.level === 'high' ? 3 : 1;
  constructor(count: number, r: THREE.WebGLRenderer) {
    const mat = material(r), cap = [this.top, Flock.NEAR + 1, count + 1]; this.lods = ([2, 1, 0] as Detail[]).map((fine, k) => {
      const fr = finGeometry(fine, 0.47, 0.165, 0.2, 5), bk = finGeometry(fine, 0.2, 0.135, 0.07, 4), geos = [bodyGeometry(fine), headGeometry(fine), fr, mirrored(fr), bk, mirrored(bk)];
      return { n: 0, parts: geos.map((g) => { g.setAttribute('flex', new THREE.InstancedBufferAttribute(new Float32Array(cap[k]!), 1).setUsage(THREE.DynamicDrawUsage)); const q = new THREE.InstancedMesh(g, mat, cap[k]!); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(q); return q; }) };
    });
  }
  private mat(out: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1) { this.e.set(rx, ry, rz); this.q.setFromEuler(this.e); return out.compose(this.v.set(x, y, z), this.q, this.s.setScalar(s)); }
  add(p: Pose) {
    const L = this.lods[!p.near ? 2 : this.lods[0]!.n < this.top ? 0 : this.lods[1]!.n < Flock.NEAR ? 1 : 2]!, i = L.n; if (i >= L.parts[0]!.instanceMatrix.count) return; L.n++; const g = p.gait, sw = p.swim, cr = (1 - sw) * p.move, put = (k: number, flex: number) => { L.parts[k]!.setMatrixAt(i, this.m.multiplyMatrices(this.b, this.f)); (L.parts[k]!.geometry.attributes.flex as THREE.InstancedBufferAttribute).setX(i, flex); };
    const breath = Math.sin(p.t * 1.9) * 0.012 * (1 - p.move), roll = p.roll + Math.sin(g) * 0.085 * cr + Math.sin(p.t * 21) * 0.1 * p.panic, pitch = p.pitch + Math.sin(g * 2 + 0.6) * 0.045 * cr + Math.sin(g * 1) * 0.05 * sw * p.move;
    this.mat(this.b, p.x, p.y + (0.035 + Math.abs(Math.sin(g)) * 0.03 * cr + breath * 0.4) * p.scale, p.z, pitch, -p.yaw - Math.sin(g) * 0.07 * cr, roll, p.scale); this.f.identity(); put(0, 0);
    // Голова держит взгляд ровно, пока тело переваливается.
    this.mat(this.f, 0, 0.108 - p.tuck * 0.03, -0.5 + p.tuck * 0.1, -pitch * 0.5 + p.lookY + Math.sin(g * 2) * 0.05 * cr + breath + Math.sin(p.t * 17) * 0.12 * p.panic, Math.sin(g) * 0.1 * cr + p.lookX, -roll * 0.55); put(1, 0);
    for (let k = 0; k < 4; k++) { // передние гребут, задние толкают; на песке по диагонали, в воде вместе
      const left = k % 2, back = k > 1, s = left ? -1 : 1, phase = g + left * Math.PI * (1 - sw) + (back ? Math.PI * (1 - sw) + 0.35 : 0), a = Math.sin(phase), c = Math.cos(phase), air = Math.max(0, c), flail = Math.sin(p.t * 23 + k * 1.9) * p.panic;
      if (!back) { const ry = cr * (0.02 - a * 0.62) + sw * (-0.12 - c * 0.3) + (1 - p.move) * (1 - sw) * -0.18 - p.tuck * 0.55 + flail * 0.3, rz = cr * (air * 0.42 - 0.1) + sw * (a * 0.72 + 0.04) - (1 - p.move) * (1 - sw) * 0.08 + flail * 0.6, rx = cr * air * -0.35 + sw * c * 0.5; this.mat(this.f, s * 0.21, 0.058, -0.245, rx, s * ry, s * rz); put(2 + left, cr * (air * -0.55 + (1 - air) * 0.22) + sw * -c * 0.6 + flail * 0.5); }
      else { const ry = -0.72 + cr * -a * 0.4 + sw * (-0.35 + a * 0.12) + p.tuck * -0.2 + flail * 0.3, rz = cr * (air * 0.25 - 0.08) + sw * a * 0.2 + flail * 0.4; this.mat(this.f, s * 0.18, 0.045, 0.285, 0, s * ry, s * rz); put(4 + left, 0); }
    }
  }
  flush() { for (const L of this.lods) { for (const q of L.parts) { q.count = L.n; q.instanceMatrix.needsUpdate = true; q.geometry.attributes.flex!.needsUpdate = true; } L.n = 0; } }
}
