// The cyborgs. Each one carries its own fear, and fear decides what it does:
//   hold     calm: keeps its distance and shoots
//   waver    backing away, shaking, shooting badly
//   panic    drops the gun and runs for a door
//   cornered at a shut door: hammers on it, then turns round and cowers
import * as THREE from 'three';
import { audio } from './audio.js';
import { SALVAGE } from './salvage.js';
import { HALF } from './arena.js';
import { COL } from './fx.js';
import { retro, rough, shape } from './retro.js';

// ---------- tuning ----------
export const CYBORG = {
  hp: 100, radius: 0.42, height: 1.85,
  walk: 4.4, back: 3.6, flee: 9.2,     // he sprints at 14, so they never get away
  range: [13, 23],                     // how far away they like to stand
};
export const FEAR = {
  near: 14, nearRate: 3.2,             // fear per second when he's close (most at zero metres)
  far: 16, calmRate: 0.13,             // fear lost per second when he's further than `far`
  seeFistKill: 0.55, seeGunKill: 0.32, // fear from watching one of them die
  hurt: 0.45,
  alone: 0.5,                          // everyone else is dead
  waver: 0.35, panic: 0.72, rally: 0.3,
};
export const GUN = { gap: [1.5, 3.2], tell: 0.45, burst: 3, burstGap: 0.12, speed: 36, damage: 8, spread: 0.022, attackers: 3 };
const WAVES = [4, 5, 6, 7, 8, 9, 10];

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const rand = (a, b) => a + Math.random() * (b - a);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---------------------------------------------------------------- the model
const MAT = {
  armour: retro(0xd8cfc4), frame: retro(0x5c525e), cloth: retro(0x7a5648, rough),
  skin: retro(0xe0a080, rough), mark: retro(0xf0401c, rough), meat: retro(0xb01010, rough),
};
// a tapered low-poly piece: size, place, then how wide the top and bottom are
function box(parent, mat, w, h, d, x, y, z, top = 1, bottom = 1, sides = 4) {
  const m = new THREE.Mesh(shape(w, h, d, top, bottom, sides), mat);
  m.position.set(x, y, z); m.castShadow = true;
  parent.add(m); return m;
}
const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const THIGH = 0.45, SHIN = 0.47;

// Faces -z, stands on y = 0. Half man, half machine: bare jaw and one flesh arm.
function buildRig() {
  const r = { root: new THREE.Group() };
  r.optic = new THREE.MeshBasicMaterial();
  r.hips = group(r.root, 0, 0.94, 0);
  box(r.hips, MAT.frame, 0.34, 0.2, 0.24, 0, 0, 0, 0.8, 1.1);
  box(r.hips, MAT.armour, 0.16, 0.24, 0.08, 0, -0.06, -0.13, 1.1, 0.5);
  r.torso = group(r.hips, 0, 0.08, 0);
  box(r.torso, MAT.meat, 0.24, 0.24, 0.18, 0, 0.1, 0, 1.1, 0.9, 6);  // the soft part between the plates
  box(r.torso, MAT.frame, 0.07, 0.26, 0.1, 0, 0.1, 0.1);              // spine
  box(r.torso, MAT.armour, 0.5, 0.36, 0.34, 0, 0.37, 0, 1.12, 0.66);
  box(r.torso, MAT.frame, 0.34, 0.42, 0.18, 0, 0.4, 0.22, 0.7, 1);   // power pack and its two exhausts
  for (const s of [-1, 1]) box(r.torso, MAT.frame, 0.08, 0.34, 0.08, s * 0.13, 0.66, 0.26, 0.7, 1, 6);
  box(r.torso, MAT.mark, 0.14, 0.12, 0.04, -0.13, 0.42, -0.165);
  box(r.torso, r.optic, 0.1, 0.1, 0.03, 0.1, 0.4, -0.16, 1, 1, 6).castShadow = false;
  r.head = group(r.torso, 0, 0.56, 0);
  box(r.head, MAT.frame, 0.12, 0.12, 0.12, 0, 0.02, 0, 1, 1, 6);
  box(r.head, MAT.skin, 0.17, 0.13, 0.19, 0, 0.11, -0.02, 1.1, 0.7);    // bare jaw
  box(r.head, MAT.armour, 0.26, 0.17, 0.3, 0, 0.245, 0.01, 0.84, 1.05);  // helmet
  box(r.head, MAT.mark, 0.05, 0.07, 0.28, 0, 0.35, 0.02, 0.8, 1);        // stripe over the top
  for (const s of [-1, 1]) box(r.head, MAT.frame, 0.05, 0.13, 0.12, s * 0.14, 0.21, 0.03, 0.8, 1, 6);
  box(r.head, r.optic, 0.2, 0.05, 0.05, 0, 0.215, -0.14).castShadow = false;
  const arm = (side, flesh) => {
    const a = group(r.torso, side * 0.34, 0.46, 0);
    box(a, MAT.armour, 0.24, 0.22, 0.27, side * 0.03, 0.02, 0, 0.55, 1.1);
    box(a, flesh ? MAT.cloth : MAT.frame, 0.12, 0.3, 0.13, 0, -0.18, 0, 1.1, 0.8, 6);
    const f = group(a, 0, -0.32, 0);
    if (flesh) box(f, MAT.skin, 0.1, 0.27, 0.11, 0, -0.12, 0, 1.15, 0.75, 6);
    else { box(f, MAT.frame, 0.07, 0.27, 0.07, 0, -0.12, 0, 1, 1, 6); box(f, MAT.armour, 0.16, 0.2, 0.18, 0, -0.13, 0, 0.7, 1.05, 6); }
    box(f, flesh ? MAT.skin : MAT.frame, 0.11, 0.12, 0.12, 0, -0.3, 0, 1, 0.7);
    return [a, f];
  };
  [r.armL, r.foreL] = arm(-1, true);
  [r.armR, r.foreR] = arm(1, false);
  r.gun = group(r.foreR, 0, -0.32, 0);
  r.gun.rotation.x = -Math.PI / 2;
  box(r.gun, MAT.frame, 0.09, 0.15, 0.5, 0, 0.03, -0.14, 0.7, 1);
  box(r.gun, MAT.mark, 0.095, 0.05, 0.14, 0, 0.03, -0.1);
  box(r.gun, MAT.armour, 0.06, 0.06, 0.34, 0, 0.05, -0.5);
  r.muzzle = group(r.gun, 0, 0.05, -0.68);
  const leg = (side) => {
    const l = group(r.hips, side * 0.12, -0.02, 0);
    box(l, MAT.cloth, 0.17, THIGH, 0.19, 0, -THIGH / 2, 0, 1.1, 0.75, 6);
    box(l, MAT.armour, 0.18, 0.26, 0.09, 0, -0.2, -0.09, 1, 0.7);
    const k = group(l, 0, -THIGH, 0);
    box(k, MAT.armour, 0.15, 0.13, 0.17, 0, 0, -0.03, 0.7, 0.9);        // knee
    box(k, MAT.frame, 0.09, SHIN - 0.06, 0.1, 0, -SHIN / 2 + 0.03, 0, 1, 0.8, 6);
    box(k, MAT.armour, 0.17, 0.28, 0.16, 0, -0.24, -0.02, 0.65, 1.1);
    box(k, MAT.frame, 0.17, 0.09, 0.32, 0, -SHIN + 0.045, -0.06, 0.65, 1);
    return [l, k];
  };
  [r.legL, r.shinL] = leg(-1);
  [r.legR, r.shinR] = leg(1);
  return r;
}

const SPHERES = [[1.64, 0.19, true], [1.3, 0.37, false], [0.92, 0.32, false], [0.45, 0.27, false]]; // height, radius, head?

class Cyborg {
  constructor(game, door, slot) {
    this.r = buildRig();
    game.scene.add(this.r.root);
    this.body = { pos: new THREE.Vector3(door.inside.x + door.s.x * slot, 0, door.inside.z + door.s.z * slot), vel: new THREE.Vector3(), radius: CYBORG.radius, height: CYBORG.height };
    this.yaw = Math.atan2(-door.n.x, -door.n.z);
    this.hp = CYBORG.hp;
    this.nerve = Math.random();          // 0 breaks easily, 1 holds out
    this.fear = 0;
    this.state = 'enter'; this.t = 0;
    this.goal = { x: door.front.x + door.n.x * rand(5, 9) + door.s.x * slot * 3, z: door.front.z + door.n.z * rand(5, 9) + door.s.z * slot * 3 };
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.phase = Math.random() * 6; this.time = Math.random() * 10;
    this.fireT = rand(1, 2.5); this.tell = 0; this.burst = 0;
    this.stagger = 0; this.startle = 0; this.screamT = 0; this.crouch = 0; this.lean = 0;
    this.armed = true; this.alive = true; this.flash = 0;
  }
  get pos() { return this.body.pos; }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + 1.6 - this.crouch * 0.5, this.pos.z); }

  hitTest(o, d, max) {
    let best = null;
    for (const [h, r, head] of SPHERES) {
      const cx = this.pos.x - o.x, cy = this.pos.y + h * (1 - this.crouch * 0.3) - o.y, cz = this.pos.z - o.z;
      const t = cx * d.x + cy * d.y + cz * d.z;
      const q = cx * cx + cy * cy + cz * cz - t * t;
      if (t < 0 || q > r * r) continue;
      const dist = Math.max(0, t - Math.sqrt(r * r - q));
      if (dist < max && (!best || dist < best.dist)) best = { dist, head };
    }
    return best;
  }
  scare(amount) { this.fear = clamp(this.fear + amount * (1.35 - this.nerve * 0.7), 0, 1.3); }

  damage(n, kind, dir, game) {
    if (!this.alive) return false;
    this.hp -= n; this.flash = 0.1;
    this.scare(FEAR.hurt);
    if (this.hp <= 0) { game.enemies.kill(this, kind, dir); return true; }
    const push = kind === 'fist' ? 13 : 5;
    this.body.vel.x += dir.x * push; this.body.vel.z += dir.z * push;
    if (kind === 'fist') this.body.vel.y = 3;
    this.stagger = kind === 'fist' ? 0.75 : 0.3;
    this.tell = this.burst = 0;
    return false;
  }

  // Walk towards a point, picking the nearest clear direction round obstacles.
  steer(gx, gz, speed, dt, game) {
    const dx = gx - this.pos.x, dz = gz - this.pos.z, d = Math.hypot(dx, dz);
    let wx = 0, wz = 0;
    if (d > 0.3) {
      const a = Math.atan2(dx, dz), look = Math.min(d, 2.6);
      for (const o of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1]) {
        const b = a + o * this.side, x = Math.sin(b), z = Math.cos(b);
        if (!game.arena.clear(this.pos.x, this.pos.z, x, z, look, 0.38)) continue;
        if (o) this.side = o > 0 ? this.side : -this.side; // keep going round the same way
        wx = x * speed; wz = z * speed; break;
      }
    }
    for (const e of game.enemies.list) { // don't stand inside each other
      if (e === this) continue;
      const ex = this.pos.x - e.pos.x, ez = this.pos.z - e.pos.z, k = Math.hypot(ex, ez);
      if (k < 1.1 && k > 0.001) { wx += ex / k * (1.1 - k) * 8; wz += ez / k * (1.1 - k) * 8; }
    }
    const k = 1 - Math.exp(-dt * 9);
    this.body.vel.x += (wx - this.body.vel.x) * k;
    this.body.vel.z += (wz - this.body.vel.z) * k;
    return d;
  }
  pickDoor(game) {
    const p = game.player.body.pos;
    const toP = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    let best = null, score = -1e9;
    for (const d of game.arena.doors) {
      const dx = d.front.x - this.pos.x, dz = d.front.z - this.pos.z, len = Math.hypot(dx, dz) || 1;
      const towards = (dx * (p.x - this.pos.x) + dz * (p.z - this.pos.z)) / (len * (toP || 1));
      let s = Math.hypot(p.x - d.front.x, p.z - d.front.z) - len * 0.45 + (d === this.door ? 4 : 0);
      if (towards > 0.5 && len > toP * 0.6) s -= 24; // the way there goes through him
      if (s > score) { score = s; best = d; }
    }
    this.door = best;
    this.slot = rand(-1.4, 1.4);
  }
  setState(s) { if (this.state !== s) { this.state = s; this.t = 0; } }

  update(dt, game) {
    const p = game.player, pp = p.body.pos;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z, dist = Math.hypot(dx, dz);
    const facing = Math.atan2(-dx, -dz);
    this.t += dt; this.time += dt; this.flash -= dt; this.screamT -= dt;

    // ---- fear
    if (!p.dead) {
      if (dist < FEAR.near) this.scare((1 - dist / FEAR.near) * FEAR.nearRate * dt * (p.speed > 12 ? 1.4 : 1));
      else if (dist > FEAR.far) this.fear = Math.max(game.enemies.list.length === 1 ? FEAR.alone : 0, this.fear - FEAR.calmRate * dt);
    } else this.fear = Math.max(0, this.fear - 0.3 * dt);
    const s = this.state;
    if (s !== 'enter') {
      if (this.fear > FEAR.panic && s !== 'panic' && s !== 'cornered') this.panic(game);
      else if ((s === 'panic' || s === 'cornered') && this.fear < FEAR.rally) { this.armed = true; this.fireT = 1.2; this.setState('hold'); this.goal = null; }
      else if (s === 'hold' && this.fear > FEAR.waver) this.setState('waver');
      else if (s === 'waver' && this.fear < FEAR.waver - 0.1) this.setState('hold');
    }

    // ---- act
    let wantYaw = facing, crouch = 0;
    if (this.stagger > 0) { this.stagger -= dt; this.body.vel.x *= Math.exp(-dt * 3); this.body.vel.z *= Math.exp(-dt * 3); }
    else if (this.startle > 0) { this.startle -= dt; this.steer(this.pos.x, this.pos.z, 0, dt, game); }
    else if (this.state === 'enter') {
      const d = this.steer(this.goal.x, this.goal.z, CYBORG.walk * 1.3, dt, game);
      wantYaw = Math.atan2(-this.body.vel.x, -this.body.vel.z);
      if (d < 0.8 || this.t > 3) { this.goal = null; this.setState('hold'); }
    } else if (this.state === 'hold') {
      if (!this.goal || this.t > this.moveFor || dist < CYBORG.range[0] - 3) this.pickSpot(pp, game);
      this.steer(this.goal.x, this.goal.z, this.tell > 0 || this.burst ? CYBORG.walk * 0.3 : CYBORG.walk, dt, game);
      this.shoot(dt, game, dist, 1);
    } else if (this.state === 'waver') {
      this.steer(this.pos.x - dx / dist * 4, this.pos.z - dz / dist * 4, CYBORG.back, dt, game);
      this.shoot(dt, game, dist, 3.2);
    } else if (this.state === 'panic') {
      if (!this.door || this.t > 0.7) { this.pickDoor(game); this.t = 0; }
      const tx = this.door.front.x + this.door.s.x * this.slot, tz = this.door.front.z + this.door.s.z * this.slot;
      const d = this.steer(tx, tz, CYBORG.flee, dt, game);
      if (Math.hypot(this.body.vel.x, this.body.vel.z) > 1) wantYaw = Math.atan2(-this.body.vel.x, -this.body.vel.z);
      if (d < 0.9) this.setState('cornered');
      if (this.screamT <= 0) { audio.scream(this.pos, 0.9 + this.nerve * 0.4); this.screamT = rand(1.4, 3.5); }
    } else if (this.state === 'cornered') {
      this.steer(this.pos.x, this.pos.z, 0, dt, game);
      if (dist < 8) {
        crouch = 1; // nowhere left to go: turn round and see it coming
        if (dist < 6 && !this.bolted && this.nerve > 0.55 && this.t > 0.3) { this.bolted = true; this.door = null; this.pickDoor(game); this.setState('panic'); }
        if (this.screamT <= 0) { audio.scream(this.pos, 1.2); this.screamT = rand(0.8, 1.6); }
      } else {
        this.bolted = false;
        wantYaw = Math.atan2(this.door.n.x, this.door.n.z);
        const beat = Math.floor(this.time * 3.2);
        if (beat !== this.beat) { this.beat = beat; audio.thud(this.pos); this.door.shake = 1; }
      }
      if (this.t > 2.5 && dist > 14) { this.fear -= 0.1 * dt; }
    }
    game.arena.moveBody(this.body, dt, 24);
    this.pos.x = clamp(this.pos.x, -HALF - 5, HALF + 5); this.pos.z = clamp(this.pos.z, -HALF - 5, HALF + 5);
    this.yaw += angleTo(this.yaw, wantYaw) * (1 - Math.exp(-dt * (this.state === 'panic' ? 14 : 8)));
    this.crouch += (crouch - this.crouch) * (1 - Math.exp(-dt * 10));
    this.animate(dt, facing, dist);
  }

  panic(game) {
    this.setState('panic'); this.door = null; this.tell = this.burst = 0;
    this.startle = rand(0.05, 0.3);
    audio.scream(this.pos, 1 + this.nerve * 0.3); this.screamT = rand(1, 2.5);
    if (this.armed) { // the gun hits the floor
      this.armed = false;
      const p = this.pos.clone(); p.y += 1.1;
      game.fx.chunk(p, new THREE.Vector3(rand(-2, 2), 2, rand(-2, 2)), 0.08, 0.11, 0.8, MAT.frame.color);
      audio.gunDrop(this.pos);
    }
  }
  pickSpot(pp, game) {
    this.t = 0; this.moveFor = rand(1.8, 3.6);
    this.goal = { x: this.pos.x, z: this.pos.z };
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, r = rand(...CYBORG.range);
      const x = pp.x + Math.sin(a) * r, z = pp.z + Math.cos(a) * r;
      if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2 || Math.hypot(x - this.pos.x, z - this.pos.z) > 16) continue;
      if (game.arena.boxes.some((k) => k.y0 < 1 && x > k.x0 - 1 && x < k.x1 + 1 && z > k.z0 - 1 && z < k.z1 + 1)) continue;
      this.goal = { x, z }; return;
    }
  }
  shoot(dt, game, dist, wobble) {
    const p = game.player;
    if (p.dead) { this.tell = this.burst = 0; return; }
    if (this.burst > 0) {
      this.burstT -= dt;
      if (this.burstT > 0) return;
      this.burst--; this.burstT = GUN.burstGap;
      const from = this.r.muzzle.getWorldPosition(new THREE.Vector3());
      // aims part of the way ahead of him, so moving fast is what saves you
      const at = p.chest.addScaledVector(p.body.vel, dist / GUN.speed * 0.5);
      const d = at.sub(from).normalize(), sp = GUN.spread * wobble;
      d.x += rand(-sp, sp); d.y += rand(-sp, sp) * 0.6; d.z += rand(-sp, sp); d.normalize();
      game.enemies.bolts.fire(from, d); audio.bolt(this.pos);
      this.kick = 1;
      if (!this.burst) this.fireT = rand(...GUN.gap);
    } else if (this.tell > 0) {
      this.tell -= dt;
      if (this.tell <= 0) { this.burst = GUN.burst; this.burstT = 0; }
    } else if ((this.fireT -= dt) <= 0) {
      const busy = game.enemies.list.filter((e) => e.tell > 0 || e.burst > 0).length;
      if (busy < GUN.attackers && game.arena.canSee(this.eye, p.eyePos)) { this.tell = GUN.tell; audio.aim(this.pos); } else this.fireT = 0.3;
    }
  }

  animate(dt, facing, dist) {
    const r = this.r, v = this.body.vel, st = this.state;
    const speed = Math.hypot(v.x, v.z), t = this.time;
    // walking backwards when moving away from where it's facing
    const fwd = speed > 0.2 ? -(v.x * Math.sin(this.yaw) + v.z * Math.cos(this.yaw)) / speed : 1;
    const before = Math.floor(this.phase / Math.PI);
    this.phase += dt * speed * 1.55 * (fwd < -0.2 ? -1 : 1);
    if (speed > 2 && Math.floor(this.phase / Math.PI) !== before && this.stagger <= 0) audio.enemyStep(this.pos);
    const k = clamp(speed / 8, 0, 1), sw = Math.sin(this.phase), amp = clamp(speed / 4, 0, 1) * 0.35 + k * 0.45;
    const leg = (s) => {
      const th = s * amp + this.crouch * 1.25 + 0.05, kn = -(Math.max(0, -Math.cos(this.phase) * Math.sign(s === sw ? 1 : -1)) * (0.5 + k) * amp * 1.6 + this.crouch * 2.1 + 0.1);
      return [th, kn];
    };
    const [tl, kl] = leg(sw), [tr, kr] = leg(-sw);
    r.legL.rotation.x = tl; r.shinL.rotation.x = kl; r.legR.rotation.x = tr; r.shinR.rotation.x = kr;
    // hips sit wherever the longer leg puts them, so feet stay on the floor
    const reach = (a, b) => THIGH * Math.cos(a) + SHIN * Math.cos(a + b);
    r.hips.position.y = Math.max(reach(tl, kl), reach(tr, kr)) + 0.02;
    const shake = clamp((this.fear - 0.25) * 1.4, 0, 1) * Math.sin(t * 47) * 0.045;
    this.kick = Math.max(0, (this.kick || 0) - dt * 9);
    let aL, aR, fL, fR, zL = 0, zR = 0, lean = 0;
    if (this.stagger > 0) { aL = aR = 0.9 + Math.sin(t * 20) * 0.5; fL = fR = 0.6; zL = 0.9; zR = -0.9; lean = 0.45; }
    else if (this.crouch > 0.3) { aL = aR = 2.1 + shake * 3; fL = fR = 1.5; zL = -0.5; zR = 0.5; lean = -0.35; } // arms over the head
    else if (st === 'cornered') { const b = Math.sin(t * 3.2 * 6.283); aL = 1.9 + b * 0.55; aR = 1.9 - b * 0.55; fL = fR = 0.5; lean = -0.12; }
    else if (st === 'panic') { aL = 1.5 + Math.sin(this.phase) * 1.3; aR = 1.5 - Math.sin(this.phase) * 1.3; fL = fR = 1.1; zL = 0.35; zR = -0.35; lean = -0.3; }
    else { aR = 1.25 + shake + this.kick * 0.12; fR = 0.32; aL = 1.2 + shake; fL = 0.35; zL = -0.55; lean = st === 'waver' ? 0.14 : -0.06; }
    const q = 1 - Math.exp(-dt * 16);
    for (const [o, x, z] of [[r.armL, aL, zL], [r.armR, aR, zR]]) { o.rotation.x = lerp(o.rotation.x, x, q); o.rotation.z = lerp(o.rotation.z, -z, q); }
    r.foreL.rotation.x = lerp(r.foreL.rotation.x, fL, q); r.foreR.rotation.x = lerp(r.foreR.rotation.x, fR, q);
    this.lean = lerp(this.lean, lean, q);
    r.torso.rotation.set(this.lean + shake * 0.6, -sw * amp * 0.25, 0);
    // heads never stop watching him, even over a shoulder
    const look = clamp(angleTo(this.yaw, facing), -1.5, 1.5) * (st === 'panic' ? clamp(Math.sin(t * 2.6) * 2.5, 0, 1) : 1);
    r.head.rotation.y = lerp(r.head.rotation.y, st === 'cornered' && !this.crouch ? 0 : look, q);
    r.head.rotation.x = -this.lean * 0.6 + shake;
    r.gun.visible = this.armed;
    // the optic: steady red when calm, flares before a shot, white and failing in panic
    if (this.flash > 0) r.optic.color.setRGB(6, 6, 6);
    else if (this.tell > 0 || this.burst) r.optic.color.setRGB(9, 6, 1);
    else if (st === 'panic' || st === 'cornered') { const f = Math.sin(t * 31) + Math.sin(t * 19) > -0.3 ? 3 : 0.25; r.optic.color.setRGB(f, f, f); }
    else { const f = st === 'waver' && Math.sin(t * 24) < -0.4 ? 0.6 : 3; r.optic.color.setRGB(f, f * 0.14, f * 0.06); }
    r.root.position.copy(this.pos);
    r.root.rotation.y = this.yaw;
  }
}

// ---------------------------------------------------------------- their shots
class Bolts {
  constructor(scene) {
    this.max = 90; this.list = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.75), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, 0.3) }), this.max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    this.o = new THREE.Object3D();
  }
  fire(p, d) { if (this.list.length < this.max) this.list.push({ p: p.clone(), d: d.clone(), t: 0 }); }
  update(dt, game) {
    const pl = game.player, b = pl.body;
    this.list = this.list.filter((s) => {
      const step = GUN.speed * dt;
      const wall = game.arena.raycast(s.p, s.d, step);
      // closest point of this step to him, as an upright cylinder (so sliding ducks shots)
      const t = clamp(((b.pos.x - s.p.x) * s.d.x + (b.pos.z - s.p.z) * s.d.z), 0, wall ? wall.dist : step);
      const x = s.p.x + s.d.x * t, y = s.p.y + s.d.y * t, z = s.p.z + s.d.z * t;
      if (!pl.dead && Math.hypot(x - b.pos.x, z - b.pos.z) < b.radius + 0.05 && y > b.pos.y && y < b.pos.y + b.height) {
        pl.hurt(GUN.damage, s.d, game); return false;
      }
      if (wall) {
        const at = s.p.clone().addScaledVector(s.d, wall.dist);
        game.fx.sparks(at, wall.normal, 5, 3, COL.red); audio.boltHit(at); return false;
      }
      s.p.addScaledVector(s.d, step); s.t += dt;
      return s.t < 4;
    });
    this.mesh.count = this.list.length;
    this.list.forEach((s, i) => { this.o.position.copy(s.p); this.o.lookAt(s.p.x + s.d.x, s.p.y + s.d.y, s.p.z + s.d.z); this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- all of them
export class Enemies {
  constructor(scene) { this.scene = scene; this.list = []; this.corpses = []; this.bolts = new Bolts(scene); this.reset(); }
  reset() {
    for (const e of [...this.list, ...this.corpses]) this.remove(e);
    this.list = []; this.corpses = []; this.bolts.list = [];
    this.wave = 0; this.waveT = 1.5; this.kills = 0;
  }
  remove(e) { this.scene.remove(e.r.root); e.r.optic.dispose(); }
  spawnWave(game) {
    const n = WAVES[Math.min(this.wave, WAVES.length - 1)];
    this.wave++;
    // they come through the doors furthest from him
    const p = game.player.body.pos;
    const doors = [...game.arena.doors].sort((a, b) => Math.hypot(b.front.x - p.x, b.front.z - p.z) - Math.hypot(a.front.x - p.x, a.front.z - p.z)).slice(0, n > 6 ? 3 : 2);
    for (let i = 0; i < n; i++) {
      const slot = Math.floor(i / doors.length), side = [0, -1.1, 1.1, -0.5][slot % 4];
      this.list.push(new Cyborg(game, doors[i % doors.length], side));
    }
    doors.forEach((d) => game.arena.openDoor(d));
  }
  kill(e, kind, dir) {
    const game = this.game;
    e.alive = false; this.kills++;
    this.list.splice(this.list.indexOf(e), 1);
    // everyone who saw it is now more afraid
    for (const o of this.list) {
      const d = o.pos.distanceTo(e.pos);
      if (d > 32 || (d > 8 && !game.arena.canSee(o.eye, e.eye))) continue;
      o.scare((kind === 'fist' ? FEAR.seeFistKill : FEAR.seeGunKill) * (1 - d / 48));
      o.startle = rand(0.15, 0.4); o.tell = o.burst = 0; o.fireT = Math.max(o.fireT, 0.6);
    }
    if (this.list.length === 1) this.list[0].scare(FEAR.alone);
    if (kind === 'fist') {
      // the body stays whole and flies until it meets something
      e.body.vel.set(dir.x * 27, 5 + Math.max(0, dir.y) * 8, dir.z * 27);
      e.t = 0; e.spin = rand(7, 11); e.dir = dir.clone(); e.hitSet = new Set();
      e.r.gun.visible = false; e.r.optic.color.setRGB(0.05, 0.05, 0.05);
      this.corpses.push(e);
    } else {
      this.breakUp(e, dir, 9);
      game.salvage.drop(new THREE.Vector3(e.pos.x, 1, e.pos.z), dir, SALVAGE.shotgunParts);
      this.remove(e);
    }
    if (!this.list.length) this.waveT = 3;
  }
  // turn a body into flying pieces, each starting where the real piece was
  breakUp(e, dir, force) {
    const fx = this.game.fx, p = new THREE.Vector3(), v = new THREE.Vector3();
    e.r.root.updateMatrixWorld(true);
    e.r.root.traverse((m) => {
      if (!m.isMesh || m.material === e.r.optic || !e.r.gun.visible && m.parent === e.r.gun) return;
      m.getWorldPosition(p);
      const g = m.geometry.size;
      v.set(dir.x * force * rand(0.2, 1) + rand(-3.5, 3.5), rand(1, 7), dir.z * force * rand(0.2, 1) + rand(-3.5, 3.5));
      fx.chunk(p, v, ...g, m.material.color);
    });
    p.set(e.pos.x, e.pos.y + 1.1, e.pos.z);
    for (let i = 0; i < 9; i++) { // the part of it that was still a person
      v.set(dir.x * force * rand(0, 0.8) + rand(-4, 4), rand(2, 8), dir.z * force * rand(0, 0.8) + rand(-4, 4));
      const w = rand(0.07, 0.17); fx.chunk(p, v, w, w * rand(0.6, 1), w, MAT.meat.color);
    }
    fx.sparks(p, dir, 20, 8); fx.blood(p, dir, 70, 7); fx.splatter(p, dir, 16, 1.5); fx.puff(p, 5, 0.4, COL.mist);
    audio.shatter(e.pos);
  }
  updateCorpse(e, dt) {
    const game = this.game;
    e.t += dt;
    game.arena.moveBody(e.body, dt, 14);
    const r = e.r.root;
    r.position.copy(e.pos); r.position.y += 0.3;
    r.rotation.y = Math.atan2(e.dir.x, e.dir.z); // facing where the hit came from
    r.rotation.x = Math.min(1.5, e.t * e.spin);
    if (Math.random() < dt * 60) { const q = new THREE.Vector3(e.pos.x, e.pos.y + 0.8, e.pos.z); game.fx.blood(q, e.dir, 3, 2); if (Math.random() < 0.35) game.fx.splatter(q, new THREE.Vector3(0, -1, 0), 1, 0.7); }
    // bowls over anyone in the way
    for (const o of [...this.list]) {
      if (e.hitSet.has(o) || Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) > 1.2 || Math.abs(o.pos.y - e.pos.y) > 1.6) continue;
      e.hitSet.add(o);
      o.damage(45, 'fist', e.dir, game);
      audio.thud(o.pos);
    }
    const wall = e.body.hit && e.body.hit.speed > 6;
    if (!wall && e.t < 0.75) return true;
    if (wall) { game.player.shake = Math.max(game.player.shake, 0.35); audio.thud(e.pos); game.fx.puff(new THREE.Vector3(e.pos.x, 1.2, e.pos.z), 10, 0.7); }
    const d = wall ? new THREE.Vector3(e.body.hit.nx, 0, e.body.hit.nz) : e.dir;
    this.breakUp(e, d, 4);
    game.salvage.drop(new THREE.Vector3(e.pos.x + (wall ? d.x * 0.4 : 0), e.pos.y + 1, e.pos.z + (wall ? d.z * 0.4 : 0)), d, SALVAGE.fistParts);
    this.remove(e);
    return false;
  }
  update(dt, game) {
    this.game = game;
    if (!this.list.length && !game.player.dead && (this.waveT -= dt) <= 0) this.spawnWave(game);
    for (const e of [...this.list]) if (e.alive) e.update(dt, game);
    this.corpses = this.corpses.filter((e) => this.updateCorpse(e, dt));
    this.bolts.update(dt, game);
  }
}
