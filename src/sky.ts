// Небо, дальние берега, птицы и цветокоррекция всей картинки.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, rng, SHORE } from './sim.ts';
import type { Theme } from './world.ts';

/** Мягкая плёночная кривая: спокойные цвета, холодные тени, тёплый свет. Работает для всех материалов сразу. */
export const GRADE = `vec3 grade(vec3 x){ x *= .82; vec3 c = clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, .9); return clamp(c * mix(vec3(.965, .995, 1.045), vec3(1.025, 1.003, .965), smoothstep(.02, .75, l)), 0., 1.); }`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `${GRADE}\nvec3 CustomToneMapping( vec3 color ) { return grade(color * toneMappingExposure); }`);
/** Цвет неба без облаков: им же пользуется вода. */
export const SKY = `uniform vec3 top, mid, low, glow, sunDir; vec3 skyBase(vec3 v){ float u = max(v.y, 0.); vec3 c = mix(low, mid, 1. - exp(-u * 5.5)); c = mix(c, top, smoothstep(.12, .85, u)); float s = max(dot(v, sunDir), 0.); c += glow * (pow(s, 7.) * .16 + pow(s, 48.) * .3) * (.45 + .55 * exp(-u * 2.)); return c; }`;
const col = (c: number) => ({ value: new THREE.Color(c) });
export const skyUniforms = (T: Theme) => ({ top: col(T.top), mid: col(T.mid), low: col(T.low), glow: col(T.glow), sunDir: { value: new THREE.Vector3(...T.dir).normalize() } });

export function makeSky(T: Theme, clouds: THREE.Texture, time: { value: number }) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...skyUniforms(T), cloud: col(T.cloud), dark: col(T.cloudDark), tex: { value: clouds }, t: time, stars: { value: T.stars ? 1 : 0 }, cover: { value: T.cover } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `${SKY} uniform vec3 cloud, dark; uniform sampler2D tex; uniform float t, stars, cover; varying vec3 v;
      float dens(vec2 p, float lod){ vec3 a = textureLod(tex, p * .13 + t * vec2(.0011, .0006), lod).rgb, b = textureLod(tex, p * .41 + t * vec2(.0019, .0008), lod).rgb; return a.r * .68 + a.b * .2 + b.r * .22 + b.g * .09; }
      void main(){ vec3 d = normalize(v); vec3 c = skyBase(d); float s = max(dot(d, sunDir), 0.);
        if (stars > .5 && d.y > .02) { vec3 q = floor(d * 190.); float h = fract(sin(dot(q, vec3(12.99, 78.23, 37.7))) * 43758.5453); vec3 f = fract(d * 190.) - .5; c += vec3(.8, .87, 1.) * step(.9965, h) * smoothstep(.42, .05, length(f)) * smoothstep(.02, .3, d.y) * (.5 + .5 * sin(t * 2. + h * 900.)) * 1.3; }
        if (d.y > .004) { vec2 p = d.xz / (d.y + .085) * 1.15; float lod = clamp(log2(length(p) * .55), 0., 5.); float a = dens(p, lod), k = smoothstep(cover, cover + .2, a); vec2 to = sunDir.xz / (sunDir.y + .35) * .22; float lit = clamp(.62 + (a - dens(p + to, lod)) * 2.6 - (a - cover) * .85, 0., 1.); vec3 q = mix(dark, cloud, lit); q += glow * pow(s, 10.) * (1. - k * .75) * .7; float hz = smoothstep(.004, .16, d.y); c = mix(c, mix(low, q, .35 + .65 * hz), k * hz * .92); }
        float disc = smoothstep(${T.stars ? '.99985, .99992' : '.99955, .9998'}, dot(d, sunDir)); c += glow * disc * ${T.stars ? '1.6' : '5.'};
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
      }`,
  }); const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), m); mesh.renderOrder = 1; /* после песка и предметов: облака считаются только там, где небо видно */ mesh.frustumCulled = false; return mesh;
}
/** Мысы по краям бухты в дымке: ощущение большого берега. */
export function makeHeadlands(T: Theme) {
  const parts: THREE.BufferGeometry[] = []; const haze = new THREE.Color(T.low).lerp(new THREE.Color(T.mid), 0.25), land = new THREE.Color(T.stars ? 0x0c1526 : 0x55644f), q = new THREE.Color();
  for (const [x0, x1, z, h, k] of [[-760, -215, -640, 46, 0.72], [-560, -150, -520, 24, 0.55], [300, 800, -600, 38, 0.68]] as const) {
    const n = 90, pos: number[] = [], co: number[] = [], idx: number[] = []; for (let i = 0; i <= n; i++) { const u = i / n, x = x0 + (x1 - x0) * u, edge = x0 < 0 ? Math.pow(1 - u, 0.6) : Math.pow(u, 0.6), y = h * edge * THREE.MathUtils.smoothstep(u, 0, 0.22) * THREE.MathUtils.smoothstep(1 - u, 0, 0.22) * (0.45 + 0.75 * noise(u * 5 + x0, 3) + 0.22 * noise(u * 19, 8) + 0.06 * noise(u * 70, 5)); for (const [yy, f] of [[-3, 0.16], [y, 0]] as const) { pos.push(x, yy, z + Math.sin(u * 3) * 40); q.copy(land).lerp(haze, Math.min(1, k + f)); co.push(q.r, q.g, q.b); } if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(idx); parts.push(g);
  } const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = 1.5; m.frustumCulled = false; return m;
}
/** Стая вдали: машет крыльями и кружит прямо в шейдере. */
export function makeBirds(T: Theme, time: { value: number }) {
  const g = new THREE.InstancedBufferGeometry(), p = [0, 0, -0.55, 0, 0, 0.5, 0.95, 0, 0.12, 0.8, 0, -0.32, 2.1, 0, 0.35]; const pos = [...p, ...p.map((v, i) => (i % 3 ? v : -v))]; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([0, 1, 3, 1, 2, 3, 3, 2, 4, 5, 8, 6, 6, 8, 7, 8, 9, 7]); const n = 22, a = new Float32Array(n * 4), b = new Float32Array(n * 4), r = rng(21); for (let i = 0; i < n; i++) { const flock = i % 3; a.set([[-60, 40, 95][flock]! + r() * 14, 17 + r() * 16 + flock * 5, -SHORE - 60 - flock * 45 - r() * 25, 14 + r() * 26], i * 4); b.set([r() * 6.28, 0.09 + r() * 0.06, 4 + r() * 2.5, 0.9 + r() * 0.5], i * 4); }
  g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: time, c: { value: new THREE.Color(T.stars ? 0x0b1222 : 0x4c5358).lerp(new THREE.Color(T.low), 0.3) } }, vertexShader: `attribute vec4 a, b; uniform float t; void main(){ float w = b.x + t * b.y, glide = smoothstep(-.2, .5, sin(t * .5 + b.x * 3.)); vec3 p = position * b.w; p.y += abs(position.x) * (sin(t * b.z + b.x) * .55 * glide + .18); float s = sin(w), c = cos(w); p = vec3(p.x * s + p.z * -c, p.y + p.x * .2, p.x * c + p.z * s); p += vec3(a.x + c * a.w, a.y + sin(t * .3 + b.x) * 2., a.z + s * a.w); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; return mesh;
}
