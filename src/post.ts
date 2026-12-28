// Высокая графика: затенение в щелях и под предметами (Ambient Occlusion) по глубине кадра, затем цветокоррекция.
import * as THREE from 'three';
import { GRADE } from './sky.ts';

const VS = 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
export class Post {
  private main: THREE.WebGLRenderTarget; private half: THREE.WebGLRenderTarget; private ao: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.Camera(); private size = new THREE.Vector2();
  constructor() {
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.half = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const depth = `uniform sampler2D tD; uniform float n, f; float Z(vec2 p){ float d = texture2D(tD, p).x; return n * f / (f - d * (f - n)); }`;
    this.ao = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: this.main.depthTexture }, n: { value: 0.1 }, f: { value: 1100 }, k: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: `${depth} uniform vec2 k, px; varying vec2 u; vec3 P(vec2 p){ float z = Z(p); return vec3((p * 2. - 1.) * k * z, -z); }
      void main(){ vec3 p = P(u); float z = -p.z; if (z > 70.) { gl_FragColor = vec4(1.); return; } vec3 r = P(u + vec2(px.x, 0.)) - p, l = p - P(u - vec2(px.x, 0.)), t = P(u + vec2(0., px.y)) - p, b = p - P(u - vec2(0., px.y)); vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, s = 0.; const float R = .75; for (int i = 0; i < 14; i++) { float q = (float(i) + .5) / 14.; a += 2.39996; vec2 o = vec2(cos(a), sin(a)) * q * R / (k * 2. * z); o = clamp(o, -.18, .18); vec3 v = P(u + o) - p; float d = length(v); s += max(0., dot(v / max(d, 1e-4), N) - .12) * smoothstep(R * 1.6, R * .3, d); }
        gl_FragColor = vec4(vec3(mix(1. - clamp(s / 14. * 2.1, 0., .78), 1., smoothstep(35., 70., z))), 1.); }` });
    this.out = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tC: { value: this.main.texture }, tA: { value: this.half.texture }, tD: { value: this.main.depthTexture }, n: { value: 0.1 }, f: { value: 1100 }, px: { value: new THREE.Vector2() }, expo: { value: 1 } }, vertexShader: VS, fragmentShader: `${depth} ${GRADE} uniform sampler2D tC, tA; uniform vec2 px; uniform float expo; varying vec2 u;
      void main(){ float z = Z(u), s = 0., w = 0.; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 p = u + (vec2(x, y) - .5) * px * 2.; float k = exp(-abs(Z(p) - z) * 6. / max(1., z * .25)); s += texture2D(tA, p).r * k; w += k; } float a = w > 0. ? s / w : 1.; vec3 c = texture2D(tC, u).rgb; float l = dot(c, vec3(.3, .6, .1)); c *= mix(a, 1., smoothstep(.55, 1.6, l) * .7) ; vec2 v = u - .5; c *= 1. - dot(v, v) * .22; gl_FragColor = vec4(grade(c * expo), 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.out); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const s = r.getDrawingBufferSize(this.size); if (this.main.width !== s.x || this.main.height !== s.y) { this.main.setSize(s.x, s.y); this.half.setSize(Math.ceil(s.x / 2), Math.ceil(s.y / 2)); }
    const h = Math.tan((cam.fov * Math.PI) / 360), A = this.ao.uniforms, O = this.out.uniforms; A.k!.value.set(h * cam.aspect, h); A.px!.value.set(1 / s.x, 1 / s.y); O.px!.value.set(1 / s.x, 1 / s.y); A.n!.value = O.n!.value = cam.near; A.f!.value = O.f!.value = cam.far; O.expo!.value = r.toneMappingExposure;
    const info = r.info.autoReset; r.setRenderTarget(this.main); r.render(scene, cam); r.info.autoReset = false; this.quad.material = this.ao; r.setRenderTarget(this.half); r.render(this.scene, this.cam); this.quad.material = this.out; r.setRenderTarget(null); r.render(this.scene, this.cam); r.info.autoReset = info;
  }
}
