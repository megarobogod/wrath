// The mini-boss (working name: WARDEN), and the practice targets from the opening.
// It is armoured in front, so he has to get behind it or bait it into a wall. It
// is the one thing sent after him that isn't afraid. Until it is.
import * as THREE from 'three';
import { audio } from './audio.js';
import { retro, rough } from './retro.js';
import { COL } from './fx.js';
import { Cyborg, MAT, box, group, clamp, rand, angleTo } from './enemies.js';

// ---------- tuning ----------
export const BOSS = {
  hp: 2500, scale: 1.65, radius: 0.8, height: 3,
  walk: 5,
  armour: 0.35,                                 // damage that gets through from the front
  stunned: 1.15,                               // damage multiplier after it hits a wall
  gap: [1.0, 1.9],                              // seconds between attacks
  charge: { wind: 0.8, lock: 0.2, speed: 23, time: 1.5, damage: 20, stun: 2.8 },
  slam: { range: 7.5, wind: 0.65, damage: 14, reach: 14, speed: 13.5, jump: 0.6 }, // jump over the ring
  volley: { wind: 0.55, bursts: 3, gap: 0.34, fan: 5, spread: 0.13, speed: 26, damage: 6 },
  shed: 210,                                    // drops parts each time it takes this much
  adds: [0.65, 0.35],                           // health left when help arrives
  breakAt: 0.1, brokenHp: 60,                 // then it understands
};
const HEAVY = retro(0x6e6470), GLOW = new THREE.MeshBasicMaterial();
const SPOTS = [[1.64, 0.24, true], [1.25, 0.46, false], [0.85, 0.4, false], [0.4, 0.34, false]];

export class Boss extends Cyborg {
  constructor(game, x, z, room) {
    super(game, { inside: { x, z }, front: { x, z }, n: { x: 0, z: 1 }, s: { x: 1, z: 0 }, y: room.y }, 0, room);
    this.boss = true; this.scale = BOSS.scale; this.mid = 1.9; this.parts = { fist: 10, shotgun: 10 };
    this.hp = this.maxHp = BOSS.hp; this.nerve = 0.2;
    this.body.radius = BOSS.radius; this.body.height = BOSS.height;
    const r = this.r;
    r.root.scale.setScalar(BOSS.scale);
    r.root.traverse((m) => { if (m.isMesh && m.material === MAT.armour) m.material = HEAVY; });
    // more of everything: collar, slab shoulders, chest plate, cannon
    box(r.torso, HEAVY, 0.66, 0.3, 0.2, 0, 0.36, -0.2, 1.05, 0.7);
    box(r.torso, MAT.mark, 0.1, 0.32, 0.03, 0.2, 0.37, -0.305);
    box(r.torso, HEAVY, 0.44, 0.16, 0.34, 0, 0.6, 0.04, 0.8, 1.1);
    for (const [a, s] of [[r.armL, -1], [r.armR, 1]]) { box(a, HEAVY, 0.36, 0.34, 0.4, s * 0.1, 0.06, 0, 0.6, 1); box(a, MAT.mark, 0.06, 0.2, 0.42, s * 0.2, 0.08, 0, 0.5, 1); }
    box(r.foreL, HEAVY, 0.24, 0.3, 0.26, 0, -0.22, 0, 0.7, 1.15, 6);
    for (const s of [-1, 1]) box(r.head, HEAVY, 0.05, 0.22, 0.06, s * 0.13, 0.4, 0.02, 0.2, 1);
    r.gun.scale.setScalar(1.7);
    this.wave = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.94, 0.5, 28, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.2, 0.3), side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    this.wave.visible = false; game.scene.add(this.wave);
    this.act = 'wake'; this.actT = 0; this.nextT = 1; this.shed = 0; this.addsDone = 0; this.lastMove = '';
    this.dir = new THREE.Vector3(0, 0, 1); this.hold = null;
  }
  cleanup(scene) { scene.remove(this.wave); this.wave.geometry.dispose(); this.wave.material.dispose(); }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + 2.6 - this.crouch * 0.9, this.pos.z); }
  scare() {}
  hitTest(o, d, max) {
    let best = null;
    for (const [h, r, head] of SPOTS) {
      const c = new THREE.Vector3(this.pos.x - o.x, this.pos.y + h * BOSS.scale * (1 - this.crouch * 0.3) - o.y, this.pos.z - o.z), R = r * BOSS.scale;
      const t = c.dot(d), q = c.lengthSq() - t * t;
      if (t < 0 || q > R * R) continue;
      const dist = Math.max(0, t - Math.sqrt(R * R - q));
      if (dist < max && (!best || dist < best.dist)) best = { dist, head };
    }
    return best;
  }
  damage(n, kind, dir, game) {
    if (!this.alive || this.act === 'wake' || this.act === 'idle') return false;
    const front = dir.x * -Math.sin(this.yaw) + dir.z * -Math.cos(this.yaw) < -0.15;
    const at = new THREE.Vector3(this.pos.x, this.pos.y + this.mid, this.pos.z).addScaledVector(dir, -0.9);
    if (this.act === 'broken' && !this.canDie) { // he wants answers first: a punch grabs it instead
      this.flash = 0.1; if (kind === 'fist') this.grabbed = true; return false;
    }
    if (this.act === 'stunned') n *= BOSS.stunned;
    else if (front && this.act !== 'broken') { n *= BOSS.armour; audio.clang(this.pos); game.fx.sparks(at, dir.clone().negate(), 14, 7, COL.hot); game.map.armourHit?.(game); }
    this.hp -= n; this.flash = 0.1; this.shed += n;
    if (this.shed > BOSS.shed) { this.shed = 0; game.salvage.drop(at, dir.clone().negate(), 2); audio.shatter(this.pos); }
    if (this.act !== 'broken' && this.hp <= this.maxHp * BOSS.breakAt) this.crack(game);
    if (this.hp <= 0) { this.wave.visible = false; game.enemies.kill(this, kind, dir); return true; }
    return false;
  }
  // the moment it stops being fearless
  crack(game) {
    this.act = 'broken'; this.hp = BOSS.brokenHp; this.maxHp = BOSS.hp; this.pose = null; this.wave.visible = false; this.seen = 9;
    this.stagger = 0; this.body.vel.set(0, 0, 0); this.nerve = 0.2;
    game.fx.sparks(this.eye, new THREE.Vector3(0, 1, 0), 60, 9, COL.hot); game.salvage.drop(this.eye, new THREE.Vector3(), 4);
    game.player.shake = 1; game.hitstop = 0.18;
    audio.bossRoar(this.pos); this.panic(game);
    game.map.bossCracked?.(game);
  }
  begin(a) { this.act = a; this.actT = 0; this.hitHim = false; }

  update(dt, game) {
    if (this.held) { // hanging from his fist
      this.time += dt; this.flash -= dt; this.body.vel.set(0, 0, 0); this.state = 'cornered';
      const w = Math.sin(this.time * 9) * 0.08;
      this.pose = { aL: 1.5 + w, aR: 1.35 - w, fL: 1.5, fR: 1.6, zL: 0.35, zR: -0.35, lean: 0.12 + w * 0.3 };
      this.crouch += (0.42 - this.crouch) * (1 - Math.exp(-dt * 8));
      const hx = game.player.body.pos.x - this.pos.x, hz = game.player.body.pos.z - this.pos.z, f = Math.atan2(-hx, -hz);
      this.yaw += angleTo(this.yaw, f) * (1 - Math.exp(-dt * 10)); this.animate(dt, f, 2); return;
    }
    if (this.act === 'broken') { this.pose = null; this.fear = 1.3; super.update(dt, game); return; }
    const p = game.player, pp = p.body.pos, v = this.body.vel;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z, dist = Math.hypot(dx, dz) || 1, facing = Math.atan2(-dx, -dz);
    this.time += dt; this.flash -= dt; this.actT += dt; this.stagger = 0; this.tell = 0;
    let turn = 4.5, wantYaw = facing; this.pose = null;
    const t = this.actT, stop = () => { v.x *= Math.exp(-dt * 10); v.z *= Math.exp(-dt * 10); };

    if (this.act === 'wake') {
      stop(); this.pose = { aL: 0.4, aR: 0.4, fL: 0.7, fR: 0.7, zL: 1.1, zR: -1.1, lean: 0.25 };
      if (t > 0.3 && !this.roared) { this.roared = true; audio.bossRoar(this.pos); p.shake = Math.max(p.shake, 0.8); }
      if (t > 1.5) this.begin('stalk');
    } else if (this.act === 'stalk') {
      this.steer(pp.x, pp.z, dist > 5 ? BOSS.walk : 0, dt, game);
      if (!p.dead && t > this.nextT) {
        const see = game.arena.canSee(this.eye, p.eyePos);
        const next = dist < BOSS.slam.range && this.lastMove !== 'slam' ? 'slam' : !see ? (t > this.nextT + 2 ? 'volley' : null) : this.lastMove === 'charge' ? 'volley' : 'charge';
        if (next) { this.lastMove = next; this.begin(next === 'charge' ? 'wind' : next); if (next !== 'volley') audio.bossWind(this.pos); else audio.aim(this.pos); }
      }
    } else if (this.act === 'wind') { // about to charge: crouches, and the eye goes yellow
      stop(); this.tell = 1; turn = 12;
      this.pose = { aL: -0.5, aR: -0.5, fL: 1.2, fR: 1.2, zL: 0.5, zR: -0.5, lean: -0.45 };
      if (t < BOSS.charge.wind - BOSS.charge.lock) this.dir.set(dx / dist, 0, dz / dist); else wantYaw = Math.atan2(-this.dir.x, -this.dir.z);
      if (t > BOSS.charge.wind) this.begin('charge');
    } else if (this.act === 'charge') {
      this.tell = 1; turn = 20; wantYaw = Math.atan2(-this.dir.x, -this.dir.z);
      v.x = this.dir.x * BOSS.charge.speed; v.z = this.dir.z * BOSS.charge.speed;
      this.pose = { aL: 1.5, aR: 1.5, fL: 1.4, fR: 1.4, zL: 0.2, zR: -0.2, lean: -0.6 };
      if (Math.random() < dt * 40) game.fx.puff(this.pos, 1, 0.5);
      if (!this.hitHim && dist < 1.9 && Math.abs(pp.y - this.pos.y) < 2.6) {
        this.hitHim = true; p.hurt(BOSS.charge.damage, this.dir, game);
        p.body.vel.set(this.dir.x * 20, 7, this.dir.z * 20); p.wall = null; p.lungeT = 0; p.sliding = false; audio.thud(this.pos);
      }
      if (t > BOSS.charge.time) { this.nextT = 0.9; this.begin('stalk'); }
    } else if (this.act === 'stunned') {
      stop(); turn = 0; this.pose = { aL: 0.2 + Math.sin(this.time * 5) * 0.15, aR: 0.1, fL: 0.3, fR: 0.3, zL: 0.2, zR: -0.2, lean: -0.55 };
      if (Math.random() < dt * 25) game.fx.sparks(this.eye, new THREE.Vector3(0, 1, 0), 2, 4, COL.hot);
      if (t > BOSS.charge.stun) { this.nextT = 0.4; this.begin('stalk'); }
    } else if (this.act === 'slam') {
      stop(); const w = BOSS.slam.wind; this.tell = t < w ? 1 : 0; turn = t < w ? 6 : 0;
      this.pose = t < w ? { aL: 2.9, aR: 2.9, fL: 0.2, fR: 0.2, zL: -0.15, zR: 0.15, lean: 0.35 } : { aL: 0.7, aR: 0.7, fL: 0.1, fR: 0.1, zL: 0, zR: 0, lean: -0.75 };
      if (t > w && !this.landed) {
        this.landed = true; this.waveR = 0.8; this.waveAt = this.pos.clone(); this.waveHit = false;
        audio.smash(this.pos); p.shake = Math.max(p.shake, 0.9);
        game.fx.puff(new THREE.Vector3(this.pos.x, this.pos.y + 0.3, this.pos.z), 22, 0.7); game.fx.sparks(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), new THREE.Vector3(0, 0.6, 0), 30, 8);
      }
      if (t > w + 0.95) { this.landed = false; this.nextT = rand(...BOSS.gap); this.begin('stalk'); }
    } else if (this.act === 'volley') {
      stop(); const V = BOSS.volley, n = Math.floor((t - V.wind) / V.gap); this.tell = 1; turn = 8;
      this.pose = { aL: 1.25, aR: 1.55, fL: 0.4, fR: 0.1, zL: -0.5, zR: 0, lean: 0.05 };
      if (t > V.wind && n !== this.fired && n < V.bursts) {
        this.fired = n; audio.shotgun();
        const from = this.r.muzzle.getWorldPosition(new THREE.Vector3()), to = p.chest.sub(from).normalize(), a0 = Math.atan2(to.x, to.z), flat = Math.hypot(to.x, to.z);
        for (let i = 0; i < V.fan; i++) { const a = a0 + (i - (V.fan - 1) / 2) * V.spread; game.enemies.bolts.fire(from, new THREE.Vector3(Math.sin(a) * flat, to.y, Math.cos(a) * flat), V.speed, V.damage); }
        this.kick = 1;
      }
      if (t > V.wind + V.gap * V.bursts + 0.2) { this.fired = -1; this.nextT = rand(...BOSS.gap); this.begin('stalk'); }
    }
    game.arena.moveBody(this.body, dt, 24);
    if (this.act === 'charge' && this.body.hit && this.body.hit.speed > 9) { // straight into a wall
      this.begin('stunned'); v.set(-this.dir.x * 3, 2, -this.dir.z * 3);
      audio.smash(this.pos); p.shake = Math.max(p.shake, 1);
      game.fx.puff(new THREE.Vector3(this.pos.x, this.pos.y + 1.5, this.pos.z), 20, 0.9); game.fx.sparks(this.eye, this.dir.clone().negate(), 40, 8);
      game.map.bossStunned?.(game);
    }
    const R = this.room;
    this.pos.x = clamp(this.pos.x, R.x0 + 0.8, R.x1 - 0.8); this.pos.z = clamp(this.pos.z, R.z0 + 0.8, R.z1 - 0.8);
    // the ring rolling out from a slam: jump it
    if (this.waveR) {
      this.waveR += BOSS.slam.speed * dt;
      const far = Math.hypot(pp.x - this.waveAt.x, pp.z - this.waveAt.z);
      if (!this.waveHit && Math.abs(far - this.waveR) < 0.7 && pp.y < this.waveAt.y + BOSS.slam.jump) {
        this.waveHit = true;
        const d = new THREE.Vector3(pp.x - this.waveAt.x, 0, pp.z - this.waveAt.z).normalize();
        p.hurt(BOSS.slam.damage, d, game); p.body.vel.set(d.x * 11, 6, d.z * 11);
      }
      this.wave.visible = true; this.wave.position.set(this.waveAt.x, this.waveAt.y + 0.25, this.waveAt.z); this.wave.scale.set(this.waveR, 1, this.waveR);
      this.wave.material.opacity = 1 - (this.waveR / BOSS.slam.reach) ** 3;
      if (this.waveR > BOSS.slam.reach) { this.waveR = 0; this.wave.visible = false; }
    }
    const left = this.hp / this.maxHp;
    if (this.addsDone < BOSS.adds.length && left < BOSS.adds[this.addsDone]) game.map.bossAdds?.(this.addsDone++, game);
    const step = Math.floor(this.phase / Math.PI);
    this.yaw += angleTo(this.yaw, wantYaw) * (1 - Math.exp(-dt * turn));
    this.crouch *= Math.exp(-dt * 10);
    this.animate(dt * 0.75, facing, dist);
    if (Math.floor(this.phase / Math.PI) !== step && Math.hypot(v.x, v.z) > 2) { audio.bossStep(this.pos); if (dist < 14) p.shake = Math.max(p.shake, 0.22); }
  }
}

// ---------------------------------------------------------------- practice targets
export class Target {
  constructor(game, x, y, z, room, hangs = false) {
    this.machine = true; this.flies = hangs; this.room = room; this.mid = hangs ? 0.4 : 1.2; this.parts = { fist: 1, shotgun: 1 };
    this.alive = true; this.hp = 20; this.time = Math.random() * 6; this.rise = 0; this.y = y;
    this.body = { pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), radius: 0.4, height: hangs ? 0.8 : 1.8 };
    const r = this.r = { root: new THREE.Group(), optic: GLOW.clone(), gun: new THREE.Group() }, m = this.mid;
    if (!hangs) { box(r.root, MAT.frame, 0.7, 0.12, 0.7, 0, 0.06, 0, 0.8, 1, 6); box(r.root, MAT.frame, 0.12, 0.9, 0.12, 0, 0.5, 0, 1, 1, 6); }
    box(r.root, MAT.armour, 0.6, 0.62, 0.2, 0, m, 0, 1.1, 0.7);
    if (!hangs) { box(r.root, MAT.armour, 0.24, 0.28, 0.2, 0, m + 0.5, 0, 0.8, 1); for (const s of [-1, 1]) box(r.root, MAT.frame, 0.12, 0.5, 0.12, s * 0.42, m, 0, 1, 0.7, 6); }
    box(r.root, MAT.mark, 0.3, 0.3, 0.05, 0, m, 0.1, 1, 1, 6); box(r.root, r.optic, 0.13, 0.13, 0.05, 0, m, 0.13, 1, 1, 6);
    r.optic.color.setRGB(3, 2.6, 1);
    game.scene.add(r.root);
    this.update(0, game);
  }
  get pos() { return this.body.pos; }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + this.mid, this.pos.z); }
  hitTest(o, d, max) {
    const c = this.eye.sub(o), t = c.dot(d), q = c.lengthSq() - t * t, r = 0.5;
    const dist = t - Math.sqrt(Math.max(0, r * r - q));
    return t < 0 || q > r * r || dist > max ? null : { dist: Math.max(0, dist), head: false };
  }
  damage(n, kind, dir, game) { if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return false; game.enemies.kill(this, kind, dir); return true; }
  update(dt, game) {
    this.time += dt; this.rise = Math.min(1, this.rise + dt * 2);
    this.pos.y = this.y + (this.flies ? Math.sin(this.time * 1.5) * 0.15 + (1 - this.rise) * 4 : (this.rise - 1) * 2.2);
    const p = game.player.body.pos;
    this.r.root.position.copy(this.pos); this.r.root.rotation.y = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
  }
}
