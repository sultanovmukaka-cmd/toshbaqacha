// Процедурный инстансинг: видеокарта сама решает по номеру экземпляра, где лежит галька, ракушка или растёт трава.
// Процессор той же формулой отбирает клетки, где что-то лежит: пустые видеокарта не трогает. Одно и то же место всегда выглядит одинаково.
import * as THREE from 'three';
import { SHORE } from './sim.ts';
import { Q, flesh, pbr } from './pbr.ts';
import { GROUND, type Ground } from './ground.ts';
import { join, paint, weld } from './models.ts';

interface Kind { geo: THREE.BufferGeometry; n: number; cell: number; from: number; to: number; seed: number; density: string; keep: (d: number, clump: number) => number; size: [number, number]; sink: number; tilt: number; squash: string; sway: boolean; tint: string }
const HASH = `uvec4 h4(uvec4 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.w; v.y += v.z*v.x; v.z += v.x*v.y; v.w += v.y*v.z; v ^= v >> 16u; v.x += v.y*v.w; v.y += v.z*v.x; v.z += v.x*v.y; v.w += v.y*v.z; return v; }\n`;
/** То же, что h4 в шейдере: четыре случайных числа клетки. Нужна только старшая часть w. */
const chance = (a: number, b: number, seed: number) => { const f = (v: number) => (Math.imul(v, 1664525) + 1013904223) | 0; let x = f(a), y = f(b), z = f(seed), w = f(7); x = (x + Math.imul(y, w)) | 0; y = (y + Math.imul(z, x)) | 0; z = (z + Math.imul(x, y)) | 0; w = (w + Math.imul(y, z)) | 0; x ^= x >>> 16; y ^= y >>> 16; z ^= z >>> 16; w ^= w >>> 16; x = (x + Math.imul(y, w)) | 0; y = (y + Math.imul(z, x)) | 0; z = (z + Math.imul(x, y)) | 0; w = (w + Math.imul(y, z)) | 0; return (w >>> 16) / 65535; };
const pebble = (k: number) => { const g = new THREE.IcosahedronGeometry(1, k); g.deleteAttribute('uv'); const p = g.attributes.position!, n = g.attributes.normal!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1 + 0.13 * Math.sin(x * 2.7 + z * 1.9) + 0.09 * Math.sin(y * 3.7 + x * 2.2); n.setXYZ(i, x, y, z); p.setXYZ(i, x * s, y * s, z * s); } return paint(g, 0xc9c1b2, 0.08, 'rock'); };
const shard = () => { const g = new THREE.SphereGeometry(1, 5, 2, 0, 1.5, 0.15, 0.95), p = g.attributes.position!; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - 0.4, (p.getY(i) - 0.62) * 0.8, p.getZ(i) - 0.4 + 0.12 * Math.sin(p.getX(i) * 9)); g.computeVertexNormals(); return paint(g, (x, _, z) => (Math.sin((x + z) * 16) > 0.2 ? 0xf3dfcb : 0xd9a68c), 0.08, 'keratin'); };
const blades = (n: number, tall: number, wide: number, a: number, b: number) => join(...Array.from({ length: n }, (_, i) => { const g = new THREE.PlaneGeometry(wide, tall, 1, 5).translate(0, tall / 2, 0), p = g.attributes.position!; for (let k = 0; k < p.count; k++) { const y = p.getY(k) / tall; p.setX(k, p.getX(k) * (1.15 - y)); p.setZ(k, y * y * 0.5 + i * 0.09); } g.rotateY(i * 2.4); g.computeVertexNormals(); return paint(g, (_, y) => (y > tall * 0.6 ? b : a), 0.15, 'skin'); }));
const wrack = () => join(...Array.from({ length: 4 }, (_, i) => { const g = new THREE.PlaneGeometry(1.5, 0.11, 9, 1).rotateX(-Math.PI / 2), p = g.attributes.position!; for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setY(k, 0.05 + 0.05 * Math.sin(x * 7 + i * 2)); p.setZ(k, p.getZ(k) * (1 + 0.6 * Math.sin(x * 9 + i)) + 0.22 * Math.sin(x * 3 + i * 1.7)); } g.rotateY(i * 0.9); g.computeVertexNormals(); return paint(g, i % 2 ? 0x5b4a26 : 0x3f4a24, 0.3, 'skin'); }));

export class Scatter {
  meshes: THREE.Mesh[] = []; private items: { mesh: THREE.Mesh; k: Kind; at: THREE.InstancedBufferAttribute; x: number; d: number }[] = [];
  constructor(ground: Ground, time: { value: number }) {
    const S = SHORE.toFixed(1), hi = Q.level === 'high', line = `exp(-pow((gp.y - ${S} + 21.) / 4., 2.))`, stones = `(.09 + .62 * ${line} + .3 * smoothstep(${S} + 6., ${S} + 22., gp.y)) * (.35 + 1.1 * clump)`, step = THREE.MathUtils.smoothstep, bank = (d: number, o: number, w: number) => Math.exp(-(((d - SHORE + o) / w) ** 2)), base = { seed: 1, density: stones, keep: (d: number, c: number) => (0.09 + 0.62 * bank(d, 21, 4) + 0.3 * step(d, SHORE + 6, SHORE + 22)) * (0.35 + 1.1 * c), size: [0.035, 0.15] as [number, number], sink: 0.12, tilt: 0.9, squash: 'vec3(1.1 + rr.y * .6, .55 + rr.x * .35, 1.)', sway: false, tint: 'mix(vec3(.5,.47,.45), vec3(1.15,1.08,1.), rr.w) * mix(vec3(1.), vec3(1.05,.8,.66), step(.8, rr.x))' };
    const kinds: Kind[] = [
      { ...base, geo: pebble(hi ? 2 : 1), n: hi ? 26 : 20, cell: 0.42, from: 0, to: hi ? 5 : 3.8 },
      { ...base, geo: pebble(0), n: hi ? 76 : 52, cell: 0.42, from: hi ? 5 : 3.8, to: hi ? 15 : 10.5 },
      { ...base, geo: shard(), n: hi ? 40 : 28, cell: 0.7, from: 0, to: hi ? 13 : 9.4, seed: 2, density: `(.05 + .5 * ${line}) * step(gp.y, ${S} + 40.)`, keep: (d) => 0.05 + 0.5 * bank(d, 21, 4), size: [0.04, 0.11], sink: -0.12, tilt: 0.8, squash: 'vec3(1.)', tint: 'mix(vec3(.75), vec3(1.1), rr.w)' },
      { ...base, geo: wrack(), n: 14, cell: 1.4, from: 0, to: 9.4, seed: 3, density: `.75 * exp(-pow((gp.y - ${S} + 22.5) / 1.8, 2.))`, keep: (d) => 0.75 * bank(d, 22.5, 1.8), size: [0.22, 0.5], sink: -0.03, tilt: 0.1, squash: 'vec3(1.)', tint: 'mix(vec3(.6), vec3(1.2), rr.w)' },
      { ...base, geo: blades(4, 1.5, 0.085, 0x2f6b3a, 0x86b154), n: hi ? 60 : 40, cell: 0.62, from: 0, to: hi ? 18 : 12, seed: 4, density: `smoothstep(${S} + 14., ${S} + 26., gp.y) * smoothstep(.45, .75, clump)`, keep: (d, c) => step(d, SHORE + 14, SHORE + 26) * step(c, 0.45, 0.75), size: [0.5, 1.3], sink: 0.03, tilt: 0.25, squash: 'vec3(1.)', sway: true, tint: 'mix(vec3(.7,.8,.7), vec3(1.2,1.1,.8), rr.w)' },
    ];
    kinds.forEach((k, i) => {
      const g = new THREE.InstancedBufferGeometry(), src = weld(k.geo); g.setIndex(src.index); for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a as THREE.BufferAttribute); g.instanceCount = 0; const at = new THREE.InstancedBufferAttribute(new Float32Array(k.n * k.n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('gcell', at); const m = k.sway || i === 3 ? flesh({ side: THREE.DoubleSide }) : pbr(i === 2 ? { side: THREE.DoubleSide } : {}), before = m.onBeforeCompile.bind(m);
      m.onBeforeCompile = (s, r) => {
        before(s, r); Object.assign(s.uniforms, ground.uniforms, { t: time });
        s.vertexShader = GROUND + HASH + 'attribute vec2 gcell; uniform float t;\n' + s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
          ivec2 gc = ivec2(gcell); uvec4 hh = h4(uvec4(uint(gc.x + 4096), uint(gc.y + 4096), ${k.seed}u, 7u)); vec4 rr = vec4(hh & 65535u) / 65535., r2 = vec4(hh >> 16u) / 65535.;
          vec2 gp = (vec2(gc) + r2.xy) * ${k.cell.toFixed(2)}; float clump = .5 + .5 * sin(gp.x * .55 + sin(gp.y * .31) * 2.) * cos(gp.y * .47 + gp.x * .2), far = distance(gp, pc.xy);
          float size = mix(${k.size[0].toFixed(3)}, ${k.size[1].toFixed(3)}, r2.z * r2.z) * step(r2.w, ${k.density}) * step(${k.from.toFixed(2)}, far) * ${k.from > 0 || i > 0 ? `(1. - smoothstep(${(k.to * 0.8).toFixed(2)}, ${k.to.toFixed(2)}, far))` : `step(far, ${k.to.toFixed(2)})`} * step(abs(gp.x), 39.);
          size *= smoothstep(.8, 1.9, distance(gp, vec2(cameraPosition.x, -cameraPosition.z)));
          size *= step(-.35, dot(normalize(vec3(gp.x, 0., -gp.y) - vec3(cameraPosition.x, 0., cameraPosition.z)), -vec3(viewMatrix[0][2], 0., viewMatrix[2][2]))+ step(distance(gp, vec2(cameraPosition.x, -cameraPosition.z)), 1.5)); vec4 gh = vec4(0.); float rel = 0.; if (size > 0.) { gh = ground(gp); rel = relief(gp); } vec3 up = normalize(vec3(gh.y, sqrt(max(.05, 1. - gh.y*gh.y - gh.z*gh.z)), gh.z) + vec3(rr.x - .5, 0., rr.y - .5) * ${k.tilt.toFixed(2)}); float an = rr.z * 6.2832; vec3 ax = normalize(cross(up, vec3(cos(an), 0., sin(an)))); mat3 rot = mat3(ax, up, cross(ax, up)); vec3 sq = ${k.squash};
          vColor.rgb *= ${k.tint};`)
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(rot * (objectNormal / sq));')
          .replace('#include <begin_vertex>', `vec3 transformed = rot * (position * sq * size); ${k.sway ? 'float sw = position.y * position.y * size * .16; transformed.x += sin(t * 1.4 + gp.x * .5 + position.y) * sw; transformed.z += cos(t * 1.1 + gp.y * .6) * sw * .6;' : ''} transformed += vec3(gp.x, gh.x + rel - size * ${k.sink.toFixed(2)}, -gp.y);\n#ifdef PBR_LOCAL\nvLp = lp * size * 5. + r2.xyz * 9.; vLn = ln; vMid = mid;\n#endif\n`);
      }; m.customProgramCacheKey = () => `field${i}${Q.level}`;
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; this.meshes.push(mesh); this.items.push({ mesh, k, at, x: 1e9, d: 1e9 });
    });
  }
  /** lean: доля радиуса, когда видеокарта не успевает. */
  update(x: number, d: number, lean = 1) {
    for (const i of this.items) {
      const { k, at } = i, cx = Math.round(x / k.cell), cd = Math.round(d / k.cell); if (cx === i.x && cd === i.d) continue; i.x = cx; i.d = cd; let n = 0; const a = at.array as Float32Array, h = k.n / 2, to = k.to * (k.from ? lean : 1) + k.cell * 1.5, from = k.from - k.cell * 1.5;
      for (let v = -h; v < h; v++) for (let u = -h; u < h; u++) {
        const gx = u + cx, gd = v + cd, px = (gx + 0.5) * k.cell, pd = (gd + 0.5) * k.cell, l = Math.hypot(px - x, pd - d); if (l > to || l < from || Math.abs(px) > 40) continue;
        const clump = 0.5 + 0.5 * Math.sin(px * 0.55 + Math.sin(pd * 0.31) * 2) * Math.cos(pd * 0.47 + px * 0.2); if (chance(gx + 4096, gd + 4096, k.seed) > k.keep(pd, clump) + 0.06 * k.cell / 0.42) continue; a[n * 2] = gx; a[n * 2 + 1] = gd; n++;
      }
      at.clearUpdateRanges(); at.addUpdateRange(0, n * 2); at.needsUpdate = true; (i.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    }
    const sea = d > SHORE - 14; this.items[3]!.mesh.visible = d > SHORE - 34 && d < SHORE - 10; this.items[4]!.mesh.visible = sea;
  }
}
