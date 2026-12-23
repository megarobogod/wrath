// Sparks, smoke, tracers, shock rings and flying debris.
import * as THREE from 'three';
import { pixelTexture, retro, rand } from './retro.js';

const rnd = (s) => (Math.random() - 0.5) * 2 * s;
const v = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);

export const SCALE = { uScale: { value: 300 } }; // set from the picture height

class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.next = 0;
    this.p = Array.from({ length: max }, () => ({ life: 0 }));
    const g = this.geo = new THREE.BufferGeometry();
    for (const [name, n] of [['position', 3], ['color', 3], ['size', 1], ['alpha', 1]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(max * n), n));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: SCALE,
      vertexShader: `uniform float uScale; attribute float size, alpha; attribute vec3 color; varying vec4 vC;
        void main(){ vC = vec4(color, alpha); vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(max(1.0, size * uScale / -mv.z), ${additive ? '6.0' : '9.0'}); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ // hard squares that blink out in a checker pattern instead of fading
          if (vC.a < 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard;
          if (vC.a < 0.02) discard; gl_FragColor = vec4(vC.rgb, 1.0); }`,
    }));
    points.frustumCulled = false;
    scene.add(points);
  }
  emit(p, vel, col, size, life, grav = 0, alpha = 1) {
    const i = this.next; this.next = (i + 1) % this.max;
    const q = this.p[i], a = this.geo.attributes;
    q.x = p.x; q.y = p.y; q.z = p.z; q.vx = vel.x; q.vy = vel.y; q.vz = vel.z;
    q.life = q.max = life; q.grav = grav; q.a = alpha;
    a.color.setXYZ(i, col[0], col[1], col[2]); a.size.setX(i, size);
  }
  update(dt, floor) {
    const a = this.geo.attributes, drag = Math.exp(-dt * 1.8);
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i];
      if (q.life <= 0) { a.alpha.setX(i, 0); continue; }
      q.life -= dt; q.vy -= q.grav * dt; q.vx *= drag; q.vz *= drag;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < floor + 0.03 && q.y > floor - 0.5 && q.grav > 0) { q.y = floor + 0.03; q.vy *= -0.4; }
      a.position.setXYZ(i, q.x, q.y, q.z);
      a.alpha.setX(i, Math.max(0, q.life / q.max) * q.a);
    }
    for (const k in a) a[k].needsUpdate = true;
  }
}

export const COL = { spark: [4, 2, 0.7], hot: [5, 3.6, 2], red: [4, 0.5, 0.2], cold: [1, 2.6, 3.4], dust: [0.22, 0.17, 0.16], blood: [0.62, 0.006, 0.006], gore: [0.26, 0, 0.004], mist: [0.4, 0.01, 0.01] };
const DEBRIS = 320, SPLATS = 420;

export class FX {
  constructor(scene, arena) {
    this.arena = arena;
    this.glow = new Particles(scene, 1400, true);
    this.smoke = new Particles(scene, 1100, false);
    this.makeSplats(scene);
    // tracers
    this.nT = 40; this.tNext = 0; this.tLife = new Float32Array(this.nT);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.nT * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.nT * 6), 3));
    this.tracers = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracers.frustumCulled = false;
    scene.add(this.tracers);
    // shock rings
    this.rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.7), transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.life = 0; scene.add(m); return m;
    });
    // chunks of machine
    this.debris = Array.from({ length: DEBRIS }, () => ({ life: 0 }));
    this.dNext = 0;
    this.dMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), retro(0xffffff), DEBRIS);
    this.dMesh.frustumCulled = false; this.dMesh.castShadow = true;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < DEBRIS; i++) { this.dMesh.setMatrixAt(i, zero); this.dMesh.setColorAt(i, new THREE.Color(1, 1, 1)); }
    scene.add(this.dMesh);
    this.o = new THREE.Object3D();
  }
  tracer(a, b) {
    const i = this.tNext; this.tNext = (i + 1) % this.nT;
    const s = a.clone().lerp(b, Math.min(0.4, 1 / Math.max(1, a.distanceTo(b))));
    const p = this.tracers.geometry.attributes.position;
    p.setXYZ(i * 2, s.x, s.y, s.z); p.setXYZ(i * 2 + 1, b.x, b.y, b.z);
    this.tLife[i] = 0.07;
  }
  // sparks flying mostly along `dir`
  sparks(p, dir, n, speed, col = COL.spark, size = 0.045) {
    for (let i = 0; i < n; i++) {
      const k = speed * (0.3 + Math.random());
      this.glow.emit(p, v.set(dir.x * k + rnd(speed * 0.5), dir.y * k + rnd(speed * 0.5) + 1, dir.z * k + rnd(speed * 0.5)), col, size * (0.6 + Math.random()), 0.15 + Math.random() * 0.4, 14);
    }
  }
  puff(p, n, size, col = COL.dust, speed = 1.5) {
    for (let i = 0; i < n; i++) this.smoke.emit(p, v.set(rnd(speed), rnd(speed) * 0.5 + 0.4, rnd(speed)), col, size * (0.6 + Math.random() * 0.8), 0.4 + Math.random() * 0.7, 0, 0.45);
  }
  // blood flying mostly along `dir`
  blood(p, dir, n, speed = 5) {
    for (let i = 0; i < n; i++) {
      const k = speed * Math.random() * 1.3;
      this.smoke.emit(p, v.set(dir.x * k + rnd(3.2), dir.y * k + rnd(3) + 2.2, dir.z * k + rnd(3.2)), Math.random() < 0.7 ? COL.blood : COL.gore, 0.05 + Math.random() * 0.11, 0.7 + Math.random() * 0.7, 15);
    }
  }
  // stains that stay on whatever the blood reaches; the oldest are reused
  makeSplats(scene) {
    const S = 32, dots = Array.from({ length: 26 }, () => { const a = rand() * 6.28, d = rand() * 13; return [16 + Math.cos(a) * d, 16 + Math.sin(a) * d, d < 5 ? 5.5 : 1 + rand() * 2.4]; });
    const inside = (x, y, grow = 0) => dots.some(([a, b, r]) => (x - a) ** 2 + (y - b) ** 2 < (r + grow) ** 2);
    const map = pixelTexture(S, [150, 6, 6], (x, y) => (inside(x, y, -1.2) ? (rand() < 0.15 ? 1.3 : 1) : 0.62), (x, y) => (inside(x, y) ? 255 : 0));
    map.generateMipmaps = false; map.minFilter = THREE.NearestFilter;
    const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.splats = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, SPLATS);
    this.splats.frustumCulled = false; this.splats.receiveShadow = true; this.sNext = 0;
    this.clearSplats(); scene.add(this.splats);
  }
  clearSplats() { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SPLATS; i++) this.splats.setMatrixAt(i, z); this.splats.instanceMatrix.needsUpdate = true; }
  splatter(p, dir, n, size) {
    const d = new THREE.Vector3(), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      d.set(dir.x + rnd(0.9), dir.y * 0.8 - 0.35 + rnd(0.6), dir.z + rnd(0.9)).normalize();
      const h = this.arena.raycast(p, d, 9);
      if (!h || (h.box && h.box.moves)) continue; // not on doors: they slide away
      o.position.copy(p).addScaledVector(d, h.dist);
      let s = size * (0.4 + Math.random() * 0.8) * (1 - h.dist / 16);
      if (h.box) { // shrink to fit, so stains don't hang off edges
        const q = o.position, k = h.box, m = h.normal;
        const room = Math.min(m.x ? 99 : Math.min(q.x - k.x0, k.x1 - q.x), m.y ? 99 : Math.min(q.y - k.y0, k.y1 - q.y), m.z ? 99 : Math.min(q.z - k.z0, k.z1 - q.z));
        s = Math.min(s, room * 2);
        if (s < 0.15) continue;
      }
      o.position.addScaledVector(h.normal, 0.006 + (this.sNext % 12) * 0.0008);
      o.lookAt(v.copy(o.position).add(h.normal)); o.rotateZ(Math.random() * 6.28); o.scale.setScalar(s); o.updateMatrix();
      this.splats.setMatrixAt(this.sNext, o.matrix); this.sNext = (this.sNext + 1) % SPLATS;
    }
    this.splats.instanceMatrix.needsUpdate = true;
  }
  ring(p, dir, size) {
    const m = this.rings.reduce((a, b) => (a.life < b.life ? a : b));
    m.position.copy(p); m.lookAt(v.copy(p).add(dir)); m.life = m.max = 0.22; m.size = size; m.visible = true;
  }
  chunk(p, vel, w, h, d, colour) {
    const i = this.dNext; this.dNext = (i + 1) % DEBRIS;
    const q = this.debris[i];
    q.p = p.clone(); q.v = vel.clone(); q.s = [w, h, d]; q.life = 5 + Math.random() * 4;
    const under = this.arena.raycast(p, DOWN, 30); q.floor = under ? p.y - under.dist : -Infinity;
    q.r = new THREE.Euler(rnd(3), rnd(3), rnd(3)); q.w = [rnd(14), rnd(14), rnd(14)]; q.still = false;
    this.dMesh.setColorAt(i, colour); this.dMesh.instanceColor.needsUpdate = true;
  }
  // `floor` is the height of the ground he is on, for sparks and drops to bounce on
  update(dt, floor = 0) {
    this.glow.update(dt, floor); this.smoke.update(dt, floor);
    const c = this.tracers.geometry.attributes.color;
    for (let i = 0; i < this.nT; i++) {
      this.tLife[i] -= dt;
      const k = Math.max(0, this.tLife[i] / 0.07);
      c.setXYZ(i * 2, 0.6 * k, 0.4 * k, 0.2 * k); c.setXYZ(i * 2 + 1, 2.4 * k, 1.7 * k, 0.8 * k);
    }
    c.needsUpdate = true; this.tracers.geometry.attributes.position.needsUpdate = true;
    for (const m of this.rings) {
      if (m.life <= 0) continue;
      m.life -= dt;
      const k = 1 - Math.max(0, m.life / m.max);
      m.scale.setScalar(m.size * (0.15 + 0.85 * Math.sqrt(k))); m.material.opacity = 1 - k; m.visible = m.life > 0;
    }
    for (let i = 0; i < DEBRIS; i++) {
      const q = this.debris[i];
      if (q.life <= 0) continue;
      q.life -= dt;
      const rest = Math.min(...q.s) / 2;
      if (!q.still) {
        q.v.y -= 20 * dt;
        q.p.addScaledVector(q.v, dt);
        for (const k of this.arena.boxes) {
          if (!k.on || q.p.x < k.x0 || q.p.x > k.x1 || q.p.z < k.z0 || q.p.z > k.z1 || q.p.y < k.y0 || q.p.y > k.y1) continue;
          q.p.addScaledVector(q.v, -dt); q.v.multiplyScalar(-0.35); break;
        }
        q.r.x += q.w[0] * dt; q.r.y += q.w[1] * dt; q.r.z += q.w[2] * dt;
        if (q.p.y < q.floor + rest && q.p.y > q.floor - 1) {
          q.p.y = q.floor + rest; q.v.y *= -0.35; q.v.x *= 0.65; q.v.z *= 0.65; q.w = q.w.map((a) => a * 0.5);
          if (q.v.length() < 0.6) { q.still = true; q.r.x = 0; q.r.z = 0; }
        }
      }
      const s = q.life <= 0 ? 0 : Math.min(1, q.life);
      this.o.position.copy(q.p); this.o.rotation.copy(q.r); this.o.scale.set(q.s[0] * s, q.s[1] * s, q.s[2] * s);
      this.o.updateMatrix(); this.dMesh.setMatrixAt(i, this.o.matrix);
      if (q.life <= 0) q.still = false;
    }
    this.dMesh.instanceMatrix.needsUpdate = true;
  }
}
