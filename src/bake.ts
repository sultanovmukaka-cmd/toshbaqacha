// Текстуры, которые один раз при загрузке считает видеокарта. Файлов нет, повторяются без швов.
import * as THREE from 'three';

export const NOISE = `
  uint ih(uvec2 q){ q = q * 1664525u + 1013904223u; q.x += q.y * 1664525u; q.y += q.x * 1664525u; q ^= q >> 16u; q.x += q.y * 1664525u; return q.x ^ (q.x >> 16u); }
  float h1(vec2 p){ return float(ih(uvec2(ivec2(p) + 9000)) & 65535u) / 65535.; }
  vec2 h2(vec2 p){ return vec2(h1(p), h1(p + 517.)); }
  float pn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(mod(i,n)), h1(mod(i+vec2(1,0),n)), f.x), mix(h1(mod(i+vec2(0,1),n)), h1(mod(i+vec2(1,1),n)), f.x), f.y); }
  float fbm(vec2 u, float n, int o){ float a = 0., k = .5, s = 0.; for (int i = 0; i < o; i++) { a += pn(u * n + float(i) * n, n) * k; s += k; k *= .5; n *= 2.; } return a / s; }
  /* клетки: расстояние до границы, номер клетки, расстояние до центра */
  vec3 vor(vec2 u, float n, float j){ vec2 p = u * n, i = floor(p), f = fract(p), mr = vec2(0.), mc = vec2(0.); float md = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, n), r = g + .5 + (h2(c) - .5) * j - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mc = c; } } float e = 9.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = vec2(x, y), r = g + .5 + (h2(mod(i + g, n)) - .5) * j - f; if (dot(r - mr, r - mr) > 1e-5) e = min(e, dot(.5 * (r + mr), normalize(r - mr))); } return vec3(e, h1(mc + 77.), sqrt(md)); }
`;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; scene.add(quad);
/** body: тело функции vec4 tile(vec2 u). */
export function bake(r: THREE.WebGLRenderer, size: number, code: string, aniso = 4): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso });
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; precision highp int; varying vec2 vU; ${NOISE} ${code} void main(){ gl_FragColor = tile(vU); }` });
  quad.material = m; const old = r.getRenderTarget(); r.setRenderTarget(rt); r.render(scene, cam); r.setRenderTarget(old); m.dispose(); return rt.texture;
}
let shared: { water: THREE.Texture; cloud: THREE.Texture } | null = null;
/** water: нормаль xy, солнечная сетка на дне, кружево пены. cloud: облака, мелкие клочья. */
export function commonTiles(r: THREE.WebGLRenderer) {
  return (shared ??= {
    water: bake(r, 512, `float H(vec2 u){ vec2 w = u + .035 * vec2(fbm(u, 4., 3), fbm(u + .37, 4., 3)); float a = 1. - abs(fbm(w, 5., 4) - .5) * 2.; return a * .6 + fbm(w + .2, 9., 4) * .5; }
      vec4 tile(vec2 u){ float e = 1. / 512.; vec2 n = vec2(H(u - vec2(e, 0.)) - H(u + vec2(e, 0.)), H(u - vec2(0., e)) - H(u + vec2(0., e))) * 14.; n /= sqrt(1. + dot(n, n)); vec2 w = u + .05 * vec2(fbm(u, 3., 3), fbm(u + .5, 3., 3));
        float c = pow(1. - clamp(vor(w, 6., .9).x * 1.9, 0., 1.), 5.) + .5 * pow(1. - clamp(vor(w + .3, 11., .9).x * 2., 0., 1.), 5.); vec2 q = u + .03 * vec2(fbm(u, 8., 3), fbm(u + .3, 8., 3)); float f = max(1. - vor(q, 9., 1.).x * 3.2, (1. - vor(q + .4, 22., 1.).x * 2.8) * .85); f = clamp(f, 0., 1.) * (.55 + .45 * fbm(u, 16., 3)) + .35 * fbm(u + .1, 6., 4); return vec4(n * .5 + .5, clamp(c, 0., 1.), clamp(f, 0., 1.)); }`, 4),
    cloud: bake(r, 1024, `vec4 tile(vec2 u){ vec2 w = u + .06 * vec2(fbm(u, 3., 4), fbm(u + .41, 3., 4)); float a = fbm(w, 4., 7), b = 1. - vor(w + .02 * fbm(u, 12., 3), 9., 1.).z, d = fbm(u + .13, 24., 4); return vec4(a * .75 + b * .3, d, fbm(u * vec2(1., 1.) + .7, 2., 5), 1.); }`, 4),
  });
}
