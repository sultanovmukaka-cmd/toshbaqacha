// PBR: наборы текстур, посчитанные кодом (цвет, высота, нормаль, шероховатость, затенение), и материал,
// который накладывает их с трёх сторон по местным координатам детали, поэтому развёртка не нужна.
import * as THREE from 'three';
import { rng } from './sim.ts';

export type Quality = 'low' | 'medium' | 'high';
export const Q = { level: 'medium' as Quality };
export const LAYERS = ['wood', 'rock', 'sand', 'fabric', 'plastic', 'skin', 'keratin', 'feather', 'chitin', 'fish'] as const;
export type Layer = (typeof LAYERS)[number];
/** Повторов текстуры на единицу длины и сила рельефа нормалей. */
const SCALE: Record<Layer, [number, number]> = { wood: [0.45, 1.3], rock: [0.5, 1.6], sand: [0.7, 1.2], fabric: [1.3, 0.8], plastic: [0.6, 0.5], skin: [2.6, 1], keratin: [1.9, 0.9], feather: [1.25, 0.35], chitin: [1.1, 0.9], fish: [1.2, 1] };

const mod = (a: number, n: number) => ((a % n) + n) % n;
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 144269); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Шум, который повторяется через px и py клеток: у плитки нет швов. */
function pn(u: number, v: number, px: number, py: number, s: number) { const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = mod(i, px), i1 = mod(i + 1, px), j0 = mod(j, py), j1 = mod(j + 1, py); return (hash(i0, j0, s) * (1 - a) + hash(i1, j0, s) * a) * (1 - b) + (hash(i0, j1, s) * (1 - a) + hash(i1, j1, s) * a) * b; }
function fbm(u: number, v: number, px: number, py: number, s: number, n: number) { let a = 0, k = 0.5, t = 0; for (let i = 0; i < n; i++) { a += pn(u, v, px, py, s + i) * k; t += k; k *= 0.5; px *= 2; py *= 2; } return a / t; }
/** Клетки: расстояние до ближайшей границы и номер клетки. */
function cells(u: number, v: number, n: number, s: number): [number, number, number] { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const ci = mod(i + p, n), cj = mod(j + q, n), dx = i + p + 0.15 + hash(ci, cj, s) * 0.7 - x, dy = j + q + 0.15 + hash(ci, cj, s + 1) * 0.7 - y, d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; id = hash(ci, cj, s + 2); } else if (d < b) b = d; } return [b - a, id, a]; }
const sat = (v: number) => Math.min(1, Math.max(0, v));
/** Для точки плитки: высота 0..1, яркость цвета (1 = как у вершины), шероховатость. */
const RECIPE: Record<Layer, (u: number, v: number) => [number, number, number]> = {
  wood: (u, v) => { const w = pn(u, v, 3, 1, 4) * 0.08, g = fbm(u + w, v, 26, 2, 1, 3), crack = sat(1 - Math.abs(pn(u + w, v, 9, 2, 8) - 0.5) * 16), ring = 0.5 + 0.5 * Math.sin((u + w) * Math.PI * 2 * 14); return [sat(g * 0.75 + ring * 0.2 - crack * 0.6 + 0.1), 0.62 + g * 0.6 + ring * 0.1 - crack * 0.45, 0.72 + g * 0.22]; },
  rock: (u, v) => { const a = fbm(u, v, 4, 4, 11, 5), r = 1 - Math.abs(fbm(u, v, 5, 5, 21, 4) - 0.5) * 5, sp = pn(u, v, 90, 90, 31); return [sat(a * 0.9 - sat(r) * 0.22 + sp * 0.1), 0.62 + a * 0.65 - sat(r) * 0.2 + (sp > 0.85 ? 0.25 : 0), 0.95 - a * 0.35]; },
  sand: (u, v) => { const a = fbm(u, v, 9, 9, 41, 4), g = pn(u, v, 120, 120, 47), [e, , d] = cells(u, v, 13, 51); return [sat(a * 0.7 + g * 0.22 + sat(0.35 - d) * 0.5), 0.78 + g * 0.3 + a * 0.18 - sat(0.06 - e), 0.96]; },
  fabric: (u, v) => { const n = 32, x = Math.sin(u * n * Math.PI * 2), y = Math.sin(v * n * Math.PI * 2), over = Math.sin(u * n * Math.PI) * Math.sin(v * n * Math.PI) > 0, h = over ? Math.abs(x) : Math.abs(y), f = pn(u, v, 128, 128, 61); return [0.3 + h * 0.55 + f * 0.12, 0.8 + h * 0.2 + f * 0.1, 0.9]; },
  plastic: (u, v) => { const a = fbm(u, v, 5, 5, 71, 3), s = sat(1 - Math.abs(pn(u, v, 2, 40, 75) - 0.5) * 40) * sat(pn(u, v, 6, 6, 77) * 3 - 1.6); return [0.55 + a * 0.12 - s * 0.25, 0.94 + a * 0.12, 0.26 + a * 0.24 + s * 0.3]; },
  skin: (u, v) => { const [e, id] = cells(u, v, 12, 81), a = fbm(u, v, 24, 24, 85, 2); return [sat(sat(e * 3.2) * 0.8 + a * 0.2), 0.6 + sat(e * 4) * 0.36 + id * 0.14, 0.72 - sat(e * 3) * 0.24]; },
  keratin: (u, v) => { const w = fbm(u, v, 3, 3, 91, 3), r = 0.5 + 0.5 * Math.sin(w * 70), s = fbm(u, v, 22, 22, 95, 3); return [0.4 + r * 0.14 + s * 0.4, 0.78 + s * 0.28 + r * 0.1, 0.3 + s * 0.28]; },
  feather: (u, v) => { const k = 10, row = Math.floor(v * k), x = u * 8 + (row % 2) * 0.5, c = Math.abs(x - Math.floor(x) - 0.5) * 2, t = v * k - row, b = 0.5 + 0.5 * Math.sin((t * 7 + c * 5) * Math.PI * 2), tip = sat((t + c * c * 0.5 - 0.86) * 8); return [sat(0.75 - t * 0.35 + b * 0.12 - tip * 0.3), 0.96 + b * 0.05 - tip * 0.07, 0.82]; },
  chitin: (u, v) => { const [, id, d] = cells(u, v, 16, 101), b = sat(1 - d * 2.4), a = fbm(u, v, 6, 6, 105, 4); return [0.35 + b * b * 0.5 + a * 0.15, 0.72 + a * 0.4 + b * 0.18 + (id > 0.9 ? 0.15 : 0), 0.24 + a * 0.3]; },
  fish: (u, v) => { const k = 14, row = Math.floor(v * k), x = u * k + (row % 2) * 0.5, dx = x - Math.floor(x) - 0.5, t = v * k - row, r = Math.sqrt(dx * dx + t * t * 0.7); return [sat(1 - r * 0.9), 0.75 + sat(1 - r) * 0.4, 0.2 + sat(r - 0.6) * 0.5]; },
};
export const heightOf = (l: Layer, u: number, v: number) => RECIPE[l](u, v)[0];

let arrays: { a: THREE.DataArrayTexture; b: THREE.DataArrayTexture; size: number } | null = null;
function build(size: number) {
  if (arrays?.size === size) return arrays; arrays?.a.dispose(); arrays?.b.dispose(); const n = size * size, a = new Uint8Array(n * 4 * LAYERS.length), b = new Uint8Array(n * 4 * LAYERS.length), h = new Float32Array(n);
  LAYERS.forEach((l, k) => {
    const o = k * n * 4; for (let j = 0, i = 0; j < size; j++) for (let x = 0; x < size; x++, i++) { const [y, c, r] = RECIPE[l](x / size, j / size), m = o + i * 4; h[i] = y; a[m] = a[m + 1] = a[m + 2] = sat(c * 0.5) * 255; a[m + 3] = y * 255; b[m + 2] = sat(r) * 255; }
    const H = (x: number, y: number) => h[mod(y, size) * size + mod(x, size)]!, g = (size / 256) * 3.2 * SCALE[l][1]; for (let j = 0, i = 0; j < size; j++) for (let x = 0; x < size; x++, i++) { const nx = (H(x - 1, j) - H(x + 1, j)) * g, ny = (H(x, j - 1) - H(x, j + 1)) * g, q = 1 / Math.hypot(nx, ny, 1), m = o + i * 4, w = 4, ao = h[i]! - (H(x - w, j) + H(x + w, j) + H(x, j - w) + H(x, j + w)) / 4; b[m] = (nx * q * 0.5 + 0.5) * 255; b[m + 1] = (ny * q * 0.5 + 0.5) * 255; b[m + 3] = sat(0.92 + ao * 1.6) * 255; }
  });
  const T = (d: Uint8Array) => { const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, size, size, LAYERS.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }; return (arrays = { a: T(a), b: T(b), size });
}
/** Простой материал: трава, водоросли, медузы. */
export function flesh(o: THREE.MeshLambertMaterialParameters = {}): THREE.Material & { onBeforeCompile: THREE.Material['onBeforeCompile'] } { return Q.level === 'low' ? new THREE.MeshLambertMaterial({ vertexColors: true, ...o }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, ...(o as object) }); }
/** Полный PBR по номеру слоя в вершинах. */
export function pbr(o: { side?: THREE.Side } = {}): THREE.Material {
  if (Q.level === 'low') return flesh(o); const t = build(Q.level === 'high' ? 512 : 256), m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), scale = LAYERS.map((l) => SCALE[l][0]);
  m.onBeforeCompile = (s) => {
    s.uniforms.tA = { value: t.a }; s.uniforms.tB = { value: t.b }; s.uniforms.lk = { value: scale };
    s.vertexShader = '#define PBR_LOCAL\nattribute vec3 lp; attribute vec3 ln; attribute float mid; out vec3 vLp; out vec3 vLn; flat out float vMid;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = lp; vLn = ln; vMid = mid;');
    s.fragmentShader = `uniform sampler2DArray tA, tB; uniform float lk[${LAYERS.length}]; in vec3 vLp; in vec3 vLn; flat in float vMid;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float L = floor(vMid + .5); vec3 P = vLp * lk[int(L)], Px = dFdx(P), Py = dFdy(P), W = pow(abs(normalize(vLn)), vec3(5.)); W /= W.x + W.y + W.z;
        ${Q.level === 'high' ? 'vec4 cA = textureGrad(tA, vec3(P.zy, L), Px.zy, Py.zy) * W.x + textureGrad(tA, vec3(P.xz, L), Px.xz, Py.xz) * W.y + textureGrad(tA, vec3(P.xy, L), Px.xy, Py.xy) * W.z;' : ''}
        vec2 U, Ux, Uy; if (W.x > W.y && W.x > W.z) { U = P.zy; Ux = Px.zy; Uy = Py.zy; } else if (W.y > W.z) { U = P.xz; Ux = Px.xz; Uy = Py.xz; } else { U = P.xy; Ux = Px.xy; Uy = Py.xy; }
        ${Q.level === 'high' ? '' : 'vec4 cA = textureGrad(tA, vec3(U, L), Ux, Uy);'} vec4 cB = textureGrad(tB, vec3(U, L), Ux, Uy); diffuseColor.rgb *= cA.rgb * 2. * mix(.55, 1.04, cB.a);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cB.b;').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifndef USE_ENVMAP\nirradiance *= 3.4;\n#endif')
      .replace('#include <normal_fragment_maps>', `vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), q1p = cross(q1, normal), q0p = cross(normal, q0), T = q1p * Ux.x + q0p * Uy.x, B = q1p * Ux.y + q0p * Uy.y; float dt = max(dot(T,T), dot(B,B)); vec2 nm = cB.xy * 2. - 1.; if (dt > 0.) normal = normalize((T * nm.x + B * nm.y) * inversesqrt(dt) * faceDirection + normal);`);
  }; m.customProgramCacheKey = ((k) => () => k)('pbr' + Q.level); return m;
}
/** Песок: цвет, нормаль с высотой в альфе. Плитка 5 единиц. */
let sandMaps: { map: THREE.DataTexture; normal: THREE.DataTexture } | null = null;
export function sandTextures(aniso: number) {
  if (sandMaps) return sandMaps; const N = 512, h = new Float32Array(N * N), r = rng(5);
  for (let i = 0; i < N * N; i++) h[i] = r() * 0.45;
  for (let k = 0; k < 1900; k++) { const cx = Math.floor(r() * N), cy = Math.floor(r() * N), q = 1.2 + r() * r() * r() * 5.5, up = r() < 0.75 ? 1 : -0.7, w = Math.ceil(q); for (let y = -w; y <= w; y++) for (let x = -w; x <= w; x++) { const l = Math.hypot(x, y) / q; if (l < 1) h[mod(cy + y, N) * N + mod(cx + x, N)]! += up * (1 - l * l) * (0.45 + q * 0.1); } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x]! += Math.sin(((y + 14 * Math.sin((x / N) * Math.PI * 4)) / N) * Math.PI * 2 * 7) * 0.7 + (fbm(x / N, y / N, 5, 5, 3, 4) - 0.5) * 2.8;
  let lo = 1e9, hi = -1e9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const H = (x: number, y: number) => h[mod(y, N) * N + mod(x, N)]!, nor = new Uint8Array(N * N * 4), col = new Uint8Array(N * N * 4), q = rng(9);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const a = (H(x - 1, y) - H(x + 1, y)) * 0.7, b = (H(x, y - 1) - H(x, y + 1)) * 0.7, l = 1 / Math.hypot(a, b, 1), m = i * 4, t = (h[i]! - lo) / (hi - lo), s = q(); nor.set([(a * l * 0.5 + 0.5) * 255, (b * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255, t * 255], m); const v = Math.min(255, 165 + t * 105 + (s < 0.012 ? -42 : s > 0.985 ? 30 : 0) + q() * 18); col.set([v, v * 0.985, v * 0.96, 255], m); }
  const T = (d: Uint8Array) => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; }; const map = T(col); map.colorSpace = THREE.SRGBColorSpace; return (sandMaps = { map, normal: T(nor) });
}
