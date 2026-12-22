// The arena: one flat floor at the bottom of an enormous shaft, plus the
// collision, raycasts and "is the way clear" checks everything else uses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { audio } from './audio.js';

// ---------- tuning ----------
export const HALF = 28;        // the floor runs from -HALF to +HALF both ways (metres)
const WALL_H = 12;
const DOOR_W = 4, DOOR_H = 4.2;
const NICHE = 3.4;             // depth of the space behind each door
const STEP = 0.35;             // how high a ledge you walk straight up

// a repeatable random, so the megastructure looks the same every time
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function canvasTexture(size, draw, colour = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, s, n, lo, hi, a) {
  for (let i = 0; i < n; i++) {
    const v = lo + rand() * (hi - lo) | 0;
    g.fillStyle = `rgba(${v},${v + 3},${v + 7},${a})`;
    const r = 1 + rand() * 5;
    g.fillRect(rand() * s, rand() * s, r, r);
  }
}
// concrete panels: one tile is 4 m across, with a seam and bolts
const concrete = (base, tint, stains = 26) => canvasTexture(512, (g, s) => {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  speckle(g, s, 5000, tint - 25, tint + 25, 0.22);
  for (let i = 0; i < stains; i++) { // water stains running down
    const x = rand() * s, w = 3 + rand() * 18, h = 60 + rand() * 300;
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(5,8,12,0.3)'); gr.addColorStop(1, 'rgba(5,8,12,0)');
    g.fillStyle = gr; g.fillRect(x, 0, w, h);
  }
  g.strokeStyle = 'rgba(0,0,0,0.65)'; g.lineWidth = 5; g.strokeRect(0, 0, s, s);
  g.strokeStyle = 'rgba(200,220,235,0.12)'; g.lineWidth = 2; g.strokeRect(5, 5, s - 10, s - 10);
  g.fillStyle = 'rgba(0,0,0,0.6)';
  for (const [x, y] of [[26, 26], [s - 26, 26], [26, s - 26], [s - 26, s - 26]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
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
    this.mat = {
      floor: new THREE.MeshStandardMaterial({ map: concrete('#565d66', 90, 0), roughness: 0.75, metalness: 0.15 }),
      wall: new THREE.MeshStandardMaterial({ map: concrete('#5a626b', 95), roughness: 0.9 }),
      dark: new THREE.MeshStandardMaterial({ map: concrete('#4d5560', 80, 6), roughness: 0.6, metalness: 0.15 }),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.1, 2.5) }),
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
      const panel = put(o, HALF + 0.55, 0, DOOR_W, DOOR_H, 0.35, this.mat.dark, 2);
      put(o - DOOR_W / 2 - 0.25, HALF - 0.05, 0, 0.5, DOOR_H + 0.5, 0.3, this.mat.dark, 2);
      put(o + DOOR_W / 2 + 0.25, HALF - 0.05, 0, 0.5, DOOR_H + 0.5, 0.3, this.mat.dark, 2);
      put(o, HALF - 0.05, DOOR_H, DOOR_W + 1, 0.5, 0.3, this.mat.dark, 2);
      const lampMat = new THREE.MeshBasicMaterial();
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(s.x) * 2.4 + 0.1, 0.12, Math.abs(s.z) * 2.4 + 0.1), lampMat);
      const lp = at(o, HALF - 0.24);
      lamp.position.set(lp.x, DOOR_H + 0.25, lp.z);
      this.scene.add(lamp);
      const light = new THREE.PointLight(0xff3018, 14, 14, 1.8);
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
      this.block(x, 0, z, w, 1.05, d, this.mat.dark, 2);
    }
  }

  // The megastructure going up out of sight. Nothing here can be touched.
  buildShaft() {
    const windows = canvasTexture(256, (g, s) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
      for (let y = 8; y < s; y += 16) for (let x = 6; x < s; x += 12) {
        if (rand() > 0.16) continue;
        const v = 90 + rand() * 165;
        g.fillStyle = rand() < 0.12 ? `rgb(${v},${v * 0.35},${v * 0.2})` : `rgb(${v * 0.7},${v * 0.9},${v})`;
        g.fillRect(x, y, 5, 3);
      }
    });
    const mat = new THREE.MeshStandardMaterial({ map: concrete('#3c434b', 62), roughness: 1, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 1.1 });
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
    const top = new THREE.Mesh(new THREE.CircleGeometry(70, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.9, 2.2), fog: false }));
    top.position.y = 520; top.rotation.x = Math.PI / 2;
    this.scene.add(top);
  }

  buildLights() {
    this.scene.background = new THREE.Color(0x0c1218);
    this.scene.fog = new THREE.FogExp2(0x101820, 0.0046);
    this.scene.add(new THREE.HemisphereLight(0xa8c0d4, 0x3a4048, 2.3));
    const sun = new THREE.DirectionalLight(0xdcebf6, 2.6);
    sun.position.set(14, 60, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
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
    let best = max, hit = null;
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
      best = t0; hit = { axis, s: -Math.sign(axis === 0 ? d.x : axis === 1 ? d.y : d.z) };
    }
    if (!hit) return null;
    return { dist: best, normal: new THREE.Vector3(hit.axis === 0 ? hit.s : 0, hit.axis === 1 ? hit.s : 0, hit.axis === 2 ? hit.s : 0) };
  }
  canSee(a, b) {
    const d = b.clone().sub(a), len = d.length();
    return !this.raycast(a, d.divideScalar(len || 1), len);
  }
  // Can something of radius r walk this far this way along the floor?
  clear(x, z, dx, dz, dist, r) {
    for (const k of this.boxes) {
      if (!k.on || k.y0 > 1.8 || k.y1 < STEP) continue;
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
