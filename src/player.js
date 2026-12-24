// Him: moving, the fist, the shotgun, and taking damage.
import * as THREE from 'three';
import { audio } from './audio.js';
import { COL } from './fx.js';

// ---------- tuning ----------
export const MOVE = {
  walk: 9, sprint: 14,                 // m/s
  accel: 110, stop: 80,                // how hard he starts and stops on the ground
  carry: 9,                            // speed above sprint bleeds off this gently (m/s per second)
  airAccel: 42,
  jump: 8.2, gravity: 22,
  vault: 1.5,                          // he pulls himself over ledges up to this far above his feet
  slideSpeed: 19.5, slideDrag: 6, slideEnd: 7, slideWait: 0.7,
  slideSteer: 1.6,
  eye: 1.72, slideEye: 0.78, height: 1.9, slideHeight: 0.95, radius: 0.42,
  sensitivity: 0.0022, fov: 80,
};
export const WALLRUN = {
  time: 1.7, speed: 15.5,              // how long it lasts, and the least speed it gives him
  minSpeed: 6, minAlong: 5,            // how fast he must already be going, and how much of it along the wall
  reach: 0.95, hold: 0.72,             // how close he must be to catch the wall, and how far off it he runs
  lift: 5.2, gravity: 5.4,             // a gentle arc: most upward speed he keeps, and how fast it fades
  kickOut: 8.5, kickUp: 8.4,           // jumping off
  tilt: 0.24, maxHeight: 8,
};
export const FIST = {
  damage: 65,                          // standing still
  perSpeed: 9, freeSpeed: 9,           // plus this much for every m/s over freeSpeed: near a full sprint (14) it kills outright
  windup: 0.08, active: 0.16,          // the hit lands once the arm is out, 0.05 s after the windup
  cooldown: 0.62,
  reach: 2.9, lunge: 6.5, lungeSpeed: 26,
  air: { lunge: 8, up: 4.8, cone: 0.72, reach: 3.7, tall: 2.8 }, // the same, but more forgiving, against drones
  hitstop: 0.07, killstop: 0.13,
};
export const SHOTGUN = {
  shells: 3, pellets: 12, damage: 14, spread: 0.06, head: 1.5,
  cycle: 0.62, reload: 1.15,
  falloff: [8, 28],                    // full damage to 8 m, a fifth of it by 28 m
  kickback: 3.5,
};
const HP = 100;

const clamp = THREE.MathUtils.clamp;
const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor(camera) {
    this.camera = camera; camera.rotation.order = 'YXZ';
    this.body = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), radius: MOVE.radius, height: MOVE.height, onGround: true };
    this.maxHp = HP; this.hasFist = this.hasGun = true;
    this.reset();
  }
  reset(at = { x: 0, y: 0, z: 8, yaw: 0 }) {
    this.body.pos.set(at.x, at.y, at.z); this.groundY = at.y; this.body.vel.set(0, 0, 0); this.body.height = MOVE.height;
    this.yaw = at.yaw; this.pitch = 0; this.hp = HP; this.dead = false; this.deadT = 0;
    this.speed = 0; this.sliding = false; this.slideWait = 0; this.eye = MOVE.eye;
    this.coyote = 0; this.jumpBuf = 0; this.slideBuf = 0; this.bob = 0; this.roll = 0;
    this.dip = 0; this.recoil = 0; this.shake = 0; this.fovKick = 0; this.hurtFlash = 0; this.healFlash = 0;
    this.shells = SHOTGUN.shells; this.gunT = 0; this.reloadT = 0; this.shots = 0;
    this.punchT = -1; this.fistWait = 0; this.punchHit = false; this.punchBuf = 0; this.lungeT = 0; this.target = null;
    this.hurtAngle = 0; this.hurtT = 0;
    this.wall = null; this.lastWall = null; this.vault = null; this.held = null;
  }
  get eyePos() { return new THREE.Vector3(this.body.pos.x, this.body.pos.y + this.eye, this.body.pos.z); }
  get chest() { return new THREE.Vector3(this.body.pos.x, this.body.pos.y + this.body.height * 0.62, this.body.pos.z); }
  get aim() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }

  update(dt, input, game) {
    if (this.held) { this.hold(dt, game); return; }
    this.yaw -= input.mx * MOVE.sensitivity;
    this.pitch = clamp(this.pitch - input.my * MOVE.sensitivity, -1.5, 1.5);
    this.move(dt, input, game);
    if (this.hasFist) this.fist(dt, input, game);
    if (this.hasGun) this.shotgun(dt, input, game);
    this.view(dt, game);
  }

  // Holding something up by the throat: he can't move, and looks it in the eye.
  hold(dt, game) {
    const b = this.body, e = this.held, k = 1 - Math.exp(-dt * 9), dx = b.pos.x - e.pos.x, dz = b.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
    b.vel.set(0, 0, 0); b.height = MOVE.height; this.sliding = false; this.wall = null; this.lungeT = 0; this.punchT = -1; this.fistWait = 0; this.inReach = false; this.speed = 0; this.strafe = 0;
    b.pos.x += (e.pos.x + dx / d * 2.3 - b.pos.x) * k; b.pos.z += (e.pos.z + dz / d * 2.3 - b.pos.z) * k;
    game.arena.moveBody(b, dt, MOVE.gravity);
    const at = e.eye.sub(this.eyePos), yaw = Math.atan2(-at.x, -at.z), pitch = Math.atan2(at.y + 0.5, Math.hypot(at.x, at.z));
    this.yaw += Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * k; this.pitch += (pitch - this.pitch) * k;
    this.view(dt);
  }

  // ------------------------------------------------------------- movement
  move(dt, input, game) {
    const b = this.body, v = b.vel, k = input.keys;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx;
    let ix = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), iz = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const len = Math.hypot(ix, iz) || 1; ix /= len; iz /= len;
    const wx = fx * iz + rx * ix, wz = fz * iz + rz * ix, moving = ix || iz;
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    const want = sprint ? MOVE.sprint : MOVE.walk;
    let sp = Math.hypot(v.x, v.z);
    this.slideWait -= dt; this.jumpBuf -= dt; this.slideBuf -= dt; this.coyote -= dt;
    if (input.pressed.has('Space')) this.jumpBuf = 0.14;
    if (input.pressed.has('KeyC')) this.slideBuf = 0.35;   // press early in the air and it starts on landing
    if (b.onGround) this.coyote = 0.1;

    // slide: a burst of speed, low to the floor
    if (!this.sliding && this.slideBuf > 0 && b.onGround && k.has('KeyC')) {
      this.sliding = true; this.slideBuf = 0;
      const dx = moving ? wx : fx, dz = moving ? wz : fz;
      const s = this.slideWait <= 0 ? Math.max(sp, MOVE.slideSpeed) : sp;
      v.x = dx * s; v.z = dz * s; sp = s;
      audio.slide(); this.fovKick = Math.max(this.fovKick, 5);
    }
    if (this.sliding && (!k.has('KeyC') || sp < MOVE.slideEnd)) { this.sliding = false; this.slideWait = MOVE.slideWait; }
    b.height = this.sliding || !game.arena.headroom(b, MOVE.height) ? MOVE.slideHeight : MOVE.height; // stays down under low beams

    this.wallRun(dt, wx, wz, moving, game);
    if (this.wall) {
      // wallRun() has already set his speed
    } else if (this.lungeT > 0) {
      this.lungeT -= dt;
      const t = this.target;
      if (t && t.alive) {
        const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1;
        // drones: leap up at them
        const up = t.flies ? t.pos.y - 0.7 - b.pos.y : 0;
        if (t.flies) v.y = clamp(up * 14, -10, 16);
        if (d > (t.boss ? 2.4 : 1.5)) { const s = Math.max(sp, FIST.lungeSpeed); v.x = dx / d * s; v.z = dz / d * s; }
        else { v.x *= 0.5; v.z *= 0.5; if (Math.abs(up) < 0.8) this.lungeT = 0; }
      } else this.lungeT = 0;
      if (this.lungeT <= 0) { v.y = Math.min(v.y, 3); const s = Math.hypot(v.x, v.z), c = Math.max(MOVE.sprint, this.preLunge); if (s > c) { v.x *= c / s; v.z *= c / s; } }
    } else if (this.sliding) {
      if (moving) { v.x += wx * sp * MOVE.slideSteer * dt; v.z += wz * sp * MOVE.slideSteer * dt; }
      const now = Math.hypot(v.x, v.z) || 1, to = Math.max(0, sp - (b.onGround ? MOVE.slideDrag * dt : 0));
      v.x *= to / now; v.z *= to / now;
      if (b.onGround && Math.random() < dt * 50) game.fx.sparks(new THREE.Vector3(b.pos.x + fx * 0.5, b.pos.y + 0.05, b.pos.z + fz * 0.5), new THREE.Vector3(-v.x / 25, 0.3, -v.z / 25), 2, 4);
    } else if (b.onGround) {
      // above sprint speed he keeps his momentum for a while instead of snapping back
      const s = moving ? Math.max(want, sp > MOVE.sprint ? sp - MOVE.carry * dt : 0) : 0;
      const dx = wx * s - v.x, dz = wz * s - v.z, d = Math.hypot(dx, dz), rate = (moving ? MOVE.accel : MOVE.stop) * dt;
      if (d <= rate) { v.x = wx * s; v.z = wz * s; } else { v.x += dx / d * rate; v.z += dz / d * rate; }
    } else if (moving) {
      v.x += wx * MOVE.airAccel * dt; v.z += wz * MOVE.airAccel * dt;
      const now = Math.hypot(v.x, v.z), cap = Math.max(sp, want);
      if (now > cap) { v.x *= cap / now; v.z *= cap / now; }
    }
    if (this.jumpBuf > 0 && this.coyote > 0) {
      v.y = MOVE.jump; this.coyote = this.jumpBuf = 0; b.onGround = false;
      if (this.sliding) { this.sliding = false; this.slideWait = MOVE.slideWait; b.height = MOVE.height; }
      audio.jump();
    }
    const fall = -v.y, was = b.onGround;
    const vx = v.x, vz = v.z;
    game.arena.moveBody(b, dt, this.wall ? WALLRUN.gravity : MOVE.gravity);
    // vault: in the air, running into the side of something he can nearly reach the top of
    if (b.hit && !b.onGround && moving && v.y < 5 && wx * b.hit.nx + wz * b.hit.nz < -0.3) {
      const up = game.arena.ledge(b, b.hit.nx, b.hit.nz, MOVE.vault);
      if (up) {
        v.y = Math.sqrt(2 * MOVE.gravity * (up + 0.12)); this.wall = null; this.lungeT = 0;
        this.vault = { x: vx, z: vz, y: b.pos.y + up, t: 0.45 }; audio.step(1); this.dip = 0.12;
      }
    }
    if (this.vault) { // give him his speed back once his feet clear the edge
      const q = this.vault; q.t -= dt;
      if (b.pos.y > q.y - 0.3) { const s = Math.max(1, 7 / (Math.hypot(q.x, q.z) || 7)); v.x = q.x * s; v.z = q.z * s; this.vault = null; } else if (q.t < 0) this.vault = null;
    }
    if (b.onGround) { this.lastWall = null; this.groundY = b.pos.y; } // landing lets him use the same wall again
    if (b.pos.y > game.arena.lid) { // endless mode: nothing can carry him out over the walls
      const m = game.arena.limit - b.radius;
      b.pos.x = clamp(b.pos.x, -m, m); b.pos.z = clamp(b.pos.z, -m, m);
    }
    if (b.onGround && !was && fall > 3) { this.dip = Math.min(0.32, fall * 0.024); audio.land(Math.min(1, fall / 11)); game.fx.puff(b.pos, 4, 0.35); }
    this.speed = Math.hypot(v.x, v.z);
    this.strafe = ix;
    if ((b.onGround || this.wall) && !this.sliding && this.speed > 1) {
      const step = Math.floor(this.bob / Math.PI);
      this.bob += dt * (3.5 + this.speed * 0.72);
      if (Math.floor(this.bob / Math.PI) !== step) audio.step(sprint || this.wall ? 1 : 0.7);
    }
  }

  // Running along a wall. He catches it by being in the air beside it, moving
  // along it and holding that way; he can't catch the same one twice in a row.
  wallRun(dt, wx, wz, moving, game) {
    const b = this.body, v = b.vel, w = WALLRUN;
    if (!this.wall) {
      if (b.onGround || this.sliding || this.lungeT > 0 || !moving || b.pos.y < this.groundY + 0.25 && v.y > 0 || b.pos.y > this.groundY + w.maxHeight || v.y < -13) return;
      const near = game.arena.wallNear(b.pos, w.reach);
      const last = this.lastWall;
      if (!near || (last && last.nx === near.nx && last.nz === near.nz && Math.abs(last.plane - near.plane) < 1)) return; // a door counts as its wall
      const along = v.x * -near.nz + v.z * near.nx, dir = Math.sign(along), tx = -near.nz * dir, tz = near.nx * dir;
      if (Math.hypot(v.x, v.z) < w.minSpeed || Math.abs(along) < w.minAlong) return;
      if (wx * tx + wz * tz < 0.35 || v.x * near.nx + v.z * near.nz > 1.5) return; // must be holding along it, not leaving it
      this.wall = { nx: near.nx, nz: near.nz, tx, tz, t: 0, lost: 0, speed: Math.max(Math.abs(along), w.speed) };
      this.lastWall = near;
      v.y = clamp(v.y, w.lift * 0.4, w.lift);
      audio.land(0.4); this.fovKick = Math.max(this.fovKick, 4);
    }
    const r = this.wall;
    r.t += dt;
    if (this.jumpBuf > 0) { // kick off it
      v.x = r.tx * r.speed + r.nx * w.kickOut; v.z = r.tz * r.speed + r.nz * w.kickOut; v.y = w.kickUp;
      this.jumpBuf = this.coyote = 0; this.wall = null;
      game.fx.puff(b.pos, 5, 0.35); audio.jump();
      return;
    }
    const near = game.arena.wallNear(b.pos, 1.25), same = near && near.nx === r.nx && near.nz === r.nz;
    r.lost = same ? 0 : r.lost + dt;
    const stopped = b.hit && b.hit.nx * r.tx + b.hit.nz * r.tz < -0.7; // ran into something ahead
    if (b.onGround || this.lungeT > 0 || stopped || r.t > w.time || r.lost > 0.1 || !moving || wx * r.tx + wz * r.tz < 0.1 || this.slideBuf > 0) { this.wall = null; return; }
    // doors are set back a little, so don't get pulled into the doorway
    const pull = same && near.d < 0.95 ? (w.hold - near.d) * 12 : 0;
    v.x = r.tx * r.speed + r.nx * pull; v.z = r.tz * r.speed + r.nz * pull;
    if (Math.random() < dt * 26) game.fx.sparks(new THREE.Vector3(b.pos.x - r.nx * 0.6, b.pos.y + 0.1, b.pos.z - r.nz * 0.6), new THREE.Vector3(-r.tx * 0.6 + r.nx * 0.4, 0.2, -r.tz * 0.6 + r.nz * 0.4), 2, 4);
  }

  // ------------------------------------------------------------- the fist
  findTarget(game, range, cone) {
    const a = this.aim, al = Math.hypot(a.x, a.z) || 1, eye = this.eyePos;
    let best = null, score = 1e9;
    for (const e of game.enemies.list) {
      const dx = e.pos.x - eye.x, dz = e.pos.z - eye.z, d = Math.hypot(dx, dz);
      const A = e.flies ? FIST.air : null;
      if (d > (A ? A.lunge : range) || Math.abs(e.pos.y - this.body.pos.y) > (A ? A.up : 2)) continue;
      const dot = d < 0.8 ? 1 : (dx * a.x + dz * a.z) / (d * al);
      if (dot < (A ? A.cone : cone) || d + (1 - dot) * 12 > score || !game.arena.canSee(eye, e.eye)) continue;
      best = e; score = d + (1 - dot) * 12;
    }
    return best;
  }
  fist(dt, input, game) {
    this.fistWait -= dt; this.punchBuf -= dt;
    this.inReach = !!this.findTarget(game, FIST.lunge, 0.86);
    if (input.pressed.has('Mouse2') || input.pressed.has('KeyF')) this.punchBuf = 0.18;
    if (this.punchBuf > 0 && this.fistWait <= 0) {
      this.punchBuf = 0; this.punchT = 0; this.punchHit = false; this.fistWait = FIST.cooldown;
      // his speed when he throws it is what decides how hard it lands
      this.preLunge = this.speed;
      this.power = FIST.damage + Math.max(0, this.speed - FIST.freeSpeed) * FIST.perSpeed;
      this.target = this.findTarget(game, FIST.lunge, 0.86);
      if (this.target) this.lungeT = this.target.flies ? 0.33 : 0.26;
      audio.swing();
    }
    if (this.punchT < 0) return;
    this.punchT += dt;
    const end = FIST.windup + FIST.active + (this.target ? (this.target.flies ? 0.2 : 0.12) : 0);
    if (!this.punchHit && this.punchT >= FIST.windup + 0.05 && this.punchT <= end) {
      const hits = [...game.enemies.list].filter((e) => {
        const dx = e.pos.x - this.body.pos.x, dz = e.pos.z - this.body.pos.z, d = Math.hypot(dx, dz), a = this.aim, al = Math.hypot(a.x, a.z) || 1;
        const A = e.flies ? FIST.air : null;
        return d < (A ? A.reach : FIST.reach) && Math.abs(e.pos.y - this.body.pos.y) < (A ? A.tall : 2) && (d < 1 || (dx * a.x + dz * a.z) / (d * al) > (A ? 0.35 : 0.55)) && game.arena.canSee(this.eyePos, e.eye);
      });
      if (hits.length) this.land(hits, game);
      else if (this.punchT + dt > end) this.hitWall(game);
    }
    if (this.punchT > 0.55) this.punchT = -1;
  }
  land(hits, game) {
    this.punchHit = true; this.lungeT = 0;
    const aim = this.aim; let killed = false;
    for (const e of hits) {
      const dir = new THREE.Vector3(aim.x, Math.max(0, aim.y), aim.z).normalize();
      const at = new THREE.Vector3(e.pos.x, e.pos.y + e.mid, e.pos.z).addScaledVector(dir, -0.3);
      game.fx.sparks(at, dir, 26, 9, COL.hot, 0.06); game.fx.ring(at, dir, 1.9); if (!e.machine) { game.fx.blood(at, dir, 30, 8); game.fx.splatter(at, dir, 5, 0.9); }
      if (e.damage(this.power, 'fist', dir, game)) killed = true;
    }
    game.hitstop = killed ? FIST.killstop : FIST.hitstop;
    this.shake = killed ? 1 : 0.6; this.fovKick = killed ? -9 : -5;
    this.body.vel.x *= 0.55; this.body.vel.z *= 0.55;
    game.flash(this.camera.position.clone().addScaledVector(aim, 1.6), 0xffd0a0, 30);
    audio.punch(killed); game.hud.hit(killed);
  }
  hitWall(game) {
    const aim = this.aim, h = game.arena.raycast(this.eyePos, aim, 3.4);
    if (!h) return;
    this.punchHit = true;
    const at = this.eyePos.addScaledVector(aim, h.dist);
    if (game.map.punched) game.map.punched(h.box, at, aim, game);
    game.fx.sparks(at, h.normal, 14, 5); game.fx.puff(at, 7, 0.4);
    this.shake = Math.max(this.shake, 0.4); game.hitstop = 0.03;
    audio.punchWall();
  }

  // ------------------------------------------------------------- the shotgun
  shotgun(dt, input, game) {
    const w = SHOTGUN;
    this.gunT -= dt;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.shells = w.shells; return; }
    if (this.gunT > 0) return;
    if (this.shells === 0 || (input.pressed.has('KeyR') && this.shells < w.shells)) { this.reloadT = w.reload; audio.reload(); return; }
    if (!input.fire) return;
    this.shells--; this.gunT = w.cycle; this.shots++;
    const o = this.eyePos, aim = this.aim;
    const side = new THREE.Vector3().crossVectors(aim, UP).normalize(), up = new THREE.Vector3().crossVectors(side, aim);
    const muzzle = o.clone().addScaledVector(aim, 0.9).addScaledVector(side, 0.24).addScaledVector(up, -0.16);
    const dealt = new Map();
    for (let i = 0; i < w.pellets; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * w.spread;
      const d = aim.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const wall = game.arena.raycast(o, d, 120);
      let dist = wall ? wall.dist : 120, hit = null, head = false;
      for (const e of game.enemies.list) { const h = e.hitTest(o, d, dist); if (h) { dist = h.dist; hit = e; head = h.head; } }
      const at = o.clone().addScaledVector(d, dist);
      game.fx.tracer(muzzle, at);
      if (hit) {
        const fall = clamp(1 - (dist - w.falloff[0]) / (w.falloff[1] - w.falloff[0]) * 0.8, 0.2, 1);
        dealt.set(hit, (dealt.get(hit) || 0) + w.damage * fall * (head ? w.head : 1));
        game.fx.sparks(at, d.clone().negate(), 3, 4); if (hit.machine) continue; game.fx.blood(at, d, 5); if (Math.random() < 0.4) game.fx.splatter(at, d, 1, 0.8);
      } else if (wall) { game.fx.sparks(at, wall.normal, 3, 3); game.fx.puff(at, 1, 0.22); }
    }
    let killed = false;
    const push = new THREE.Vector3(aim.x, 0, aim.z).normalize();
    for (const [e, n] of dealt) if (e.damage(n, 'shotgun', push, game)) killed = true;
    if (dealt.size) { game.hud.hit(killed); audio.hitmark(); }
    if (killed) game.hitstop = 0.045;
    this.body.vel.addScaledVector(aim, -w.kickback * (this.body.onGround ? 0.5 : 1));
    this.recoil = 0.085; this.shake = Math.max(this.shake, 0.55); this.fovKick = 4;
    game.fx.puff(muzzle, 3, 0.18); game.flash(muzzle, 0xffb070, 45);
    audio.shotgun(); if (this.shells > 0) audio.cock();
  }

  // ------------------------------------------------------------- damage
  hurt(n, dir, game) {
    if (this.dead || this.held) return;
    this.hp = Math.max(0, this.hp - n);
    this.hurtFlash = Math.min(1, this.hurtFlash + 0.45); this.shake = Math.max(this.shake, 0.4);
    // screen angle the shot came from (0 is ahead, clockwise)
    this.hurtAngle = this.yaw - Math.atan2(dir.x, dir.z); this.hurtT = 0.8;
    audio.hurt();
    if (this.hp <= 0) { this.dead = true; this.sliding = false; audio.die(); }
  }
  heal(n) { this.hp = Math.min(HP, this.hp + n); this.healFlash = Math.min(1, this.healFlash + 0.35); audio.salvage(this.hp / 25); }

  // ------------------------------------------------------------- the camera
  view(dt) {
    const b = this.body, c = this.camera, ease = (r) => 1 - Math.exp(-dt * r);
    if (this.dead) {
      this.deadT += dt;
      b.vel.multiplyScalar(Math.exp(-dt * 4));
      this.eye += (0.3 - this.eye) * ease(4); this.roll += (0.5 - this.roll) * ease(3);
    } else {
      this.eye += ((b.height < 1 ? MOVE.slideEye : MOVE.eye) - this.eye) * ease(18);
      // on a wall he leans away from it
      const lean = this.wall ? -(this.wall.nx * Math.cos(this.yaw) - this.wall.nz * Math.sin(this.yaw)) * WALLRUN.tilt : 0;
      this.roll += ((this.sliding ? 0.045 : 0) - (this.strafe || 0) * 0.018 + lean - this.roll) * ease(12);
    }
    this.dip *= Math.exp(-dt * 9); this.recoil *= Math.exp(-dt * 9); this.shake *= Math.exp(-dt * 7); this.fovKick *= Math.exp(-dt * 9);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.8); this.healFlash = Math.max(0, this.healFlash - dt * 2); this.hurtT -= dt;
    const s = (b.onGround || this.wall) && !this.sliding ? Math.min(1, this.speed / 14) : 0, sh = this.shake * 0.05, r = () => (Math.random() - 0.5) * sh;
    c.position.set(b.pos.x + r(), b.pos.y + this.eye - Math.abs(Math.cos(this.bob)) * 0.055 * s - this.dip + r(), b.pos.z + r());
    c.rotation.set(clamp(this.pitch + this.recoil, -1.55, 1.55), this.yaw, this.roll + r() * 0.4);
    const fov = MOVE.fov + clamp((this.speed - 9) * 0.9, 0, 11);
    this.fov = (this.fov || MOVE.fov) + (fov - (this.fov || MOVE.fov)) * ease(8);
    c.fov = this.fov + this.fovKick; c.updateProjectionMatrix();
  }
}
