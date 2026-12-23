// Building blocks for every map: textures, rooms, doors, gates, the megastructure
// outside, lights, and the collision and raycasts everything else uses.
// The maps themselves are in endless.js and level1.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { audio } from './audio.js';
import { rand, blotches, pixelTexture } from './retro.js';

// ---------- tuning ----------
const WALL = 2;                // wall thickness (metres)
const NICHE = 3.4;             // depth of the space behind a door that enemies come out of
const LIGHTS = 6;              // real lights; they jump to whichever lamps are nearest to him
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

// the calibration chamber: clean panels, thin red lines
const labTex = () => pixelTexture(64, [196, 204, 214], (x, y) => {
  if (x % 32 === 0 || y % 32 === 0) return 0.4;
  if (x % 32 === 1 || y % 32 === 1) return 1.1;
  if (x === 47 || y === 47) return [0.9, [200, 40, 30]];
  return 0.82 + big(x * 2, y * 2) * 0.14 + grit() * 0.4;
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
    this.boxes = [];                   // everything solid
    this.doors = [];                   // doors enemies use, and gates he uses
    this.lamps = [];                   // where light comes from: { x, y, z, color, power, dist }
    this.base = -Infinity;             // an endless floor at this height, if a map wants one
    this.lid = Infinity;               // above this height he is kept inside `limit`
    this.parts = new Map();            // still geometry, joined up by material in finish()
    const flat = (map) => new THREE.MeshLambertMaterial({ map });
    this.mat = {
      floor: flat(floorTex()), wall: flat(wallTex()), dark: flat(metalTex()), door: flat(doorTex()), lab: flat(labTex()),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.4) }),
      labStrip: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3) }),
      red: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.1) }),
    };
    this.pool = Array.from({ length: LIGHTS }, () => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.6); scene.add(l); return l; });
    this.buildLights();
  }

  // A block given by its edges. mat null = invisible but solid.
  add(x0, x1, y0, y1, z0, z1, mat, { tile = 4, solid = true, moves = false } = {}) {
    const box = { x0, x1, y0, y1, z0, z1, on: true, moves, mesh: null };
    if (mat) {
      const g = tiledBox(x1 - x0, y1 - y0, z1 - z0, tile);
      if (moves) {
        box.mesh = new THREE.Mesh(g, mat); box.mesh.castShadow = box.mesh.receiveShadow = true;
        box.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        this.scene.add(box.mesh);
      } else {
        g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        if (!this.parts.has(mat)) this.parts.set(mat, []);
        this.parts.get(mat).push(g);
      }
    }
    if (solid) this.boxes.push(box);
    return box;
  }
  // the same, standing on y and centred on x, z
  block(x, y, z, w, h, d, mat, tile = 4, solid = true) { return this.add(x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, mat, { tile, solid }); }
  lamp(x, y, z, color = 0xffb060, power = 40, dist = 18) { const l = { x, y, z, color, power, dist }; this.lamps.push(l); return l; }

  // A box room. `walls` has a list of openings for each side that should be built:
  //   { at, w, h, sill, kind }  at = world position along the wall, sill = height above the floor
  //   kind 'spawn' (enemies come out), 'gate' (he goes through), or 'open'
  // Returns { x0, x1, z0, z1, y, h, doors, gates }.
  room({ x0, x1, z0, z1, y = 0, h = 12, floor = this.mat.floor, wall = this.mat.wall, ceil = false, trim = true, strip = this.mat.strip, walls = {} }) {
    const R = { x0, x1, z0, z1, y, h, doors: [], gates: [] }, T = WALL, D = 2;
    if (floor) this.add(x0, x1, y - D, y, z0, z1, floor);
    if (ceil) this.add(x0 - T, x1 + T, y + h, y + h + 1, z0 - T, z1 + T, wall);
    for (const side of Object.keys(walls)) {
      const ns = side === 'n' || side === 's', sign = side === 'n' || side === 'w' ? 1 : -1;
      const plane = { n: z0, s: z1, w: x0, e: x1 }[side], lo = ns ? x0 : z0, hi = ns ? x1 : z1;
      const n = ns ? { x: 0, z: sign } : { x: sign, z: 0 }, sv = ns ? { x: 1, z: 0 } : { x: 0, z: 1 };
      const at = (a, out) => (ns ? { x: a, z: plane - sign * out } : { x: plane - sign * out, z: a });
      // a0..a1 along the wall, o0..o1 outwards from its face
      const put = (a0, a1, o0, o1, b0, b1, mat, opt) => {
        const p = plane - sign * o0, q = plane - sign * o1, m0 = Math.min(p, q), m1 = Math.max(p, q);
        return ns ? this.add(a0, a1, b0, b1, m0, m1, mat, opt) : this.add(m0, m1, b0, b1, a0, a1, mat, opt);
      };
      const dark = this.mat.dark, two = { tile: 2 };
      let from = lo - T;
      for (const o of [...walls[side]].sort((a, b) => a.at - b.at)) {
        const w = o.w || 4, H = o.h || 4.2, f = y + (o.sill || 0), a0 = o.at - w / 2, a1 = o.at + w / 2;
        put(from, a0, 0, T, y - D, y + h, wall);
        put(a0, a1, 0, T, f + H, y + h, wall);
        put(a0, a1, 0, T, y - D, f, o.sill ? wall : dark);
        from = a1;
        if (o.kind === 'open') continue;
        // frames
        const frame = (o0, o1) => { put(a0 - 0.5, a0, o0, o1, f, f + H + 0.5, dark, two); put(a1, a1 + 0.5, o0, o1, f, f + H + 0.5, dark, two); put(a0 - 0.5, a1 + 0.5, o0, o1, f + H, f + H + 0.5, dark, two); };
        frame(-0.2, 0.1);
        const spawn = o.kind === 'spawn', lampMat = new THREE.MeshBasicMaterial(), lamps = [];
        if (spawn) {
          put(a0 - 0.6, a0, T, T + NICHE, f, f + H + 0.5, dark); put(a1, a1 + 0.6, T, T + NICHE, f, f + H + 0.5, dark);
          put(a0 - 0.6, a1 + 0.6, T + NICHE, T + NICHE + 0.6, f, f + H + 0.5, dark);
          put(a0, a1, T, T + NICHE, f + H, f + H + 0.5, dark); put(a0 - 0.6, a1 + 0.6, T, T + NICHE + 0.6, f - 1, f, dark);
        } else frame(T - 0.1, T + 0.2);
        const mid = spawn ? 0.55 : T / 2;
        const panel = put(a0, a1, mid - 0.18, mid + 0.18, f, f + H, this.mat.door, { tile: 4.2, moves: true });
        const glow = (out) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(ns ? 2.4 : 0.1, 0.12, ns ? 0.1 : 2.4), lampMat), q = at(o.at, out);
          m.position.set(q.x, f + H + 0.25, q.z); this.scene.add(m);
          const l = at(o.at, out < 0 ? -1 : T + 1);
          lamps.push(this.lamp(l.x, f + H + 0.1, l.z, 0xff3018, 40, 16));
        };
        glow(-0.24); if (!spawn) glow(T + 0.24);
        const d = { kind: o.kind, n, s: sv, y: f, h: H, x: panel.mesh.position.x, z: panel.mesh.position.z, front: at(o.at, -1), inside: at(o.at, T + 1.6), panel, lampMat, lamps, open: 0, openT: 0, shake: 0, want: false };
        this.doors.push(d); R.doors.push(d); if (!spawn) R.gates.push(d);
      }
      put(from, hi + T, 0, T, y - D, y + h, wall);
      if (trim) {
        for (const k of [0.14, 0.43, 0.86]) { const a = lo + (hi - lo) * k; put(a - 2.5, a + 2.5, -0.06, 0, y + 7.4, y + 7.54, strip, { solid: false }); }
        put(lo, hi, -1, 0.2, y + h - 0.8, y + h, dark, { solid: false });
      }
    }
    return R;
  }

  // The megastructure going up out of sight, built round (cx, cz). Nothing here can
  // be touched. `columns` are extra [x0, x1, z0, z1, top] pillars holding rooms up.
  buildShaft(cx = 0, cz = 0, radius = 58, columns = []) {
    // one window cell is 4 x 4 pixels; most are dark
    const lit = Array.from({ length: 1024 }, () => (rand() < 0.13 ? (rand() < 0.3 ? 2 : 1) : 0));
    const windows = pixelTexture(N, [255, 150, 60], (x, y) => {
      const k = lit[(y >> 2) * 32 + (x >> 2)];
      return !k || x % 4 > 1 || y % 4 > 1 ? 0 : k === 2 ? [1, [255, 40, 24]] : 0.9;
    });
    const hull = pixelTexture(N, [104, 60, 70], (x, y) => (x % 32 < 1 || y % 16 < 1 ? 0.3 : y % 16 === 1 ? 1.1 : 0.5 + big(x, y) * 0.5 + grit()));
    const mat = new THREE.MeshLambertMaterial({ map: hull, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 1.5 });
    const parts = [], k = radius / 58, deep = radius > 60 ? 260 : 10;
    const far = radius > 60 ? 90 : 26; // big towers get big windows, or they sparkle
    const add = (x, y, z, w, h, d) => { const g = tiledBox(w, h, d, far); g.translate(cx + x, y + h / 2, cz + z); parts.push(g); };
    for (let ring = 0; ring < 3; ring++) {
      const n = 16 + ring * 6, r = radius + ring * 44 * Math.min(k, 1.6);
      for (let i = 0; i < n; i++) {
        const a = (i + rand() * 0.5) / n * Math.PI * 2, w = (14 + rand() * 20) * k;
        add(Math.cos(a) * r, -deep, Math.sin(a) * r, w, deep + 110 + ring * 130 + rand() * 130, (14 + rand() * 20) * k);
      }
    }
    // bridges crossing the shaft overhead
    for (let i = 0; i < 13; i++) {
      const y = 62 + (deep > 10 ? 60 : 0) + i * 26 + rand() * 10, off = (rand() - 0.5) * 60 * k, w = 5 + rand() * 9;
      if (i % 2) add(off, y, 0, w, 4 + rand() * 5, 260 * k); else add(0, y, off, 260 * k, 4 + rand() * 5, w);
    }
    for (const [x0, x1, z0, z1, top] of columns) { const g = tiledBox(x1 - x0, 240, z1 - z0, 26); g.translate((x0 + x1) / 2, top - 120, (z0 + z1) / 2); parts.push(g); }
    this.scene.add(new THREE.Mesh(mergeGeometries(parts), mat));
    // the far-off light he is climbing towards
    const top = new THREE.Mesh(new THREE.CircleGeometry(70 * k, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.5), fog: false }));
    top.position.set(cx, 520, cz); top.rotation.x = Math.PI / 2;
    this.scene.add(top);
  }

  buildLights() {
    this.scene.background = new THREE.Color(0x4a0c0a);
    this.scene.fog = new THREE.FogExp2(0x4a100c, 0.0062);
    this.sky = new THREE.HemisphereLight(0xffc8b4, 0x4a4470, 2.0);
    this.scene.add(this.sky);
    const sun = this.sun = new THREE.DirectionalLight(0xffe6c8, 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera;
    c.left = c.bottom = -36; c.right = c.top = 36; c.near = 5; c.far = 110;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);
  }

  // Join all the still blocks into one mesh per material. Call once, after building.
  finish() {
    for (const [mat, list] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = m.receiveShadow = !mat.isMeshBasicMaterial;
      this.scene.add(m);
    }
    this.parts.clear();
  }

  // Enemy doors stay open for a few seconds; gates follow `want`. Neither shuts on anybody.
  openDoor(d) { if (d.openT <= 0) audio.door(d.front); d.openT = 3; }
  update(dt, bodies, focus) {
    for (const d of this.doors) {
      const gate = d.kind === 'gate';
      const busy = d.open > 0.05 && bodies.some((b) => {
        const far = Math.hypot(b.pos.x - d.x, b.pos.z - d.z);
        if (gate) return far < 2.4 && Math.abs(b.pos.y - d.y) < 4;
        return -((b.pos.x - d.front.x) * d.n.x + (b.pos.z - d.front.z) * d.n.z) > 0.6 && far < 7;
      });
      d.openT -= dt;
      const goal = (gate ? d.want : d.openT > 0) || busy ? 1 : 0;
      if (gate && goal !== d.goal) { if (d.goal !== undefined && Math.hypot(focus.x - d.x, focus.z - d.z) < 40) audio.door(d); d.goal = goal; }
      d.open += THREE.MathUtils.clamp(goal - d.open, -dt * 3, dt * 3);
      d.panel.on = d.open < 0.4 && !d.broken;
      d.panel.mesh.visible = !d.broken;
      d.shake = Math.max(0, d.shake - dt * 5);
      const sh = Math.sin(d.shake * 30) * d.shake * 0.06;
      d.panel.mesh.position.set(d.x + d.n.x * sh, d.y + d.h / 2 + d.open * (d.h - 0.1), d.z + d.n.z * sh);
      const open = d.open > 0.05 || d.broken;
      d.lampMat.color.setRGB(open ? 2.4 : 2.6, open ? 2.4 : 0.25, open ? 2.2 : 0.1);
      for (const l of d.lamps) l.color = open ? 0xffe8d0 : 0xff3018;
    }
    // hand the real lights to the nearest lamps
    for (const l of this.lamps) l.d = Math.hypot(l.x - focus.x, (l.y - focus.y) * 1.5, l.z - focus.z);
    const near = this.lamps.filter((l) => l.d < 60 && l.power > 0).sort((a, b) => a.d - b.d);
    this.pool.forEach((p, i) => {
      const l = near[i];
      if (!l) { p.intensity = 0; return; }
      p.position.set(l.x, l.y, l.z); p.color.setHex(l.color); p.distance = l.dist;
      p.intensity = l.power * Math.min(1, (60 - l.d) / 12);
    });
    // the sun and its shadows travel with him, in whole steps so edges don't crawl
    const sx = Math.round(focus.x / 2) * 2, sy = Math.round(focus.y / 4) * 4, sz = Math.round(focus.z / 2) * 2;
    this.sun.position.set(sx + 14, sy + 60, sz + 9); this.sun.target.position.set(sx, sy, sz);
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
      let ground = this.base;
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
    if (d.y < -1e-6 && o.y > this.base && (o.y - this.base) / -d.y < best) { best = (o.y - this.base) / -d.y; hit = { axis: 1, s: 1 }; }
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
  // If a body has just run into the side of something with its top within reach
  // (and space to stand there), how far up that top is. Otherwise 0.
  ledge(b, nx, nz, reach) {
    const x = b.pos.x - nx * (b.radius + 0.25), z = b.pos.z - nz * (b.radius + 0.25);
    let up = 0;
    for (const k of this.boxes) if (k.on && x > k.x0 && x < k.x1 && z > k.z0 && z < k.z1 && k.y1 > b.pos.y + STEP && k.y0 < b.pos.y + b.height) up = Math.max(up, k.y1 - b.pos.y);
    return up <= reach ? up : 0;
  }
  // Is there room above this body to stand h tall?
  headroom(b, h) {
    return !this.boxes.some((k) => k.on && k.y0 < b.pos.y + h && k.y1 > b.pos.y + STEP
      && b.pos.x > k.x0 - b.radius && b.pos.x < k.x1 + b.radius && b.pos.z > k.z0 - b.radius && b.pos.z < k.z1 + b.radius);
  }
  canSee(a, b) {
    const d = b.clone().sub(a), len = d.length();
    return !this.raycast(a, d.divideScalar(len || 1), len);
  }
  // Can something of radius r walk this far this way along the floor?
  // `feet` is how high it is off the ground: anything lower can be flown over.
  clear(x, z, dx, dz, dist, r, feet = 0, tall = 1.8) {
    for (const k of this.boxes) {
      if (!k.on || k.y0 > feet + tall || k.y1 < feet + STEP) continue;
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
