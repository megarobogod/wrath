// Endless mode: one square arena, and waves that never stop.
const HALF = 28;
const WAVES = [[3, 1], [4, 1], [4, 2], [5, 2], [6, 3], [6, 4], [7, 4]]; // [cyborgs, drones]

export class Endless {
  constructor(arena) {
    this.arena = arena;
    const spawn = (at) => [{ at, kind: 'spawn' }];
    this.room = arena.room({ x0: -HALF, x1: HALF, z0: -HALF, z1: HALF, walls: { n: spawn(8), e: spawn(8), s: spawn(-8), w: spawn(-8) } });
    arena.base = 0;
    arena.lid = 4.3; arena.limit = HALF;
    const m = arena.mat;
    for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      arena.block(x, 0, z, 3, 46, 3, m.wall);
      arena.block(x, 0, z, 3.6, 0.3, 3.6, m.dark, 2);
      for (const y of [6, 20, 34]) arena.block(x, y, z, 3.5, 0.6, 3.5, m.dark, 2, false);
    }
    for (const [x, z, w, d] of [[0, -16, 7, 0.9], [0, 16, 7, 0.9], [-19, 1, 0.9, 7], [19, -1, 0.9, 7], [-4, -3, 3.5, 0.9], [5, 4, 0.9, 3.5], [-20, -19, 4, 0.9], [20, 19, 4, 0.9]]) arena.block(x, 0, z, w, 1.05, d, m.dark, 1.05);
    arena.buildShaft();
  }
  // also called to start again after dying
  respawn(game) {
    game.enemies.reset(); game.enemies.kills = 0; game.salvage.clear(); game.fx.clearSplats(); game.time = 0;
    game.player.reset({ x: 0, y: 0, z: 8, yaw: 0 });
    this.wave = 0; this.waveT = 1.5;
  }
  update(dt, game) {
    if (game.enemies.list.length) { this.waveT = 3; return; }
    if (game.player.dead || (this.waveT -= dt) > 0) return;
    const [men, drones] = WAVES[Math.min(this.wave++, WAVES.length - 1)];
    game.enemies.spawn(this.room, men, drones);
    this.waveT = 3;
  }
}
