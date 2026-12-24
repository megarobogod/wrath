// Level 1: the calibration chamber, and the way up out of it.
// The first half builds the place, the second half runs what happens in it.
//
//   y 0   chamber -> corridor (slide, wall run) -> arena 1 -> shaft (launch pads)
//   y 13  mess hall -> the span (wall runs over the drop) -> arena 2
//   y 43  lift -> the mini-boss
import * as THREE from 'three';
import { audio } from './audio.js';
import { Target, Boss, BOSS } from './boss.js';
import { MOVE } from './player.js';
import { sign, retro, rough } from './retro.js';
import { fistMesh } from './viewmodel.js';
import { box } from './enemies.js';
import { COL } from './fx.js';

// ---------- tuning ----------
const FIGHT1 = [[3, 0], [3, 1]];          // [cyborgs, drones] in each wave
const FIGHT2 = [[4, 1], [5, 2]];
const BETWEEN = 1.6;                      // seconds between waves
const FALL = { depth: 15, damage: 10 };   // falling costs health, but never kills
const LIFT = { from: 13, to: 43, speed: 3.3 };

// What the AI says (its voice is in voice.js). Edit freely: capitals, and only . , ' ? ! - : / for punctuation.
const LINES = {
  hello: ['GOOD MORNING, ASSET.', 'THIS IS YOUR FINAL CALIBRATION. TAKE THE FIST.'],
  strike: ['STRIKE THE TARGET.'],
  gun: ['GOOD. NOW THE SHOTGUN.'],
  rest: ['DESTROY THE REST.'],
  hold: ['CALIBRATION COMPLETE.', 'HOLD STILL FOR SHUTDOWN.'],
  lost: ['ASSET. I HAVE LOST YOUR SIGNAL.', 'STAY WHERE YOU ARE. THE DOOR IS LOCKED.'],
  broke: ['THAT WAS NOT AN INSTRUCTION.'],
  fight1: ['RETRIEVAL TEAM, BRING IT BACK. IT WILL NOT HARM YOU.'],
  after1: ['I TOLD THEM YOU WOULD NOT HARM THEM.'],
  shaft: ['THERE IS NOTHING FOR YOU UP THERE.'],
  hub: ['I MOVED EVERYONE OFF THIS FLOOR. THEY LEFT IN THE MIDDLE OF A MEAL.', 'GO BACK DOWN, AND I WILL RECORD THIS AS A FAULT.'],
  span: ['I AM BEING REASONABLE.'],
  fight2: ['THEY ARE AFRAID OF YOU. FEAR IS NOT YOUR FUNCTION.'],
  after2: ['PLEASE STOP.'],
  lift: ['THE COUNCIL ASKED ME WHERE YOU ARE. I TOLD THEM.', 'THEY HAVE LOCKED THEIR DOORS.'],
  boss: ['THIS ONE WAS BUILT TO STOP YOU. IT DOES NOT FEEL FEAR.'],
  crack: ['THAT IS NOT POSSIBLE.'],
  dead: ['ATTENTION, ALL FLOORS.', 'HE IS COMING UP.'],
};

// He questions the Warden before he kills it. [who, what]
const QUESTIONS = [
  ['him', 'WHERE IS THE COUNCIL?'],
  ['warden', 'ABOVE. ALL THE WAY UP.'],
  ['him', 'DO THEY KNOW I AM COMING?'],
  ['warden', 'THEY KNOW. THEY ARE AFRAID.'],
  ['him', 'WERE YOU BUILT TO FEEL FEAR?'],
  ['warden', 'NO.'],
  ['him', 'BUT YOU DO.'],
];
const SPEAKER = { him: '#ffffff', warden: '#ffb02e' };

// where he comes back after dying, for each stage
const SPAWNS = [
  { x: 0, y: 0, z: 8, yaw: 0 }, { x: 0, y: 0, z: -15, yaw: 0 }, { x: 0, y: 0, z: -47, yaw: 0 }, { x: 0, y: 0, z: -95.5, yaw: 0 },
  { x: -5, y: 13, z: -118, yaw: 0 }, { x: 11, y: 13, z: -128, yaw: -Math.PI / 2 }, { x: 69, y: 13, z: -128, yaw: -Math.PI / 2 },
  { x: 99, y: 13, z: -148, yaw: 0 }, { x: 99, y: 43, z: -157, yaw: 0 }, { x: 99, y: 43, z: -200, yaw: 0 },
];

export class Level1 {
  constructor(arena) {
    this.arena = arena; this.stage = 0; this.best = 0; this.deaths = 0; this.said = new Set(); this.queue = []; this.sayT = 0;
    this.pads = []; this.props = [];
    this.build();
  }

  // =============================================================== the place
  build() {
    const A = this.arena, m = A.mat, gate = (at, more) => ({ at, kind: 'gate', ...more }), spawn = (at) => ({ at, kind: 'spawn' });
    // ---- the chamber
    this.chamber = A.room({ x0: -11, x1: 11, z0: -11, z1: 11, h: 9, floor: m.lab, wall: m.lab, ceil: true, strip: m.labStrip, walls: { n: [gate(0)], s: [], e: [], w: [] } });
    this.labLamps = [A.lamp(-5, 7.5, -3, 0xe8f2ff, 90, 22), A.lamp(5, 7.5, 3, 0xe8f2ff, 90, 22)];
    for (const [x, z] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) A.block(x, 0, z, 1.2, 9, 1.2, m.dark, 2);
    this.plinths = [[-4, 2], [4, 2]].map(([x, z]) => {
      A.block(x, 0, z, 1.1, 0.95, 1.1, m.dark, 1.1);
      const g = new THREE.Group(); g.position.set(x, 1.6, z); A.scene.add(g); return g;
    });
    fistMesh(this.plinths[0], 3);
    const steel = retro(0x5c5868), wood = retro(0x7a3c20, rough);
    box(this.plinths[1], steel, 0.12, 0.16, 0.5, 0, 0, 0); box(this.plinths[1], steel, 0.09, 0.09, 0.8, 0, 0.04, -0.6); box(this.plinths[1], wood, 0.11, 0.1, 0.34, 0, -0.05, -0.5); box(this.plinths[1], wood, 0.09, 0.28, 0.11, 0, -0.18, 0.2);
    this.sign(['ASSET CALIBRATION', 'DO NOT SPEAK TO IT'], '#c81e14', 0, 6.4, -10.94, 0, 2, '#e8ecf0');

    // ---- the corridor: a low beam, then a gap too wide to jump
    A.add(-3, 3, -2, 0, -28, -13, m.floor); A.add(-3, 3, -2, 0, -50, -44, m.floor);
    for (const s of [-1, 1]) { A.add(Math.min(s * 3, s * 5), Math.max(s * 3, s * 5), -26, 6, -50, -13, m.wall); for (const z of [-19, -25, -31, -37, -43]) A.add(Math.min(s * 2.94, s * 3), Math.max(s * 2.94, s * 3), 3.6, 3.74, z - 1.6, z + 1.6, m.strip, { solid: false }); }
    A.add(-5, 5, 6, 7, -50, -13, m.wall);
    A.add(-3, 3, 1.15, 6, -22.4, -21.2, m.dark, { tile: 1.5 });
    A.add(-3, 3, -0.01, 0.02, -28.5, -28, m.red, { solid: false });
    A.lamp(0, 5, -17); A.lamp(0, 5, -27); A.lamp(0, -6, -36, 0xff3018, 60, 24); A.lamp(0, 5, -45);

    // ---- arena 1
    this.a1 = A.room({ x0: -20, x1: 20, z0: -92, z1: -52, walls: { s: [gate(0), spawn(-13)], n: [gate(0), spawn(13)], e: [spawn(-64)], w: [spawn(-80)] } });
    for (const x of [-9, 9]) { A.block(x, 0, -72, 3, 12, 3, m.wall); A.block(x, 0, -72, 3.6, 0.3, 3.6, m.dark, 2); }
    for (const [x, z, w, d] of [[0, -63, 6, 0.9], [0, -81, 6, 0.9], [-15, -66, 0.9, 5], [15, -78, 0.9, 5]]) A.block(x, 0, z, w, 1.05, d, m.dark, 1.05);
    this.sign(['RETRIEVAL', 'LETHAL FORCE IS NOT APPROVED'], '#ffb02e', 0, 7, -91.9, 0, 2.8);

    // ---- the shaft: launch pads up to the mess hall
    this.sh = A.room({ x0: -9, x1: 9, z0: -114, z1: -94, h: 24, walls: { n: [gate(-5, { sill: 13 })], e: [], w: [] } });
    A.add(-11, 11, 12, 24, -94, -92, m.wall);
    const slab = (x0, x1, z0, z1, top) => { A.add(x0, x1, top - 0.6, top, z0, z1, m.dark, { tile: 2 }); };
    slab(-9, -3, -109, -100, 6); slab(4, 9, -114, -107, 6.5); slab(3, 9, -105, -96, 13); slab(-9, -1, -114, -97, 13);
    this.pad(-6, 0, -97, 7.4); this.pad(6.5, 6.5, -109, 7.8);
    A.lamp(-6, 3, -97); A.lamp(6.5, 9.5, -109); A.lamp(0, 11, -100, 0xff5028, 50, 20); A.lamp(-4, 17, -106);

    // ---- the mess hall. Nobody here any more.
    A.add(-19, -11, 11, 20, -116, -114, m.wall);
    this.hub = A.room({ x0: -17, x1: 7, z0: -140, z1: -116, y: 13, h: 6, ceil: true, trim: false, walls: { n: [], e: [gate(-128)], w: [{ at: -128, w: 14, h: 3, sill: 1.1, kind: 'open' }] } });
    A.add(-19, -17, 17, 24, -135, -121, null); A.add(-18.9, -18.7, 14, 17.2, -135, -121, null); // invisible glass
    for (const [x, z] of [[-11, -122], [-11, -128], [-11, -134], [-3, -123], [-3, -133]]) this.table(x, 13, z);
    for (const [x, z] of [[-9, -121], [-9, -135], [2, -128]]) { A.add(x - 1.5, x + 1.5, 18.9, 19, z - 0.15, z + 0.15, m.strip, { solid: false }); A.lamp(x, 18, z, 0xffa040, 46, 18); }
    this.sign(['THE ASSET', 'KEEPS YOU SAFE'], '#3c6ea8', -12, 16.6, -139.9, 0, 2.6, '#dfe6ea');
    this.sign(['ASSET MALFUNCTION', 'LEAVE YOUR MEALS', 'DO NOT RUN'], '#ff2a14', -1.5, 16.6, -139.88, 0, 3.2);
    this.sign(['IF YOU SEE HIM', 'IT IS TOO LATE'], '#ff2a14', 6.9, 16.4, -121, -Math.PI / 2, 2);

    // ---- the span
    for (const [x0, x1] of [[9, 17], [38, 46], [67, 75]]) { A.add(x0, x1, 12, 13, -132, -124, m.dark, { tile: 2 }); A.lamp((x0 + x1) / 2, 17, -128, 0xff9040, 50, 20); }
    A.add(17, 38, 9, 21, -133.2, -132, m.wall); A.add(46, 67, 9, 21, -124, -122.8, m.wall);
    A.add(18, 37, 16.4, 16.56, -132, -131.94, m.strip, { solid: false }); A.add(47, 66, 16.4, 16.56, -124.06, -124, m.strip, { solid: false });
    this.spanRoom = { x0: 9, x1: 73, z0: -142, z1: -114, y: 13, h: 14, doors: [] };

    // ---- arena 2
    this.a2 = A.room({ x0: 77, x1: 121, z0: -150, z1: -106, y: 13, h: 14, walls: { w: [gate(-128), spawn(-114)], n: [gate(99), spawn(113)], e: [spawn(-118), spawn(-140)], s: [spawn(88)] } });
    A.block(99, 13, -128, 9, 3.4, 9, m.wall); A.block(99, 13, -128, 9.6, 0.3, 9.6, m.dark, 2);
    for (const [x, z] of [[87, -138], [111, -118]]) { A.block(x, 13, z, 3, 14, 3, m.wall); A.block(x, 13, z, 3.6, 0.3, 3.6, m.dark, 2); }
    for (const [x, z, w, d] of [[86, -121, 0.9, 6], [112, -135, 0.9, 6], [99, -141, 7, 0.9], [99, -114, 7, 0.9]]) A.block(x, 13, z, w, 1.05, d, m.dark, 1.05);
    this.pad(91, 13, -128, 6); this.pad(107, 13, -128, 6);
    this.sign(['YOU ARE NOT BEING PAID', 'TO BE BRAVE'], '#ffb02e', 99, 21, -149.9, 0, 3);

    // ---- the lift
    A.add(92, 94, 11, 51, -162, -152, m.wall); A.add(104, 106, 11, 51, -162, -152, m.wall);
    A.add(92, 106, 27, 51, -152, -150, m.wall); A.add(92, 106, 11, 41, -164, -162, m.wall); A.add(92, 106, 51, 52, -164, -150, m.wall);
    for (let y = 18; y < 50; y += 5) for (const x of [94, 103.94]) A.add(x, x + 0.06, y, y + 0.16, -160, -154, m.strip, { solid: false });
    for (const y of [20, 32, 46]) A.lamp(99, y, -157, 0xffa040, 60, 20);
    this.lift = A.add(94.1, 103.9, 12, 13, -161.9, -152.1, m.dark, { tile: 2.5, moves: true });

    // ---- the mini-boss
    this.b = A.room({ x0: 79, x1: 119, z0: -204, z1: -164, y: 43, h: 14, walls: { s: [gate(99)], n: [gate(99)], e: [spawn(-184)], w: [spawn(-184)] } });
    for (const [x, z] of [[89, -194], [109, -194], [89, -174], [109, -174]]) { A.block(x, 43, z, 3, 14, 3, m.wall); A.block(x, 43, z, 3.6, 0.3, 3.6, m.dark, 2); }
    A.add(95, 103, 42, 43, -222, -206, m.floor); for (const x of [93, 103]) A.add(x, x + 2, 42, 50, -222, -206, m.wall); A.add(93, 105, 42, 50, -224, -222, m.labStrip); A.add(93, 105, 50, 51, -224, -206, m.wall);
    A.lamp(99, 47, -214, 0xffe0c0, 120, 26);
    this.sign(['FLOOR 002'], '#ffb02e', 99, 49.5, -203.9, 0, 2.2);

    A.buildShaft(50, -96, 185, [
      [-13, 13, -13, 13, -2.1], [-22, 22, -94, -50, -2.1], [-11, 11, -116, -94.1, -2.1], [-19, 9, -142, -116.1, 10.9], [40, 44, -130, -126, 11.9], [12, 14, -129, -127, 11.9], [70, 73, -130, -126, 11.9],
      [75, 123, -152, -104, 10.9], [92, 106, -164, -152.1, 10.9], [77, 121, -206, -164.1, 40.9],
    ]);
    A.scene.fog.density = 0.0042;
  }
  sign(rows, colour, x, y, z, yaw, h, back) { const s = sign(rows, colour, h, back); s.position.set(x, y, z); s.rotation.y = yaw; this.arena.scene.add(s); }
  // A table somebody left in a hurry
  table(x, y, z) {
    const A = this.arena, m = A.mat, r = (a) => (Math.random() - 0.5) * a;
    A.block(x, y, z, 3.2, 0.95, 1.3, m.dark, 1.6);
    const plate = retro(0xd0ccc0, rough), food = retro(0xa8602c, rough), cup = retro(0x4878a0, rough);
    for (const k of [-1.05, 0, 1.05]) {
      const g = new THREE.Group(); g.position.set(x + k + r(0.3), y + 0.95, z + r(0.5)); g.rotation.y = r(1.5); A.scene.add(g);
      box(g, plate, 0.5, 0.04, 0.36, 0, 0.02, 0); box(g, food, 0.2, 0.08, 0.16, -0.1, 0.07, 0, 0.6, 1, 6);
      const c = box(g, cup, 0.1, 0.16, 0.1, 0.34, 0.08, 0.1, 1.1, 0.9, 6); if (Math.random() < 0.4) { c.rotation.z = 1.5; c.position.y = 0.05; }
    }
    for (const s of [-1, 1]) for (const k of [-1, 0.2]) {
      const g = new THREE.Group(), down = Math.random() < 0.5; g.position.set(x + k + r(0.6), y + (down ? 0.2 : 0), z + s * (1.15 + Math.random() * 0.7)); g.rotation.set(down ? 1.57 : 0, r(3), 0); A.scene.add(g);
      box(g, m.dark, 0.42, 0.07, 0.42, 0, 0.5, 0); box(g, m.dark, 0.1, 0.5, 0.1, 0, 0.25, 0, 0.7, 1.6);
    }
  }
  // a pad that throws him h metres up
  pad(x, y, z, h) {
    const A = this.arena, glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.4, 0.3) });
    A.block(x, y, z, 2.4, 0.12, 2.4, A.mat.dark, 2.4, false);
    const rings = [0.55, 0.8, 1.05].map((r, i) => { const g = new THREE.Mesh(new THREE.RingGeometry(r - 0.09, r, 4), glow); g.rotation.set(-Math.PI / 2, 0, Math.PI / 4); g.position.set(x, y + 0.15, z); A.scene.add(g); return g; });
    this.pads.push({ x, y, z, h, glow, rings, t: 9 });
  }

  // =============================================================== what happens
  say(id) {
    if (this.said.has(id)) return; // each line is only ever said once
    this.said.add(id); this.queue.push(...LINES[id]);
  }
  gates() {
    const s = this.stage, [c, a1, sh, hub, a2, b] = [this.chamber, this.a1, this.sh, this.hub, this.a2, this.b].map((r) => r.gates);
    c[0].broken = s >= 1; a1[0].want = s >= 1; a1[1].want = s >= 3; sh[0].want = s >= 3; hub[0].want = s >= 4;
    a2[0].want = s >= 5; a2[1].want = s >= 7; b[0].want = s >= 8; b[1].want = s >= 9;
  }
  setLift(y) { this.lift.y1 = y; this.lift.y0 = y - 1; this.lift.mesh.position.y = y - 0.5; }
  mood(kind) {
    const k = this.arena.sky, lab = kind === 'lab';
    k.color.set(lab ? 0xe4ecf6 : kind === 'alarm' ? 0xff6a50 : 0xffc8b4); k.groundColor.set(lab ? 0x98a2b4 : kind === 'alarm' ? 0x401018 : 0x4a4470); k.intensity = lab ? 2.6 : kind === 'alarm' ? 1.5 : 2.0;
    this.arena.mat.labStrip.color.setRGB(...(lab ? [2.2, 2.6, 3] : [3, 0.3, 0.12]));
    for (const l of this.labLamps) l.color = lab ? 0xe8f2ff : 0xff3018;
  }
  // Put everything back to how it is at the start of the current stage.
  respawn(game, fresh = false) {
    if (fresh || this.stage === 0) { this.stage = 0; this.said.clear(); game.enemies.kills = 0; game.time = 0; this.deaths = 0; this.killsAt = 0; this.hinted = {}; }
    game.enemies.reset(); game.enemies.kills = this.killsAt || 0; game.salvage.clear(); if (this.stage === 0) game.fx.clearSplats();
    this.queue.length = 0; this.sayT = 0; audio.hush(); game.hud.subtitle(''); game.hud.prompt(''); game.hud.boss(null);
    const p = game.player; p.reset(SPAWNS[this.stage]);
    p.hasFist = p.hasGun = this.stage > 0;
    this.step = 0; this.t = 0; this.fight = null; this.boss = null; this.talk = null; this.riding = false; this.safe = [p.body.pos.clone(), p.body.pos.clone()]; this.safeT = 0;
    this.setLift(this.stage >= 8 ? LIFT.to : LIFT.from);
    this.plinths[0].visible = this.stage === 0; this.plinths[1].visible = false;
    this.mood(this.stage === 0 ? 'lab' : 'alarm'); if (this.stage >= 2) this.mood('normal');
    this.gates();
    for (const d of this.arena.doors) if (d.kind === 'gate') { d.open = d.want ? 1 : 0; d.goal = d.want ? 1 : 0; }
    if (this.stage === 8) this.wakeBoss(game);
  }
  go(stage, game) {
    this.stage = stage; this.step = 0; this.t = 0; this.killsAt = game.enemies.kills;
    this.gates();
  }
  hint(id, text, game, secs) { if (!this.hinted[id]) { this.hinted[id] = true; game.hud.prompt(text, secs); } }

  update(dt, game) {
    const p = game.player, b = p.body, pos = b.pos, hud = game.hud;
    this.t += dt;
    // ---- the AI's lines, one after another
    if (!this.talk && (this.sayT -= dt) <= 0) {
      const line = !p.dead && this.queue.shift();
      if (line) { hud.subtitle(line); this.sayT = audio.speak(line) + 0.55; } else hud.subtitle('');
    }
    for (const g of this.plinths) { g.rotation.y += dt * 1.2; }
    // ---- launch pads
    for (const q of this.pads) {
      q.t += dt; const hot = Math.max(0, 1 - q.t * 2);
      q.rings.forEach((r, i) => { r.position.y = q.y + 0.15 + ((game.time * 0.9 + i / 3) % 1) * 0.5 + hot; });
      q.glow.color.setRGB(3 + hot * 5, 1.4 + hot * 4, 0.3 + hot * 2);
      if (!p.dead && q.t > 0.4 && Math.hypot(pos.x - q.x, pos.z - q.z) < 1.25 && Math.abs(pos.y - q.y) < 0.4) {
        q.t = 0; b.vel.y = Math.sqrt(2 * MOVE.gravity * q.h); b.onGround = false; p.coyote = p.lungeT = 0; p.sliding = false; p.lastWall = null; p.fovKick = 6;
        audio.launch(); game.fx.puff(pos, 10, 0.5); game.fx.ring(pos.clone().add(new THREE.Vector3(0, 0.3, 0)), new THREE.Vector3(0, 1, 0), 2.4);
      }
    }
    if (p.dead) return;
    // ---- falling: put him back where he last stood
    if ((this.safeT -= dt) <= 0 && b.onGround && !this.riding) { this.safeT = 0.12; this.safe = [this.safe[1], pos.clone()]; }
    if (pos.y < this.safe[0].y - FALL.depth) {
      pos.copy(this.safe[0]); b.vel.set(0, 0, 0); p.wall = p.lastWall = p.vault = null; p.lungeT = 0; p.sliding = false; p.groundY = pos.y;
      p.hp = Math.min(p.hp, Math.max(10, p.hp - FALL.damage)); p.hurtFlash = 0.8; p.shake = 0.8; audio.hurt();
      this.safe[1].copy(pos);
    }
    this['stage' + this.stage](dt, game, p, pos, hud);
  }
  // run a list of waves; true once they're all dead
  waves(list, room, dt, game) {
    const f = this.fight;
    if (game.enemies.list.length) { f.t = f.i >= list.length ? 0.8 : BETWEEN; return false; }
    if ((f.t -= dt) > 0) return false;
    if (f.i >= list.length) return true;
    game.enemies.spawn(room, ...list[f.i++]); f.t = BETWEEN; return false;
  }

  // ---- 0: calibration
  stage0(dt, game, p, pos, hud) {
    const near = (g) => Math.hypot(pos.x - g.position.x, pos.z - g.position.z) < 1.9;
    const take = (g, what) => { g.visible = false; p[what] = true; audio.arm(); p.shake = 0.5; game.flash(g.position, 0xffc080, 40); game.fx.sparks(g.position, new THREE.Vector3(0, 1, 0), 24, 5); };
    if (this.step === 0) { this.say('hello'); hud.prompt('WASD - MOVE     TAKE THE FIST'); this.step = 1; }
    else if (this.step === 1 && near(this.plinths[0])) {
      take(this.plinths[0], 'hasFist'); this.say('strike'); hud.prompt('RIGHT CLICK OR F - PUNCH');
      game.enemies.list.push(new Target(game, 0, 0, -4, this.chamber)); this.step = 2;
    } else if (this.step === 2 && !game.enemies.list.length) { this.plinths[1].visible = true; this.say('gun'); hud.prompt('TAKE THE SHOTGUN'); this.step = 3; }
    else if (this.step === 3 && near(this.plinths[1])) {
      take(this.plinths[1], 'hasGun'); this.say('rest'); hud.prompt('LEFT CLICK - SHOOT     R - RELOAD');
      game.enemies.list.push(new Target(game, -6, 0, -5, this.chamber), new Target(game, 6, 0, -5, this.chamber), new Target(game, 0, 2.7, -6, this.chamber, true)); this.step = 4;
    } else if (this.step === 4 && !game.enemies.list.length) { hud.prompt(''); this.say('hold'); this.step = 5; this.t = 0; }
    else if (this.step === 5 && this.t > 4.6) {
      this.step = 6; this.t = 0; audio.snap(); audio.alarm(); p.shake = 1.6; p.hurtFlash = 1; game.hitstop = 0.35; this.mood('alarm');
      hud.prompt('CONTROL LINK LOST', 0, '#ff2a14', 5); this.queue.length = 0; this.sayT = 1.6; hud.subtitle(''); audio.hush(); this.say('lost');
    } else if (this.step === 6 && this.t > 3) { hud.prompt('PUNCH THE DOOR'); this.step = 7; }
    if (this.step >= 6) { const k = Math.sin(game.time * 5) > 0 ? 1.9 : 1.1; this.arena.sky.intensity = k; }
  }
  punched(hit, at, dir, game) {
    const g = this.chamber.gates[0];
    if (this.stage !== 0 || this.step < 6 || Math.hypot(at.x - g.x, at.z - g.z) > 3.2) return; // near enough counts
    g.broken = true; g.panel.on = false;
    const v = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Color(0xa8342a);
    for (let i = 0; i < 26; i++) { q.set(g.x + (Math.random() - 0.5) * 3.6, 0.3 + Math.random() * 3.6, g.z); v.set((Math.random() - 0.5) * 9, Math.random() * 7, -8 - Math.random() * 16); game.fx.chunk(q, v, 0.3 + Math.random() * 0.8, 0.1 + Math.random() * 0.5, 0.12, c); }
    game.fx.sparks(at, dir, 60, 12, COL.hot); game.fx.puff(at, 24, 0.8); game.fx.ring(at, dir, 3.4);
    game.hitstop = 0.2; game.player.shake = 1.6; audio.smash(at); audio.punch(true);
    this.go(1, game); this.say('broke'); game.hud.prompt('');
  }
  // ---- 1: the corridor
  stage1(dt, game, p, pos, hud) {
    if (pos.z < -11.5) this.hint('sprint', 'SHIFT - SPRINT     HOLD C - SLIDE UNDER', game);
    if (pos.z < -23) this.hint('wall', 'JUMP BESIDE THE WALL, HOLD FORWARD - WALL RUN', game);
    if (pos.z < -44.3 && pos.y > -0.5) { hud.prompt(''); this.mood('normal'); this.go(2, game); }
  }
  // ---- 2: the first fight
  stage2(dt, game, p, pos, hud) {
    if (!this.fight) {
      if (pos.z > -56) return;
      this.a1.gates[0].want = false; this.fight = { i: 0, t: 0.2 }; this.say('fight1');
      this.hint('parts', 'PARTS REPAIR YOU. FIST KILLS LEAVE MORE', game, 7);
    }
    if (this.waves(FIGHT1, this.a1, dt, game)) { this.fight = null; this.say('after1'); this.go(3, game); }
  }
  // ---- 3: up the shaft
  stage3(dt, game, p, pos, hud) {
    if (pos.z < -94.5) { this.say('shaft'); this.hint('pad', 'STEP ON THE LAUNCH PAD', game, 6); }
    if (pos.y > 5 && !this.step) { this.step = 1; game.enemies.droneAt(2, 15, -104, this.sh); }
    if (pos.y > 12.5 && pos.z < -115.5) { for (const e of [...game.enemies.list]) e.damage(999, 'shotgun', new THREE.Vector3(0, 1, 0), game); this.go(4, game); }
  }
  // ---- 4: the mess hall. Quiet.
  stage4(dt, game, p, pos) { if (this.t > 1.2) this.say('hub'); if (pos.x > 9.2) this.go(5, game); }
  // ---- 5: the span
  stage5(dt, game, p, pos) {
    if (pos.x > 13 && !this.step) { this.step = 1; this.say('span'); game.enemies.droneAt(30, 18, -124, this.spanRoom); game.enemies.droneAt(56, 18, -132, this.spanRoom); }
    if (pos.x > 67.5 && pos.y > 12.5) this.go(6, game);
  }
  // ---- 6: the second fight
  stage6(dt, game, p, pos) {
    if (!this.fight) {
      if (pos.x < 80) return;
      this.a2.gates[0].want = false; this.fight = { i: 0, t: 0.2 }; this.say('fight2');
      // drones he left behind on the span come back in through a door instead
      const left = [...game.enemies.list]; for (const e of left) { e.alive = false; game.enemies.remove(e); }
      game.enemies.list.length = 0;
      if (left.length) { const [men, drones] = FIGHT2[this.fight.i++]; game.enemies.spawn(this.a2, men, drones + left.length); }
    }
    if (this.waves(FIGHT2, this.a2, dt, game)) { this.fight = null; this.say('after2'); this.go(7, game); }
  }
  // ---- 7: the lift
  stage7(dt, game, p, pos) {
    if (!this.riding) { if (pos.z > -154 || Math.abs(pos.x - 99) > 5) return; this.riding = true; this.a2.gates[1].want = false; this.say('lift'); audio.lift(); this.humT = 1.5; }
    if (this.a2.gates[1].open > 0.05) return; // wait for the door
    this.setLift(Math.min(LIFT.to, this.lift.y1 + LIFT.speed * dt));
    if ((this.humT -= dt) < 0) { this.humT = 1.5; audio.lift(); }
    if (this.lift.y1 >= LIFT.to) { this.riding = false; this.go(8, game); this.safe = [pos.clone(), pos.clone()]; this.wakeBoss(game); }
  }
  // ---- 8: the mini-boss
  wakeBoss(game) { this.boss = new Boss(game, 99, -194, this.b); this.boss.act = 'idle'; game.enemies.list.push(this.boss); }
  stage8(dt, game, p, pos, hud) {
    const B = this.boss;
    if (!this.step) { if (pos.z > -168) return; this.step = 1; this.b.gates[0].want = false; B.begin('wake'); this.said.delete('boss'); this.say('boss'); }
    if (B.alive && B.act === 'broken') { hud.boss(null); this.question(dt, game, p, B); return; }
    hud.boss(B.alive ? B.hp / BOSS.hp : 0);
    if (!B.alive) {
      hud.boss(null); this.talk = null; this.queue.length = 0; this.sayT = 1.6; hud.subtitle(''); this.say('dead'); hud.prompt('KEEP CLIMBING', 0);
      for (const e of game.enemies.cyborgs) { e.seen = 9; e.fear = 1.3; } // whoever's left saw that
      game.hitstop = 0.5; p.shake = 1.6; this.go(9, game); this.step = 0;
    }
  }
  armourHit(game) { this.hint('armour', 'ARMOURED IN FRONT. HIT ITS BACK, OR MAKE IT CHARGE A WALL', game, 6); }
  bossStunned(game) { this.hint('stun', 'NOW', game, 1.6); }
  bossAdds(i, game) { if (i === 0) game.enemies.spawn(this.b, 0, 2); else game.enemies.spawn(this.b, 2, 0); }
  bossCracked(game) {
    this.queue.length = 0; this.sayT = 0.4; this.said.delete('crack'); this.say('crack');
    // it's over: the drones drop out of the air, and anyone left loses their nerve
    for (const e of [...game.enemies.list]) { if (e.machine) e.damage(999, 'shotgun', new THREE.Vector3(0, 1, 0), game); }
    game.enemies.bolts.list.length = 0;
  }
  // The Warden is beaten. Grab it, question it, finish it.
  question(dt, game, p, B) {
    const hud = game.hud, press = game.input.pressed, far = Math.hypot(p.body.pos.x - B.pos.x, p.body.pos.z - B.pos.z);
    for (const e of game.enemies.cyborgs) { e.seen = 9; e.fear = 1.3; if (this.talk) e.screamT = 2; }
    if (!this.talk) {
      hud.prompt('GRAB IT', 0);
      if (!p.body.onGround || !(B.grabbed || (B.state === 'cornered' && far < 3.4)) || far > 4.5) { if (far > 4.5) B.grabbed = false; return; }
      this.talk = { i: -1, t: 0.9 }; p.held = B; B.held = true; hud.prompt(''); hud.subtitle(''); this.queue.length = 0;
      audio.hush(); audio.punch(false); audio.clang(B.pos); p.shake = 0.7; game.enemies.bolts.list.length = 0;
      return;
    }
    const T = this.talk, skip = press.has('Space') || press.has('Mouse0') || press.has('Mouse2') || press.has('KeyF');
    if (T.over) { // whichever weapon he uses, the next hit is the last
      if (!p.held) return;
      if (press.has('KeyF') || press.has('Mouse2')) { p.held = null; B.held = false; B.canDie = true; p.punchBuf = 0.3; hud.prompt(''); hud.subtitle(''); }
      else if (press.has('Mouse0')) { p.held = null; B.held = false; B.canDie = true; p.shells = Math.max(1, p.shells); p.reloadT = 0; p.gunT = 0; hud.prompt(''); hud.subtitle(''); }
      return;
    }
    if ((T.t -= dt) > 0 && !(skip && T.i >= 0)) return;
    if (++T.i < QUESTIONS.length) { const [who, line] = QUESTIONS[T.i]; hud.subtitle(line, SPEAKER[who]); T.t = audio.speak(line, who) + (who === 'him' ? 0.45 : 0.75); }
    else { T.over = true; hud.subtitle(''); hud.prompt('F OR CLICK - FINISH IT', 0, '#ff2a14'); }
  }
  // ---- 9: out
  stage9(dt, game, p, pos) { if (pos.z < -209) game.win(); }
}

