// The two arms on screen: the bionic fist on the left, the shotgun on the
// right. Drawn in their own scene after the world so they never clip walls.
import * as THREE from 'three';
import { pixelTexture, plating, retro, rough } from './retro.js';
import { FIST, SHOTGUN } from './player.js';

const M = {
  plate: retro(0x8088a4), dark: retro(0x3c3646), rod: retro(0xffffff, plating),
  gun: retro(0x5c5868), grip: retro(0x7a3c20, rough), mark: retro(0xf03a18, rough),
  core: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.16) }),
};
const add = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); p.add(m); return m; };
const box = (p, mat, w, h, d, x, y, z, rx, ry, rz) => add(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
const rod = (p, mat, r, len, x, y, z, r2 = r, seg = 8) => add(p, new THREE.CylinderGeometry(r, r2, len, seg), mat, x, y, z, -Math.PI / 2, 0, 0);
const lerp = THREE.MathUtils.lerp, smooth = (x) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// a closed fist, knuckles towards -z
export function fistMesh(p, k) {
  box(p, M.dark, 0.12 * k, 0.1 * k, 0.12 * k, 0, 0, 0);
  box(p, M.plate, 0.128 * k, 0.03 * k, 0.11 * k, 0, 0.052 * k, 0.005 * k);
  for (let i = 0; i < 4; i++) {
    const x = (-0.048 + i * 0.032) * k;
    box(p, M.plate, 0.028 * k, 0.045 * k, 0.05 * k, x, 0.026 * k, -0.075 * k);
    box(p, M.dark, 0.026 * k, 0.045 * k, 0.045 * k, x, -0.02 * k, -0.07 * k);
  }
  box(p, M.plate, 0.035 * k, 0.036 * k, 0.09 * k, 0.07 * k, -0.018 * k, -0.035 * k, 0, 0.35, 0);
}
// a jagged star, drawn in 32 x 32 pixels
function flashTexture() {
  const edge = Array.from({ length: 12 }, (_, i) => (i % 2 ? 5 : 11 + Math.random() * 5));
  const reach = (x, y) => { const a = (Math.atan2(y - 15.5, x - 15.5) + Math.PI) / 6.2832 * 12, i = Math.floor(a) % 12, k = a % 1; return edge[i] * (1 - k) + edge[(i + 1) % 12] * k; };
  const r = (x, y) => Math.hypot(x - 15.5, y - 15.5) / reach(x, y);
  return pixelTexture(32, [255, 150, 30], (x, y) => (r(x, y) < 0.55 ? [1, [255, 255, 220]] : r(x, y) < 0.8 ? [1, [255, 220, 90]] : 1), (x, y) => (r(x, y) < 1 ? 255 : 0));
}

export class ViewModel {
  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xffd8c4, 0x54405c, 2.6));
    const key = new THREE.DirectionalLight(0xfff0d8, 3); key.position.set(-1, 3, 1); this.scene.add(key);
    this.light = new THREE.PointLight(0xffb070, 0, 3, 2); this.light.position.set(0.2, 0, -1); this.scene.add(this.light);
    // ---- the fist: too big, all pistons
    const f = this.fist = new THREE.Group();
    fistMesh(f, 1.35);
    rod(f, M.dark, 0.062, 0.12, 0, 0, 0.13);
    rod(f, M.core, 0.066, 0.018, 0, 0, 0.115);
    rod(f, M.plate, 0.088, 0.34, 0, 0, 0.35, 0.1, 8);
    rod(f, M.dark, 0.106, 0.04, 0, 0, 0.22, 0.106, 8);
    box(f, M.mark, 0.05, 0.012, 0.12, 0, 0.092, 0.34);
    this.pistons = [-1, 1].map((s) => rod(f, M.rod, 0.014, 0.2, s * 0.075, 0.055, 0.13));
    rod(f, M.dark, 0.055, 0.5, 0, -0.01, 0.75, 0.07);
    this.scene.add(f);
    // ---- the shotgun and the hand holding it
    const g = this.gun = new THREE.Group(); // turns about the trigger hand
    box(g, M.gun, 0.06, 0.085, 0.24, 0, 0.06, -0.1);
    rod(g, M.gun, 0.024, 0.42, 0, 0.082, -0.4);
    rod(g, M.dark, 0.018, 0.02, 0, 0.082, -0.605);
    rod(g, M.gun, 0.02, 0.34, 0, 0.034, -0.36);
    box(g, M.grip, 0.056, 0.05, 0.17, 0, 0.034, -0.35);
    box(g, M.mark, 0.062, 0.014, 0.1, 0, 0.08, -0.1);
    box(g, M.rod, 0.008, 0.014, 0.014, 0, 0.112, -0.58);
    box(g, M.grip, 0.045, 0.14, 0.055, 0, -0.02, 0.035, 0.45);
    this.lever = new THREE.Group(); this.lever.position.set(0, 0.02, -0.06); g.add(this.lever);
    box(this.lever, M.rod, 0.012, 0.012, 0.12, 0, -0.075, 0.04); box(this.lever, M.rod, 0.012, 0.075, 0.012, 0, -0.04, -0.02);
    this.flash = new THREE.Group(); this.flash.position.set(0, 0.082, -0.66); g.add(this.flash);
    const fm = new THREE.MeshBasicMaterial({ map: flashTexture(), color: new THREE.Color(2, 2, 2), alphaTest: 0.5, side: THREE.DoubleSide });
    add(this.flash, new THREE.PlaneGeometry(0.42, 0.42), fm, 0, 0, 0);
    add(this.flash, new THREE.PlaneGeometry(0.6, 0.18), fm, 0, 0, -0.2, 0, Math.PI / 2, 0);
    this.arm = new THREE.Group();
    this.hand = new THREE.Group(); this.arm.add(this.hand);
    fistMesh(this.hand, 0.8); this.hand.rotation.set(0.35, 0, 0); this.hand.position.set(0, -0.035, 0.035);
    rod(this.arm, M.dark, 0.034, 0.12, 0, -0.045, 0.12); rod(this.arm, M.plate, 0.05, 0.3, 0, -0.06, 0.29, 0.062, 8); rod(this.arm, M.dark, 0.05, 0.4, 0, -0.07, 0.6);
    this.arm.add(g);
    this.scene.add(this.arm);
    this.kick = 0; this.shots = 0; this.flashT = 0; this.sx = 0; this.sy = 0; this.time = 0;
  }
  resize(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }

  update(dt, p) {
    this.time += dt;
    const dy = THREE.MathUtils.clamp((p.yaw - (this.yaw ?? p.yaw)) / Math.max(dt, 1e-4) * 0.006, -0.09, 0.09), dp = THREE.MathUtils.clamp((p.pitch - (this.pitch ?? p.pitch)) / Math.max(dt, 1e-4) * 0.006, -0.09, 0.09);
    this.yaw = p.yaw; this.pitch = p.pitch;
    const e = 1 - Math.exp(-dt * 12);
    this.sx = lerp(this.sx, dy, e); this.sy = lerp(this.sy, -dp, e);
    if (p.shots !== this.shots) { if (p.shots > this.shots) { this.kick = 1; this.flashT = 0.05; this.flash.rotation.z = Math.random() * 6; } this.shots = p.shots; }
    this.kick *= Math.exp(-dt * 9); this.flashT -= dt;
    this.flash.visible = this.flashT > 0; this.light.intensity = this.flashT > 0 ? 9 : 0;
    const s = (p.body.onGround || p.wall) && !p.sliding ? Math.min(1, p.speed / 14) : 0;
    const bx = Math.sin(p.bob) * 0.024 * s, by = -Math.abs(Math.cos(p.bob)) * 0.03 * s + Math.sin(this.time * 1.4) * 0.003;
    const air = THREE.MathUtils.clamp(-p.body.vel.y * 0.006, -0.05, 0.05) - p.dip * 0.25;
    const down = p.dead ? 0.6 : 0;
    this.drop = lerp(this.drop || 0, down, 1 - Math.exp(-dt * 4));

    // arms rise into view when he's given them
    this.fistUp = lerp(this.fistUp ?? 0, p.hasFist ? 1 : 0, 1 - Math.exp(-dt * 7)); this.gunUp = lerp(this.gunUp ?? 0, p.hasGun ? 1 : 0, 1 - Math.exp(-dt * 7));
    this.fist.visible = this.fistUp > 0.02; this.arm.visible = this.gunUp > 0.02;
    // ---- the punch: draw back, drive through the middle of the screen, return
    let back = 0, out = 0; const t = p.punchT;
    if (t >= 0) {
      if (t < FIST.windup) back = smooth(t / FIST.windup);
      else { const u = t - FIST.windup; back = 1 - smooth(u / 0.04); out = smooth(u / 0.055) * (1 - smooth((u - 0.2) / 0.25)); }
    }
    this.grip = lerp(this.grip || 0, p.held ? 1 : 0, 1 - Math.exp(-dt * 12)); out = Math.max(out, this.grip * 0.8);
    const slide = this.slide = lerp(this.slide || 0, p.sliding ? 1 : 0, e);
    const f = this.fist;
    f.position.set(-0.35 + out * 0.32 - back * 0.05 + bx + this.sx, -0.26 + out * 0.18 - back * 0.03 + by + this.sy + air + slide * 0.05 - this.drop - (1 - this.fistUp) * 0.7, -0.98 - out * 0.3 + back * 0.3);
    f.rotation.set(0.24 + out * 0.2, -0.3 - out * 0.1, 0.35 - out * 1.2 + slide * 0.3);
    for (const r of this.pistons) r.position.z = 0.13 + back * 0.08 - out * 0.03;
    M.core.color.setRGB(3 + out * 9 + back * 5, 0.5 + out * 5, 0.16 + out * 3);

    // ---- the shotgun: kick, then one spin round the hand to load the next shell
    const since = SHOTGUN.cycle - p.gunT;
    const spin = p.gunT > 0 && p.shells > 0 ? smooth((since - 0.14) / 0.36) : 0;
    const re = p.reloadT > 0 ? 1 - p.reloadT / SHOTGUN.reload : 0, rl = p.reloadT > 0 ? smooth(re / 0.18) * (1 - smooth((re - 0.82) / 0.18)) : 0;
    const jolt = rl * Math.max(0, Math.sin(re * 6.283 * 6)) * 0.02, arc = Math.sin(spin * Math.PI);
    this.arm.position.set(0.33 + bx + this.sx - out * -0.07, -0.3 + by + this.sy + air + this.kick * 0.05 + arc * 0.05 - rl * 0.13 + jolt - this.drop - out * 0.06 - (1 - this.gunUp) * 0.7 - this.grip * 0.12, -0.7 + this.kick * 0.16 + out * 0.1);
    this.arm.rotation.set(0.04 + this.kick * 0.5 + rl * 0.55, 0.05 + rl * 0.5, -slide * 0.35 + rl * 0.35);
    this.gun.rotation.x = spin * Math.PI * 2;
    this.lever.rotation.x = -Math.sin(spin * Math.PI) * 0.9;
  }
}
