// The arena: one flat floor at the bottom of an enormous shaft, plus the
// collision, raycasts and "is the way clear" checks everything else uses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { audio } from './audio.js';
import { rand, blotches, pixelTexture } from './retro.js';

// ---------- tuning ----------
export const HALF = 28;        // the floor runs from -HALF to +HALF both ways (metres)
const WALL_H = 12;
const DOOR_W = 4, DOOR_H = 4.2;
const NICHE = 3.4;             // depth of the space behind each door
const STEP = 0.35;             // how high a ledge you walk straight up

// ---------------------------------------------------------------- textures
// 128 pixels cover 4 metres. Colours are strong and grimy on purpose.
const N = 128, RUST = [104, 66, 48], big = blotches(N, 5), fine = blotches(N, 17);
const grit = () => (rand() - 0.5) * 0.16;
const floorTex = () => pixelTexture(N, [92, 98, 116], (x, y) => {
  const u = x % 64, v = y % 64;
  if (u < 2 || v < 2) return 0.28;
  if (u === 2 || v === 2) return 1.25;
  if (u > 61 || v > 61) return 0.6;
  if ((u === 7 || u === 57) && (v === 7 || v === 57)) return 0.3;
  const tread = u > 11 && u < 53 && v > 11 && v < 53 && ((u + v) % 8 < 2) !== ((u - v + 64) % 8 < 2) && ((u >> 2) + (v >> 2)) % 2;
  const b = 0.62 + big(x, y) * 0.35 + grit() + (tread ? 0.2 : 0);
  return big(x, y) * 0.6 + fine(x, y) * 0.5 > 0.84 ? [b * 0.9, RUST] : b;
});
const drips = Array.from({ length: N }, () => (rand() < 0.3 ? rand() * 70 : 0));
const wallTex = () => pixelTexture(N, [104, 104, 124], (x, y) => {
  const u = x % 64, v = y % 128;
  if (u < 2 || v < 3) return 0.25;
  if (u === 2 || v === 3) return 1.2;
  if (v > 60 && v < 68) return v === 61 ? 1.2 : v === 67 ? 0.3 : 0.75 + grit(); // a steel band
  if (v > 76 && v < 118 && u > 9 && u < 57) { // a sunken vent with angled slats
    if (u < 12 || v < 79) return 0.22; if (u > 54 || v > 115) return 1.15;
    const r = v % 9; return r < 3 ? 0.18 : r === 3 ? 1.1 : 0.78 - r * 0.045 + grit() * 0.6;
  }
  if ((u === 8 || u === 57) && (v === 10 || v === 54)) return 0.3;
  const b = 0.62 + big(x, y) * 0.35 + grit();
  if (v - 3 < drips[x]) return [b * 0.7, RUST];
  return b;
});
const metalTex = () => pixelTexture(64, [96, 92, 108], (x, y) => {
  if (x < 2 || y < 2) return 1.15;
  if (x > 61 || y > 61) return 0.3;
  if (x === 7 || x === 56 || y === 7 || y === 56) return 0.4;
  if (y > 27 && y < 37) return (x + y) % 16 < 8 ? [1, [214, 142, 22]] : 0.22; // hazard stripe
  return 0.66 + big(x * 2, y * 2) * 0.35 + grit();
});
const doorTex = () => pixelTexture(64, [150, 44, 34], (x, y) => {
  if (x < 2 || x > 61 || y < 2 || y > 61) return 0.3;
  if (x === 31 || x === 32) return 0.12;
  if (y % 12 < 2) return 0.45; if (y % 12 === 2) return 1.3;
  if (y > 50) return (x + y) % 16 < 8 ? [1, [214, 142, 22]] : 0.2;
  return 0.7 + big(x * 2, y * 2) * 0.35 + grit();
});

// a box whose texture tiles by real size instead of stretching
export function tiledBox(w, h, d, tile) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < 24; i++) {
    const [a, b] = dims[i >> 2];
    uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile);
  }
  return geo;
}

export class Arena {
  constructor(scene) {
    this.scene = scene;
    this.boxes = [];
    this.doors = [];
    const flat = (map) => new THREE.MeshLambertMaterial({ map });
    this.mat = {
      floor: flat(floorTex()), wall: flat(wallTex()), dark: flat(metalTex()), door: flat(doorTex()),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.4) }),
    };
    this.buildFloor();
    this.buildWalls();
    this.buildCover();
    this.buildShaft();
    this.buildLights();
  }

  // a solid, visible block standing on y
  block(x, y, z, w, h, d, mat, tile = 4, solid = true) {
    const m = new THREE.Mesh(tiledBox(w, h, d, tile), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    const box = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, on: true, mesh: m };
    if (solid) this.boxes.push(box);
    return box;
  }

  buildFloor() {
    const size = HALF * 2 + NICHE * 2 + 4;
    const geo = new THREE.PlaneGeometry(size, size);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size / 4, uv.getY(i) * size / 4);
    const m = new THREE.Mesh(geo, this.mat.floor);
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    this.scene.add(m);
  }

  // four walls, each with a door in it
  buildWalls() {
    const T = 2; // wall thickness
    const offsets = [8, -8, 8, -8];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      // n points into the arena, s runs along the wall
      const n = { x: Math.round(Math.sin(a)), z: Math.round(Math.cos(a)) };
      const s = { x: n.z, z: -n.x };
      const at = (along, out) => ({ x: s.x * along - n.x * out, z: s.z * along - n.z * out });
      const put = (along, out, y, len, h, deep, mat, tile, solid) => {
        const p = at(along, out);
        return this.block(p.x, y, p.z, Math.abs(s.x) * len + Math.abs(n.x) * deep, h, Math.abs(s.z) * len + Math.abs(n.z) * deep, mat, tile, solid);
      };
      const o = offsets[i], L = HALF + T;
      const mid = HALF + T / 2;
      const left = o - DOOR_W / 2 + L, right = L - o - DOOR_W / 2;
      put(-L + left / 2, mid, 0, left, WALL_H, T, this.mat.wall);
      put(L - right / 2, mid, 0, right, WALL_H, T, this.mat.wall);
      put(o, mid, DOOR_H, DOOR_W, WALL_H - DOOR_H, T, this.mat.wall);
      // the space behind the door
      const back = HALF + T + NICHE;
      put(o - DOOR_W / 2 - 0.3, HALF + T + NICHE / 2, 0, 0.6, DOOR_H + 0.5, NICHE, this.mat.dark);
      put(o + DOOR_W / 2 + 0.3, HALF + T + NICHE / 2, 0, 0.6, DOOR_H + 0.5, NICHE, this.mat.dark);
      put(o, back + 0.3, 0, DOOR_W + 1.2, DOOR_H + 0.5, 0.6, this.mat.dark);
      put(o, HALF + T + NICHE / 2, DOOR_H, DOOR_W, 0.5, NICHE, this.mat.dark);
      // the door itself, its frame and its light
      const panel = put(o, HALF + 0.55, 0, DOOR_W, DOOR_H, 0.35, this.mat.door, 4.2);
      panel.moves = true;
      put(o - DOOR_W / 2 - 0.25, HALF - 0.05, 0, 0.5, DOOR_H + 0.5, 0.3, this.mat.dark, 2);
      put(o + DOOR_W / 2 + 0.25, HALF - 0.05, 0, 0.5, DOOR_H + 0.5, 0.3, this.mat.dark, 2);
      put(o, HALF - 0.05, DOOR_H, DOOR_W + 1, 0.5, 0.3, this.mat.dark, 2);
      const lampMat = new THREE.MeshBasicMaterial();
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(s.x) * 2.4 + 0.1, 0.12, Math.abs(s.z) * 2.4 + 0.1), lampMat);
      const lp = at(o, HALF - 0.24);
      lamp.position.set(lp.x, DOOR_H + 0.25, lp.z);
      this.scene.add(lamp);
      const light = new THREE.PointLight(0xff3018, 40, 16, 1.6);
      const lq = at(o, HALF - 1);
      light.position.set(lq.x, DOOR_H + 0.1, lq.z);
      this.scene.add(light);
      this.doors.push({ n, s, front: at(o, HALF - 1), inside: at(o, HALF + T + 1.6), panel, lampMat, light, open: 0, openT: 0, shake: 0 });
      // cold light strips along the wall
      for (const along of [-20, -4, 20]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(s.x) * 5 + 0.08, 0.14, Math.abs(s.z) * 5 + 0.08), this.mat.strip);
        const sp = at(along * (i % 2 ? -1 : 1), HALF - 0.03);
        strip.position.set(sp.x, 7.5, sp.z);
        this.scene.add(strip);
      }
      // a ledge around the top
      put(0, HALF - 0.4, WALL_H - 0.8, HALF * 2, 0.8, 1.2, this.mat.dark, 4, false);
    }
  }

  // The floor is flat. Pillars break sight lines, barriers are for jumping.
  buildCover() {
    for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      this.block(x, 0, z, 3, 46, 3, this.mat.wall);
      this.block(x, 0, z, 3.6, 0.3, 3.6, this.mat.dark, 2);
      for (const y of [6, 20, 34]) this.block(x, y, z, 3.5, 0.6, 3.5, this.mat.dark, 2, false);
    }
    for (const [x, z, w, d] of [[0, -16, 7, 0.9], [0, 16, 7, 0.9], [-19, 1, 0.9, 7], [19, -1, 0.9, 7], [-4, -3, 3.5, 0.9], [5, 4, 0.9, 3.5], [-20, -19, 4, 0.9], [20, 19, 4, 0.9]]) {
      this.block(x, 0, z, w, 1.05, d, this.mat.dark, 1.05);
    }
  }

  // The megastructure going up out of sight. Nothing here can be touched.
  buildShaft() {
    // one window cell is 4 x 4 pixels; most are dark
    const lit = Array.from({ length: 1024 }, () => (rand() < 0.13 ? (rand() < 0.3 ? 2 : 1) : 0));
    const windows = pixelTexture(N, [255, 150, 60], (x, y) => {
      const k = lit[(y >> 2) * 32 + (x >> 2)];
      return !k || x % 4 > 1 || y % 4 > 1 ? 0 : k === 2 ? [1, [255, 40, 24]] : 0.9;
    });
    const hull = pixelTexture(N, [104, 60, 70], (x, y) => (x % 32 < 1 || y % 16 < 1 ? 0.3 : y % 16 === 1 ? 1.1 : 0.5 + big(x, y) * 0.5 + grit()));
    const mat = new THREE.MeshLambertMaterial({ map: hull, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 1.5 });
    const parts = [];
    const add = (x, y, z, w, h, d) => { const g = tiledBox(w, h, d, 26); g.translate(x, y + h / 2, z); parts.push(g); };
    for (let ring = 0; ring < 3; ring++) {
      const n = 16 + ring * 6, r = 58 + ring * 44;
      for (let i = 0; i < n; i++) {
        const a = (i + rand() * 0.5) / n * Math.PI * 2;
        const w = 14 + rand() * 20;
        add(Math.cos(a) * r, -10, Math.sin(a) * r, w, 110 + ring * 130 + rand() * 130, 14 + rand() * 20);
      }
    }
    // bridges crossing the shaft overhead
    for (let i = 0; i < 13; i++) {
      const y = 62 + i * 26 + rand() * 10, off = (rand() - 0.5) * 60, w = 5 + rand() * 9;
      if (i % 2) add(off, y, 0, w, 4 + rand() * 5, 260); else add(0, y, off, 260, 4 + rand() * 5, w);
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(parts), mat));
    // the far-off light he is climbing towards
    const top = new THREE.Mesh(new THREE.CircleGeometry(70, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.5), fog: false }));
    top.position.y = 520; top.rotation.x = Math.PI / 2;
    this.scene.add(top);
  }

  buildLights() {
    this.scene.background = new THREE.Color(0x4a0c0a);
    this.scene.fog = new THREE.FogExp2(0x4a100c, 0.0062);
    this.scene.add(new THREE.HemisphereLight(0xffc8b4, 0x4a4470, 2.0));
    const sun = new THREE.DirectionalLight(0xffe6c8, 3.4);
    sun.position.set(14, 60, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera;
    c.left = c.bottom = -36; c.right = c.top = 36; c.near = 5; c.far = 90;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
  }

  // Doors stay open for a few seconds, and never shut on somebody.
  openDoor(d) { if (d.openT <= 0) audio.door(d.front); d.openT = 3; }
  update(dt, bodies) {
    for (const d of this.doors) {
      const cx = d.panel.x0 + d.panel.x1, cz = d.panel.z0 + d.panel.z1;
      const busy = bodies.some((b) => {
        const out = -((b.pos.x - d.front.x) * d.n.x + (b.pos.z - d.front.z) * d.n.z);
        return out > 0.6 && Math.hypot(b.pos.x - cx / 2, b.pos.z - cz / 2) < 7;
      });
      d.openT -= dt;
      const goal = d.openT > 0 || (busy && d.open > 0.05) ? 1 : 0;
      d.open += THREE.MathUtils.clamp(goal - d.open, -dt * 3, dt * 3);
      d.panel.on = d.open < 0.4;
      d.shake = Math.max(0, d.shake - dt * 5);
      d.panel.mesh.position.y = DOOR_H / 2 + d.open * (DOOR_H - 0.1);
      d.panel.mesh.position.x = cx / 2 + d.n.x * Math.sin(d.shake * 30) * d.shake * 0.06;
      d.panel.mesh.position.z = cz / 2 + d.n.z * Math.sin(d.shake * 30) * d.shake * 0.06;
      const open = d.open > 0.05;
      d.lampMat.color.setRGB(open ? 2.4 : 2.6, open ? 2.4 : 0.25, open ? 2.2 : 0.1);
      d.light.color.setHex(open ? 0xffe8d0 : 0xff3018);
    }
  }

  // ------------------------------------------------------------- collision
  // Move an upright cylinder { pos, vel, radius, height }. Sets onGround, and
  // `hit` to { nx, nz, speed } if it ran into something this frame.
  moveBody(b, dt, gravity) {
    b.vel.y -= gravity * dt;
    b.hit = null;
    b.onGround = false;
    const n = Math.max(1, Math.ceil(b.vel.length() * dt / 0.2)), h = dt / n;
    for (let i = 0; i < n; i++) {
      b.pos.x += b.vel.x * h;
      b.pos.z += b.vel.z * h;
      for (const k of this.boxes) if (k.on) this.pushOut(b, k);
      b.pos.y += b.vel.y * h;
      let ground = 0;
      for (const k of this.boxes) {
        if (!k.on) continue;
        const cx = Math.max(k.x0, Math.min(b.pos.x, k.x1)) - b.pos.x, cz = Math.max(k.z0, Math.min(b.pos.z, k.z1)) - b.pos.z;
        if (cx * cx + cz * cz >= b.radius * b.radius * 0.8) continue;
        if (k.y1 <= b.pos.y + STEP) ground = Math.max(ground, k.y1);
        else if (b.vel.y > 0 && k.y0 >= b.pos.y + b.height - 0.3 && k.y0 < b.pos.y + b.height) { b.pos.y = k.y0 - b.height; b.vel.y = 0; }
      }
      if (b.vel.y <= 0 && b.pos.y <= ground) { b.pos.y = ground; b.vel.y = 0; b.onGround = true; }
    }
  }
  pushOut(b, k) {
    if (b.pos.y + STEP >= k.y1 || b.pos.y + b.height <= k.y0) return;
    const px = Math.max(k.x0, Math.min(b.pos.x, k.x1)), pz = Math.max(k.z0, Math.min(b.pos.z, k.z1));
    let nx = b.pos.x - px, nz = b.pos.z - pz;
    const d = Math.hypot(nx, nz);
    if (d >= b.radius) return;
    if (d > 1e-5) {
      nx /= d; nz /= d;
      b.pos.x = px + nx * b.radius; b.pos.z = pz + nz * b.radius;
    } else { // centre is inside: leave by the nearest face
      const e = [b.pos.x - k.x0, k.x1 - b.pos.x, b.pos.z - k.z0, k.z1 - b.pos.z];
      const m = e.indexOf(Math.min(...e));
      nx = [-1, 1, 0, 0][m]; nz = [0, 0, -1, 1][m];
      if (m === 0) b.pos.x = k.x0 - b.radius; else if (m === 1) b.pos.x = k.x1 + b.radius;
      else if (m === 2) b.pos.z = k.z0 - b.radius; else b.pos.z = k.z1 + b.radius;
    }
    const into = b.vel.x * nx + b.vel.z * nz;
    if (into < 0) {
      if (!b.hit || -into > b.hit.speed) b.hit = { nx, nz, speed: -into };
      b.vel.x -= nx * into; b.vel.z -= nz * into;
    }
  }

  // The nearest surface along a ray, or null. d must be a unit vector.
  raycast(o, d, max) {
    let best = max, hit = null;       // hit.box is null for the floor
    if (d.y < -1e-6 && o.y / -d.y < best) { best = o.y / -d.y; hit = { axis: 1, s: 1 }; }
    for (const k of this.boxes) {
      if (!k.on) continue;
      let t0 = 0, t1 = best, axis = -1;
      for (let i = 0; i < 3; i++) {
        const [p, v, lo, hi] = i === 0 ? [o.x, d.x, k.x0, k.x1] : i === 1 ? [o.y, d.y, k.y0, k.y1] : [o.z, d.z, k.z0, k.z1];
        if (Math.abs(v) < 1e-8) { if (p < lo || p > hi) { t0 = 1; t1 = 0; break; } continue; }
        const a = (lo - p) / v, b = (hi - p) / v, near = Math.min(a, b);
        if (near > t0) { t0 = near; axis = i; }
        t1 = Math.min(t1, Math.max(a, b));
        if (t0 > t1) break;
      }
      if (t0 > t1 || axis < 0) continue;
      best = t0; hit = { box: k, axis, s: -Math.sign(axis === 0 ? d.x : axis === 1 ? d.y : d.z) };
    }
    if (!hit) return null;
    return { dist: best, box: hit.box || null, normal: new THREE.Vector3(hit.axis === 0 ? hit.s : 0, hit.axis === 1 ? hit.s : 0, hit.axis === 2 ? hit.s : 0) };
  }
  // The nearest flat, tall wall face beside a point, or null. Low cover and
  // corners don't count. `plane` is where the face lies along its normal.
  wallNear(p, range) {
    let best = null;
    for (const k of this.boxes) {
      if (!k.on || k.y0 > p.y + 1.2 || k.y1 < p.y + 1) continue;
      const inX = p.x > k.x0 && p.x < k.x1, inZ = p.z > k.z0 && p.z < k.z1;
      if (inX === inZ) continue;
      const lo = inX ? k.z0 - p.z : k.x0 - p.x, hi = inX ? p.z - k.z1 : p.x - k.x1;
      const d = Math.max(lo, hi), s = lo > hi ? -1 : 1;
      if (d > range || (best && d >= best.d)) continue;
      const plane = inX ? (s < 0 ? k.z0 : k.z1) : (s < 0 ? k.x0 : k.x1);
      best = { d, nx: inX ? 0 : s, nz: inX ? s : 0, plane };
    }
    return best;
  }
  canSee(a, b) {
    const d = b.clone().sub(a), len = d.length();
    return !this.raycast(a, d.divideScalar(len || 1), len);
  }
  // Can something of radius r walk this far this way along the floor?
  // `feet` is how high it is off the ground: anything lower can be flown over.
  clear(x, z, dx, dz, dist, r, feet = 0) {
    for (const k of this.boxes) {
      if (!k.on || k.y0 > feet + 1.8 || k.y1 < feet + STEP) continue;
      let t0 = 0, t1 = dist, miss = false;
      for (const [p, v, lo, hi] of [[x, dx, k.x0 - r, k.x1 + r], [z, dz, k.z0 - r, k.z1 + r]]) {
        if (Math.abs(v) < 1e-8) { if (p <= lo || p >= hi) { miss = true; break; } continue; }
        const a = (lo - p) / v, b = (hi - p) / v;
        t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (!miss && t0 < t1) return false;
    }
    return true;
  }
}
