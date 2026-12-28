// Океан: зыбь, прибойная волна, накат на песок, глубина, пена и солнечная дорожка в одном шейдере.
import * as THREE from 'three';
import { type Beach, GOAL, HALF, SHORE } from './sim.ts';
import type { Theme } from './world.ts';
import { SKY, skyUniforms } from './sky.ts';

/** Высота воды без прибойной волны. Повторяет формулу шейдера: по ней качается черепашонок. */
export function seaLevel(x: number, d: number, t: number) { const k = THREE.MathUtils.smoothstep(d, SHORE + 2, SHORE + 26); return (0.2 * Math.sin(d * 0.27 + t * 1.15 + Math.sin(x * 0.05) * 1.4) + 0.12 * Math.sin(d * 0.41 + x * 0.19 + t * 1.55) + 0.08 * Math.sin(x * 0.33 - d * 0.12 + t * 1.3)) * k + (0.13 * Math.sin(t * 0.72 + Math.sin(x * 0.09) * 1.3) + 0.05 * Math.sin(t * 1.31 + x * 0.21)) * (1 - 0.6 * k) - 0.02; }
export type WaterUniforms = Record<string, THREE.IUniform>;
export function makeWater(T: Theme, beach: Beach, tile: THREE.Texture, time: { value: number }, mirror: WaterUniforms, light: boolean) {
  const g = new THREE.PlaneGeometry(1, 1, light ? 60 : 80, light ? 120 : 160), p = g.attributes.position!, dep = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, w = p.getY(i) + 0.5, x = Math.sign(u) * (Math.abs(u) * 40 + Math.abs(u) ** 4 * 760), d = SHORE - 17 + w * 92 + w ** 6 * 950; p.setXYZ(i, x, 0, -d); dep[i] = beach.height(THREE.MathUtils.clamp(x, -HALF, HALF), Math.min(d, GOAL + 60)); } g.setAttribute('bed', new THREE.BufferAttribute(dep, 1)); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const C = (c: number) => ({ value: new THREE.Color(c) }), sun = new THREE.Color(T.sun), foam = new THREE.Color(T.sky).multiplyScalar(0.42).add(sun.clone().multiplyScalar(T.stars ? 0.2 : 0.5 * Math.min(1, 0.45 + T.dir[1])));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, uniforms: { ...skyUniforms(T), t: time, tile: { value: tile }, shallow: C(T.water), deepC: C(T.deep), foamC: { value: foam }, fogC: C(T.fog), fogK: { value: T.fogK }, under: { value: 0 }, wv: { value: 999 }, wk: { value: 0 }, me: { value: new THREE.Vector3(0, 0, 0) }, power: { value: T.stars ? 0.5 : 1 }, ...mirror },
    vertexShader: `uniform float t, wv, wk; attribute float bed; varying vec3 w, nv; varying float dp, br, back;
      float crest(vec2 q, out float s){ s = q.y - wv + 1.3 * sin(q.x * .07 + 1.) + .5 * sin(q.x * .21); float a = .82 + .2 * sin(q.x * .13) + .14 * sin(q.x * .31 + 2.); return exp(-s * s / (s < 0. ? 1.7 : 9.)) * a * wk; }
      float sea(vec2 q){ float k = smoothstep(${SHORE}. + 2., ${SHORE}. + 26., q.y), s; return (.2 * sin(q.y*.27 + t*1.15 + sin(q.x*.05)*1.4) + .12 * sin(q.y*.41 + q.x*.19 + t*1.55) + .08 * sin(q.x*.33 - q.y*.12 + t*1.3)) * k + (.13 * sin(t*.72 + sin(q.x*.09)*1.3) + .05 * sin(t*1.31 + q.x*.21)) * (1. - .6*k) - .02 + crest(q, s) * 1.75; }
      void main(){ vec2 q = vec2(position.x, -position.z); float s, h = sea(q); br = crest(q, s); back = s; float e = .35; nv = vec3(sea(q - vec2(e, 0.)) - sea(q + vec2(e, 0.)), 2. * e, -(sea(q - vec2(0., e)) - sea(q + vec2(0., e)))); float ck = smoothstep(${SHORE}. + 6., ${SHORE}. + 34., q.y); vec3 p = vec3(position.x + ck * .22 * cos(q.y*.41 + q.x*.19 + t*1.55), h + br * br * .18 * sin(q.x * 1.7 + sin(q.x * .6) * 2.), position.z + br * br * 1.35 - ck * .42 * cos(q.y*.27 + t*1.15 + sin(q.x*.05)*1.4)); w = p; dp = h - bed; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `${SKY} uniform float t, fogK, under, power, rOn, rY, wk; uniform vec3 shallow, deepC, foamC, fogC, me; uniform sampler2D tile, rT; uniform mat4 rM; varying vec3 w, nv; varying float dp, br, back;
      void main(){ vec3 e = cameraPosition - w; float dist = length(e); e /= dist; vec2 p = vec2(w.x, -w.z), pf = p + vec2(w.y * .5, w.y * 1.35); float far = 1. / (1. + dist * .022);
        vec4 a = texture2D(tile, p * .043 + t * vec2(.006, -.014)), b = texture2D(tile, p.yx * .101 + t * vec2(-.017, .009)), c = texture2D(tile, p * .31 + t * vec2(.021, -.03)), g = texture2D(tile, mat2(.83, .56, -.56, .83) * p * vec2(.74, .98) + t * vec2(-.05, .06));
        vec2 r = (a.xy * 2. - 1.) * .75 + (b.xy * 2. - 1.) * .6 + (c.xy * 2. - 1.) * .5 * far + (g.xy * 2. - 1.) * .34 * far * far; r *= .42 * mix(.45, 1., far) * smoothstep(-.05, .8, dp); vec3 N = normalize(normalize(nv) + vec3(r.x, 0., -r.y)); vec3 col; float alpha;
        if (under > .5) { float up = abs(e.y) + r.x * .22; float win = smoothstep(.52, .74, up); vec3 R = refract(-e, -N, 1.33); col = mix(deepC * 1.15 + shallow * .12, skyBase(normalize(vec3(-e.x, abs(e.y) + .15, -e.z))) * vec3(.62, .9, .92), win); col += glow * pow(max(dot(normalize(-e + vec3(r.x, 0., r.y) * .5), sunDir), 0.), 24.) * .9 * win; alpha = .97; }
        else {
          float nv0 = max(dot(N, e), 0.), F = .02 + .98 * pow(1. - nv0, 5.); F = min(F, .92); vec3 R = reflect(-e, N); R.y = abs(R.y) + .1 * (1. - nv0); R = normalize(R); vec3 rc = skyBase(R); if (rOn > .01) { vec4 rp = rM * vec4(w.x, rY, w.z, 1.); vec2 q = rp.xy / rp.w + vec2(N.x, N.z) * vec2(.16, .2) * smoothstep(0., 3., dist); rc = mix(rc, texture2D(rT, clamp(q, .003, .997)).rgb, rOn); }
          float path = max(dp, 0.) * mix(1., 1. / max(e.y, .06), .55); vec3 T = exp(-path * vec3(.62, .2, .24)); vec3 body = mix(shallow, deepC, 1. - exp(-max(dp, 0.) * .2)); body *= .82 + .25 * max(dot(N, sunDir), 0.);
          float thin = clamp(br * 1.15, 0., 1.) * smoothstep(1.2, -1.2, back); vec3 glass = mix(deepC * 1.25 + shallow * .1, shallow * vec3(.62, .84, .74), smoothstep(.45, 1.02, br)); body = mix(body, glass, thin * .8); body += shallow * vec3(.5, .8, .6) * thin * smoothstep(.6, 1., br) * power * (.12 + .5 * pow(max(dot(-e, sunDir), 0.), 2.));
          float streak = .45, rag = .5; if (br > .05) { float ld = clamp(log2(dist * .09), 0., 5.); streak = textureLod(tile, vec2(p.x * .3 + w.y * .05, w.y * .05 + t * .05), ld).a; rag = textureLod(tile, vec2(p.x * .15 + t * .01, w.y * .2 + t * .05), ld).a * .55 + textureLod(tile, vec2(p.x * .46 - t * .015, w.y * .55 + t * .09), ld + .6).a * .45; }
          body *= 1. + (streak - .45) * thin * .75 + (r.x - r.y) * 1.1; float opq = 1. - dot(T, vec3(.2, .45, .35)); opq = max(opq, thin * .85); opq *= mix(.34, 1., smoothstep(.5, 2.4, distance(p, me.xy)) + me.z);
          vec2 fx = dFdx(pf), fy = dFdy(pf); float fl = log2(max(1e-4, sqrt(max(dot(fx, fx), dot(fy, fy))) * 512.)) - .6, lace = .5;
          float edge = smoothstep(.24, .0, dp), band = 0.; { float q = dp * 2.1 + t * .42 + sin(p.x * .11) * .8 + a.x * 1.4; band = pow(.5 + .5 * sin(q * 2.2), 5.) * smoothstep(1.9, .25, dp) * .62; }
          float amt = max(edge * .78, band); float top = smoothstep(.58, 1.04, br + (rag - .5) * .42) * 1.25, face = smoothstep(.3, .9, br) * smoothstep(.3, -1.1, back) * .3 * smoothstep(.42, .7, streak), wake = smoothstep(9., .5, back) * step(0., back) * wk * .62 * smoothstep(4.5, .5, dp); amt = max(amt, max(top * 1.15, max(face, wake))); amt = max(amt, smoothstep(.74, .95, a.w * .5 + b.w * .5) * .22 * smoothstep(3., 9., dp) * far);
          if (amt > .01) lace = textureLod(tile, pf * .19 + vec2(t * .012, sin(t * .36) * .03), fl - 2.4).a * .6 + textureLod(tile, pf * .47 - vec2(t * .008, 0.), fl - 1.09).a * .4; // кружево считаем только там, где есть пена
          float f = smoothstep(1. - amt, 1.3 - amt, lace + .06) * smoothstep(0., .12, amt); f *= mix(.55, 1., far) * mix(.18, 1., smoothstep(.35, 1.7, distance(p, me.xy)) + me.z);
          float A = 1. - (1. - opq) * (1. - F); col = (body * opq * (1. - F) + rc * F) / max(A, .001); vec3 H = normalize(e + sunDir), Ns = normalize(N + vec3(g.x + c.x - 1., 0., 1. - g.y - c.y) * .3 * far); float sp = pow(max(dot(Ns, H), 0.), mix(900., 150., 1. - far)); vec3 gl = glow * sp * 9. * power * (.25 + .75 * smoothstep(.0, .25, sunDir.y + .1)); gl *= smoothstep(-.02, .5, dp); col += gl; A = clamp(A + dot(gl, vec3(.3)), 0., 1.);
          vec3 fm = foamC * (.62 + .3 * lace + .16 * g.a + .2 * max(dot(Ns, sunDir), 0.)) * mix(1., .78 + .3 * rag, thin); col = mix(col, fm, f); alpha = max(A, f * .94) * smoothstep(-.012, .05, dp); }
        float fg = 1. - exp(-pow(fogK * dist, 2.)); vec3 hz = fogC; if (under < .5 && fg > .01) hz = mix(fogC, skyBase(normalize(vec3(-e.x, .012, -e.z))), .75); col = mix(col, hz, fg); alpha = mix(alpha, 1., fg * step(.05, dp)); gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
}
