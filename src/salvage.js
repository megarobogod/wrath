// Salvage: the parts that come off what he destroys. They are the only way
// to get health back. Fist kills leave more of them.
import * as THREE from 'three';
import { audio } from './audio.js';
import { COL } from './fx.js';

// ---------- tuning ----------
export const SALVAGE = {
  fistParts: 5, shotgunParts: 2,  // parts left by each kind of kill
  heal: 7,                        // health per part
  life: 11,                       // seconds before a part goes dead
  settle: 0.4,                    // seconds before a part can be pulled in
  pull: 5.5,                      // metres away that he starts pulling parts in
  grab: 1.1,
};

const metal = new THREE.MeshStandardMaterial({ color: 0x9aa7b0, roughness: 0.3, metalness: 0.6 });
const cell = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 2.6, 3.4) });
const GEO = {
  drum: new THREE.CylinderGeometry(0.1, 0.1, 0.26, 10), band: new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10),
  plate: new THREE.BoxGeometry(0.3, 0.06, 0.22), line: new THREE.BoxGeometry(0.31, 0.065, 0.05),
};
function partMesh() {
  const g = new THREE.Group(), a = Math.random() < 0.5;
  g.add(new THREE.Mesh(a ? GEO.drum : GEO.plate, metal), new THREE.Mesh(a ? GEO.band : GEO.line, cell));
  return g;
}

export class Salvage {
  constructor(scene) { this.scene = scene; this.parts = []; }
  drop(pos, dir, count) {
    for (let i = 0; i < count; i++) {
      const m = partMesh();
      m.position.set(pos.x, Math.max(0.5, pos.y), pos.z);
      const a = Math.random() * 6.28, s = 1.5 + Math.random() * 2.5;
      this.scene.add(m);
      this.parts.push({ m, t: 0, still: false, pulled: false, v: new THREE.Vector3(Math.cos(a) * s + dir.x * 2, 4 + Math.random() * 2.5, Math.sin(a) * s + dir.z * 2) });
    }
  }
  clear() { for (const p of this.parts) this.scene.remove(p.m); this.parts.length = 0; }
  update(dt, game) {
    const pl = game.player, target = pl.chest;
    this.parts = this.parts.filter((p) => {
      p.t += dt;
      const pos = p.m.position, d = pos.distanceTo(target);
      // parts wait on the floor until he is damaged enough to need them
      if (!pl.dead && p.t > SALVAGE.settle && d < SALVAGE.pull && pl.hp < pl.maxHp) p.pulled = true;
      else if (pl.hp >= pl.maxHp) p.pulled = false;
      if (p.pulled) {
        p.still = false;
        p.v.lerp(target.clone().sub(pos).normalize().multiplyScalar(12 + pl.speed), Math.min(1, dt * 14));
        if (d < SALVAGE.grab) {
          pl.heal(SALVAGE.heal);
          game.fx.sparks(pos, new THREE.Vector3(0, 1, 0), 5, 2, COL.cold, 0.05);
          this.scene.remove(p.m);
          return false;
        }
      } else if (!p.still) p.v.y -= 18 * dt;
      if (!p.still) {
        const speed = p.v.length();
        const hit = speed > 0.01 && !p.pulled && game.arena.raycast(pos, p.v.clone().divideScalar(speed), speed * dt + 0.1);
        if (hit) {
          p.v.addScaledVector(hit.normal, -1.45 * p.v.dot(hit.normal)).multiplyScalar(0.75);
          if (p.v.length() < 1) p.still = true;
        } else pos.addScaledVector(p.v, dt);
        pos.y = Math.max(0.1, pos.y);
        p.m.rotation.x += dt * 7; p.m.rotation.y += dt * 5;
      } else p.m.rotation.y += dt * 1.5;
      const left = SALVAGE.life - p.t;
      p.m.visible = left > 3 || Math.sin(p.t * 22) > -0.2; // blinks before it goes dead
      if (left <= 0 && !p.pulled) { this.scene.remove(p.m); return false; }
      return true;
    });
  }
}
