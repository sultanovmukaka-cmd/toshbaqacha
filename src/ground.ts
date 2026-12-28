// Песок с настоящим рельефом: карта высот пляжа, плотная сетка вокруг камеры, следы и воронки.
import * as THREE from 'three';
import { type Beach, SHORE } from './sim.ts';
import { Q, sandTextures } from './pbr.ts';
import { commonTiles } from './bake.ts';

const X0 = 40, D0 = 34, CELL = 0.25, GW = 321, GH = 1537; // карта высот: x от -40 до 40, d от -34 до 350
const TX = 32, TD = 174, RANGE = 0.36, MID = 128 / 255; // карта следов: x от -32 до 32, d от -34 до 140
export interface Mirror { rT: { value: THREE.Texture | null }; rM: { value: THREE.Matrix4 }; rOn: { value: number }; rY: { value: number } }
export type Tint = (x: number, d: number, y: number, curve: number, out: THREE.Color) => number;
/** Общие функции шейдеров: высота пляжа, мелкий рельеф и следы в точке (x, d). */
export const GROUND = `uniform sampler2D hT, sN, tT; uniform vec3 pc; uniform float amp, lod;
  vec4 ground(vec2 p){ return textureLod(hT, (vec2(p.x + ${X0}., p.y + ${D0}.) / ${CELL} + .5) / vec2(${GW}., ${GH}.), 0.); }
  vec2 tuv(vec2 p){ return vec2((p.x + ${TX}.) / ${TX * 2}., (p.y + ${D0}.) / ${TD}.); }
  float trackAt(vec2 u){ return (textureLod(tT, u, 0.).r - ${MID.toFixed(5)}) * ${(RANGE * 2).toFixed(2)}; }
  float relief(vec2 p){ float k = 1. - smoothstep(pc.z * .62, pc.z * .92, distance(p, pc.xy)); return ((textureLod(sN, p / 5., lod).a - .42) * amp + trackAt(tuv(p))) * k; }\n`;

export class Ground {
  uniforms: Record<string, THREE.IUniform>; private heights: THREE.DataTexture; private colors: THREE.DataTexture; private rt: THREE.WebGLRenderTarget; private patch: THREE.Mesh; private step: number; private stamps: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private n = 0; private stampScene = new THREE.Scene(); private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private trails = new Map<number, { x: number; d: number; foot: number }>(); private first = true; private mirror: Mirror;
  constructor(beach: Beach, tint: Tint, renderer: THREE.WebGLRenderer, aniso: number, mirror: Mirror, time: { value: number }) {
    this.mirror = mirror; const high = Q.level === 'high', H = new Float32Array(GW * GH), hd = new Float32Array(GW * GH * 4), cd = new Uint16Array(GW * GH * 4), q = new THREE.Color(), half = THREE.DataUtils.toHalfFloat;
    for (let j = 0, i = 0; j < GH; j++) for (let x = 0; x < GW; x++) H[i++] = beach.height(x * CELL - X0, j * CELL - D0);
    const at = (x: number, j: number) => H[Math.min(GH - 1, Math.max(0, j)) * GW + Math.min(GW - 1, Math.max(0, x))]!;
    for (let j = 0, i = 0; j < GH; j++) for (let x = 0; x < GW; x++, i++) {
      const y = H[i]!, sx = (at(x + 1, j) - at(x - 1, j)) / (2 * CELL), sd = (at(x, j + 1) - at(x, j - 1)) / (2 * CELL), l = 1 / Math.hypot(sx, sd, 1); const wet = tint(x * CELL - X0, j * CELL - D0, y, (at(x + 4, j) + at(x - 4, j) + at(x, j + 4) + at(x, j - 4)) / 4 - y, q);
      hd[i * 4] = y; hd[i * 4 + 1] = -sx * l; hd[i * 4 + 2] = sd * l; hd[i * 4 + 3] = wet; cd[i * 4] = half(q.r); cd[i * 4 + 1] = half(q.g); cd[i * 4 + 2] = half(q.b); cd[i * 4 + 3] = half(1);
    }
    const full = renderer.extensions.has('OES_texture_float_linear'); let data: Float32Array | Uint16Array = hd; if (!full) { data = new Uint16Array(hd.length); for (let i = 0; i < hd.length; i++) data[i] = half(hd[i]!); }
    const T = (d: Float32Array | Uint16Array, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d as unknown as Uint16Array<ArrayBuffer>, GW, GH, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }; this.heights = T(data, full ? THREE.FloatType : THREE.HalfFloatType); this.colors = T(cd, THREE.HalfFloatType);
    this.rt = new THREE.WebGLRenderTarget(high ? 1024 : 768, high ? 2784 : 2088, { depthBuffer: false, generateMipmaps: false });
    const R = high ? 8.5 : 7; this.step = high ? 0.066 : 0.1; this.uniforms = { hT: { value: this.heights }, cT: { value: this.colors }, sN: { value: sandTextures(aniso).normal }, tT: { value: this.rt.texture }, pc: { value: new THREE.Vector3(0, 0, R) }, amp: { value: 0.11 }, tb: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, -99, 1, 0)) }, tile: { value: commonTiles(renderer).water }, time, sunK: { value: 1 }, lod: { value: Math.log2(this.step / (5 / 512)) - 0.6 } };
    this.patch = new THREE.Mesh(this.disc(R), this.material(true, aniso)); this.patch.receiveShadow = true; this.patch.frustumCulled = false;
    // Отпечатки: прямоугольники, которые рисуются в карту следов.
    const g = new THREE.InstancedBufferGeometry(), N = 256; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('sa', this.a); g.setAttribute('sb', this.b);
    this.stamps = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: `attribute vec4 sa, sb; varying vec2 p; varying vec2 k; void main(){ p = position.xy; k = sb.zw; vec2 q = p * sb.xy; float c = cos(sa.z), s = sin(sa.z); q = vec2(q.x*c + q.y*s, -q.x*s + q.y*c) + sa.xy; gl_Position = vec4(q.x / ${TX}., (q.y + ${D0}.) / ${TD / 2}. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 p; varying vec2 k; void main(){ float r = length(p), h, a; if (r > 1.) discard;
        if (k.x < .5) { h = -k.y * (1. - r*r); a = smoothstep(1., .5, r) * .75; }
        else if (k.x < 1.5) { float t = p.y * .5 + .5; h = -k.y * (1. - smoothstep(.45, .78, r)) * mix(.6, 1.15, t) + k.y * .5 * smoothstep(.6, .8, r) * (1. - t*.6); a = smoothstep(1., .82, r); }
        else { float n = sin(atan(p.y, p.x) * 11.) * .07 * r, q = r + n; h = q < .66 ? -k.y * (1. - q*q/.4356) : k.y * .34 * smoothstep(.66, .76, q); a = smoothstep(1., .74, q); }
        gl_FragColor = vec4(vec3(${MID.toFixed(5)} + h / ${(RANGE * 2).toFixed(2)}), a); }` })); this.stamps.frustumCulled = false; this.stampScene.add(this.stamps);
  }
  get mesh() { return this.patch; }
  /** Мягкое затенение песка под черепашатами. */
  contact(i: number, x: number, d: number, r: number, k: number) { (this.uniforms.tb!.value as THREE.Vector4[])[i]!.set(x, d, r, k); }
  private disc(R: number) {
    const n = Math.ceil(R / this.step), W = n * 2 + 1, id = new Int32Array(W * W).fill(-1), pos: number[] = [], idx: number[] = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * this.step <= R) { id[(j + n) * W + i + n] = pos.length / 3; pos.push(i * this.step, 0, j * this.step); }
    for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const a = id[j * W + i]!, b = id[j * W + i + 1]!, c = id[(j + 1) * W + i]!, d = id[(j + 1) * W + i + 1]!; if (Math.min(a, b, c, d) < 0) continue; idx.push(a, c, b, b, c, d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); return g;
  }
  /** near: плотная сетка, высота берётся из карты. Иначе обычный пляж, который под ней опускается. */
  material(near: boolean, aniso: number) {
    const high = Q.level === 'high', s = sandTextures(aniso), m = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.85, 0.85), vertexColors: true, roughness: 0.95 });
    m.userData.sand = true; m.onBeforeCompile = (p) => {
      Object.assign(p.uniforms, this.uniforms, this.mirror);
      p.vertexShader = `${GROUND} uniform sampler2D cT; ${near ? '' : 'attribute float wet;'} varying vec3 vW; varying float vWet;\n` + p.vertexShader
        .replace('#include <color_vertex>', near ? `vec2 gp = vec2(modelMatrix[3][0] + position.x, -(modelMatrix[3][2] + position.z)); vec4 gh = ground(gp); vMapUv = vNormalMapUv = gp / 5.; vColor.rgb = textureLod(cT, (vec2(gp.x + ${X0}., gp.y + ${D0}.) / ${CELL} + .5) / vec2(${GW}., ${GH}.), 0.).rgb; vWet = gh.w;` : '#include <color_vertex>\nvWet = wet;')
        .replace('#include <beginnormal_vertex>', near ? 'vec3 objectNormal = vec3(gh.y, sqrt(max(.05, 1. - gh.y*gh.y - gh.z*gh.z)), gh.z);' : '#include <beginnormal_vertex>')
        .replace('#include <begin_vertex>', near ? 'vec3 transformed = vec3(position.x, gh.x + relief(gp) + .004, position.z); vW = vec3(gp.x, transformed.y, -gp.y);' : 'vec3 transformed = position; vW = position; transformed.y -= .7 * (1. - smoothstep(pc.z * .8, pc.z * .95, distance(vec2(position.x, -position.z), pc.xy)));');
      p.fragmentShader = `uniform sampler2D tT, rT, tile; uniform vec4 tb[7]; uniform float time, sunK; uniform mat4 rM; uniform float rOn, rY; varying vec3 vW; varying float vWet; float hq(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\nfloat trk(vec2 u){ return (textureLod(tT, u, 0.).r - ${MID.toFixed(5)}) * ${(RANGE * 2).toFixed(2)}; }\n` + p.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 tu = vec2((vW.x + ${TX}.) / ${TX * 2}., (-vW.z + ${D0}.) / ${TD}.), te = vec2(.09 / ${TX * 2}., .09 / ${TD}.); float gz = length(vViewPosition), near = 1. - smoothstep(${high ? '20., 26.' : '13., 18.'}, gz), th = 0.; vec2 ts = vec2(0.); if (near > 0.) { th = trk(tu); ts = vec2(trk(tu + vec2(te.x, 0.)) - th, trk(tu + vec2(0., te.y)) - th) / .09 * near; th *= near; } vec2 gx = vec2(vW.x, -vW.z), u2 = mat2(.8, .6, -.6, .8) * gx * .073 + .31; vec4 nmap = texture2D(normalMap, vNormalMapUv); float micro = nmap.a, mac = texture2D(tile, gx * .017).a * 1.1; diffuseColor.rgb *= mix(vec3(1.), texture2D(map, u2 * 1.7).rgb * 1.5, .55) * mix(vec3(.86, .84, .82), vec3(1.1, 1.09, 1.06), mac);
          // Зёрна: светлый кварц, тёмный минерал, рыжая крошка; вдали сливаются. Ветер сметает тёмные в полосы.
          float gk = 1. - smoothstep(2.2, 9., gz); vec2 gn = vec2(0.); if (gk > 0.) { vec2 gp = mat2(.81, .59, -.59, .81) * gx * 52. + (textureLod(tile, gx * .7, 0.).ab - vec2(.1, .5)) * 3.; vec2 gi = floor(gp); float h1 = hq(gi), h2 = hq(gi + 71.7); vec2 gf = fract(gp) - .5 + (vec2(hq(gi + 13.1), hq(gi + 37.9)) - .5) * .5; float dome = 1. - smoothstep(.12, .3 + .3 * h1, length(gf)); vec3 gc = h1 > .86 ? vec3(1.42, 1.38, 1.32) : h1 < .13 ? vec3(.5, .45, .42) : h2 > .87 ? vec3(1.12, .86, .66) : vec3(.86 + .3 * h2); diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.9), gc * 1.06, dome), gk * .55); gn = gf * dome * gk * (1.2 - vWet * .8); }
          float dry = (1. - vWet) * step(-.1, vW.y), rw = gx.y * 9.5 + gx.x * 1.6 + sin(gx.x * .8 + gx.y * .3) * 1.5 + texture2D(tile, gx * .05).a * 5., rk = dry * (1. - smoothstep(9., 24., gz)) * smoothstep(.32, .62, mac) * (1. - smoothstep(.01, .05, abs(th))); diffuseColor.rgb *= 1. - rk * .13 * smoothstep(.1, .95, sin(rw + 2.2));
          diffuseColor.rgb *= mix(.86, 1.3, micro) * (1. + clamp(th * 4., -.42, .12)); ${near ? 'float shade = 1.; for (int i = 0; i < 7; i++) { vec4 b = tb[i]; float q = distance(gx, b.xy) / b.z; shade *= 1. - b.w * .62 * smoothstep(1.35, .25, q); } diffuseColor.rgb *= mix(vec3(1.), vec3(.78, .84, 1.), 1. - shade) * shade;' : ''}
          float sea = smoothstep(.05, -.5, vW.y); if (sea > 0.) { vec2 cp = gx + vW.y * .4; float ca = min(texture2D(tile, cp * .16 + time * vec2(.021, .013)).b, texture2D(tile, cp * .13 - time * vec2(.017, .02)).b); diffuseColor.rgb *= 1. + sea * sunK * ca * 2.6 * exp(vW.y * .09); } float film = max(vWet, smoothstep(.34, .16, vW.y)) * smoothstep(.72, .3, micro - vWet * .12) * smoothstep(-.35, -.1, vW.y);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .2, max(film, vWet * .35));')
        .replace('#include <normal_fragment_maps>', `vec3 mapN = nmap.xyz * 2. - 1.; mapN.xy *= normalScale; normal = normalize(tbn * mapN);
          normal = normalize(normal - (viewMatrix * vec4(ts.x + gn.x * .55 + cos(rw) * .03 * rk, 0., -ts.y - gn.y * .55 - cos(rw) * .2 * rk, 0.)).xyz); normal = normalize(mix(normal, nonPerturbedNormal, film * .8));`)
        .replace('#include <lights_fragment_maps>', high ? '#include <lights_fragment_maps>' : '#include <lights_fragment_maps>\nirradiance *= 2.1;')
        .replace('#include <opaque_fragment>', `float fr = .04 + .96 * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 5.); vec4 rp = rM * vec4(vW.x, max(rY, 0.), vW.z, 1.);
          if (film * rOn > .01) { vec2 nd = (normal - nonPerturbedNormal).xy * .12 + (micro - .4) * vec2(.01, .03); outgoingLight = mix(outgoingLight, texture2D(rT, rp.xy / rp.w + nd).rgb, film * fr * rOn * .9); }
          // Отдельные крупинки кварца ловят солнце и вспыхивают, когда камера движется.
          if (gz < ${high ? 11 : 8}. && sunK > .1) { vec2 si = floor(gx * 24.); float s1 = hq(si + 9.3); if (s1 > .93) { vec3 sn = normalize(vec3(hq(si + 3.1) - .5, .55, hq(si + 5.7) - .5)), vv = normalize(cameraPosition - vW); vec2 sf = fract(gx * 24.) - .5; outgoingLight += vec3(1., .93, .8) * pow(max(dot(sn, normalize(vv + normalize(vec3(.35, .5, -.75)))), 0.), 90.) * smoothstep(.34, .1, length(sf)) * (1. - gz / ${high ? 11 : 8}.) * 1.6 * sunK; } }
          #include <opaque_fragment>`);
    }; m.customProgramCacheKey = () => (near ? 'sandNear' : 'sandFar') + Q.level; return m;
  }
  /** type: 0 брюшко, 1 ласт, 2 воронка. */
  stamp(x: number, d: number, yaw: number, w: number, l: number, type: number, deep: number) { if (this.n >= 256 || d > SHORE - 7 || Math.abs(x) > TX - 1) return; this.a.setXYZW(this.n, x, d, yaw, 0); this.b.setXYZW(this.n++, w, l, type, deep); }
  trail(id: number, x: number, d: number, yaw: number, size = 1) {
    const t = this.trails.get(id); if (!t) { this.trails.set(id, { x, d, foot: 1 }); return; } const l = Math.hypot(x - t.x, d - t.d); if (l < 0.3 * size) return; t.x = x; t.d = d; if (l > 2) return; t.foot = -t.foot; const c = Math.cos(yaw), s = Math.sin(yaw), f = t.foot;
    this.stamp(x, d, yaw, 0.24 * size, 0.36 * size, 0, 0.05 * size); this.stamp(x + c * f * 0.46 * size + s * 0.12, d - s * f * 0.46 * size + c * 0.12, yaw + f * 0.95, 0.17 * size, 0.36 * size, 1, 0.085 * size); this.stamp(x + c * f * 0.27 * size - s * 0.3, d - s * f * 0.27 * size - c * 0.3, yaw - f * 0.4, 0.11 * size, 0.18 * size, 1, 0.1 * size);
  }
  follow(x: number, d: number) { const s = this.step, a = Math.round(x / s) * s, b = Math.round(d / s) * s; this.patch.position.set(a, 0, -b); (this.uniforms.pc!.value as THREE.Vector3).set(a, b, (this.uniforms.pc!.value as THREE.Vector3).z); }
  flush(r: THREE.WebGLRenderer) {
    if (!this.n && !this.first) return; const old = r.getRenderTarget(), auto = r.autoClear, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setRenderTarget(this.rt); r.autoClear = false;
    if (this.first) { r.setClearColor(new THREE.Color().setRGB(MID, MID, MID), 1); r.clear(); r.setClearColor(c, a); this.first = false; }
    if (this.n) { this.a.needsUpdate = this.b.needsUpdate = true; (this.stamps.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; r.render(this.stampScene, this.flat); this.n = 0; } r.setRenderTarget(old); r.autoClear = auto;
  }
  dispose() { this.heights.dispose(); this.colors.dispose(); this.rt.dispose(); this.stamps.geometry.dispose(); (this.stamps.material as THREE.Material).dispose(); }
}
