// Планарные отражения: сцена рисуется ещё раз камерой, отражённой в плоскости воды. На мокром песке плоскость поднимается до песка перед игроком.
// В отражение попадает только слой 1: небо, предметы, животные. Песок и дно туда не идут.
import * as THREE from 'three';
import type { Mirror } from './ground.ts';

export const REFLECT = 1;
export const reflects = (o: THREE.Object3D) => { o.traverse((q) => q.layers.enable(REFLECT)); return o; };
export class Planar {
  uniforms: Mirror; private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); private cam = new THREE.PerspectiveCamera(); private flip = new THREE.Matrix4(); private local = new THREE.Matrix4().makeScale(1, -1, 1); private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); private size = new THREE.Vector2(); private scale: number;
  constructor(scale: number) { this.scale = scale; this.uniforms = { rT: { value: this.rt.texture }, rM: { value: new THREE.Matrix4() }, rOn: { value: 0 }, rY: { value: 0 } }; this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; this.cam.layers.set(REFLECT); }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, y: number) {
    this.uniforms.rY.value = y; this.flip.makeScale(1, -1, 1).setPosition(0, 2 * y, 0); r.getDrawingBufferSize(this.size).multiplyScalar(this.scale).ceil(); if (this.rt.width !== this.size.x || this.rt.height !== this.size.y) this.rt.setSize(this.size.x, this.size.y);
    cam.updateMatrixWorld(); const v = this.cam, P = v.projectionMatrix; v.matrixWorld.copy(this.flip).multiply(cam.matrixWorld).multiply(this.local); v.matrixWorldInverse.copy(v.matrixWorld).invert(); P.copy(cam.projectionMatrix);
    this.uniforms.rM.value.copy(this.bias).multiply(P).multiply(v.matrixWorldInverse);
    // Косая ближняя плоскость: всё, что ниже воды, отсекается.
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.25 - y).applyMatrix4(v.matrixWorldInverse), c = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant), e = P.elements; const q = new THREE.Vector4((Math.sign(c.x) + e[8]!) / e[0]!, (Math.sign(c.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; v.projectionMatrixInverse.copy(P).invert();
    const old = r.getRenderTarget(), on = this.uniforms.rOn.value; this.uniforms.rOn.value = 0; this.uniforms.rT.value = null; r.setRenderTarget(this.rt); r.clear(); r.render(scene, v); r.setRenderTarget(old); this.uniforms.rT.value = this.rt.texture; this.uniforms.rOn.value = on;
  }
  dispose() { this.rt.dispose(); }
}
