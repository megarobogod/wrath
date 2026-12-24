// A scripted player for testing: runs level 1 the way a decent player might.
// In the console of /?v=1#test :  (await import('/tools/pilot.js')).run(game)
export function run(game, { from = 0, limit = 420, god = false, until = 10 } = {}) {
  const P = game.player, K = game.input.keys, M = game.map, B = P.body;
  game.freeze = true; game.to(from);
  if (from === 0) game.restart(true);
  const press = (k) => game.input.pressed.add(k), log = [], stuck = [];
  let t = 0, stage = M.stage, began = 0, minHp = 100, deaths = 0, won = false, strafe = 1, strafeT = 0, lastProg = 0, progPos = B.pos.clone();
  const oldWin = game.win; game.win = () => { won = true; };
  const look = (x, y, z) => { const e = P.eyePos, dx = x - e.x, dy = y - e.y, dz = z - e.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return Math.hypot(dx, dz); };
  const to = (x, z, sprint = true) => { const d = look(x, P.eyePos.y, z); if (d > 0.4) { K.add('KeyW'); if (sprint) K.add('ShiftLeft'); } return d; };
  // line up with a doorway in a wall at z before walking through it
  const door = (x, z, on) => { if (Math.abs(B.pos.x - x) > 1 && B.pos.z < z + 3 && B.pos.z > z - 1) to(x, z + 3.5); else if (Math.abs(B.pos.x - x) > 1.2 && B.pos.z >= z + 3) to(x, z + 3); else to(x, on); };
  const jump = () => { if (B.onGround) press('Space'); };
  const fight = () => {
    const list = game.enemies.list; if (!list.length) return false;
    const near = [...list].sort((a, b) => a.pos.distanceTo(B.pos) - b.pos.distanceTo(B.pos)), e = near[0];
    if (e.boss) return boss(e);
    const d = look(e.eye.x, e.eye.y - (e.flies || e.machine ? 0 : 0.3), e.eye.z);
    K.add('KeyW'); K.add('ShiftLeft');
    if (d < 5 && P.fistWait <= 0) press('KeyF');
    game.input.fire = d < 8 && (e.flies || P.hp > 55 || P.fistWait > 0.2);
    // blocked by cover? hop it
    if (P.speed < 3 && B.onGround && t % 1 < 0.05) press('Space');
    if ((strafeT -= 1 / 60) < 0) { strafeT = 0.6; strafe = Math.random() < 0.5 ? 'KeyA' : 'KeyD'; }
    if (d > 7) K.add(strafe);
    return true;
  };
  const boss = (b) => {
    const d = look(b.pos.x, b.pos.y + 1.9, b.pos.z), open = b.act === 'stunned' || b.act === 'broken';
    if (b.waveR && Math.abs(Math.hypot(B.pos.x - b.waveAt.x, B.pos.z - b.waveAt.z) - b.waveR) < 3.5) jump();
    if (open) { K.add('KeyW'); K.add('ShiftLeft'); if (d < 5.5 && P.fistWait <= 0) press('KeyF'); game.input.fire = d < 7; return true; }
    game.input.fire = d < 9;
    if (b.act === 'wind' || b.act === 'charge') { K.add('KeyD'); K.add('ShiftLeft'); }
    else { // circle it at mid range
      K.add('KeyD'); K.add('ShiftLeft'); if (d > 13) K.add('KeyW'); if (d < 9) K.add('KeyS');
    }
    return true;
  };
  const parts = () => { // go and pick up salvage when hurt
    if (P.hp > 70) return false;
    const s = game.salvage.parts.filter((p) => Math.abs(p.m.position.y - B.pos.y) < 2).sort((a, b) => a.m.position.distanceTo(B.pos) - b.m.position.distanceTo(B.pos))[0];
    if (!s || s.m.position.distanceTo(B.pos) > 18) return false; to(s.m.position.x, s.m.position.z); return true;
  };
  let phase = 0;
  const steps = {
    0() {
      if (M.step <= 1) to(-4, 3.6); else if (M.step === 3) to(4, 3.6);
      else if (M.step === 2 || M.step === 4) fight();
      else if (M.step >= 6 && Math.abs(B.pos.x) > 1.2) to(0, Math.max(-6, B.pos.z + 1));
      else if (M.step >= 6) { const d = B.pos.z + 10; to(0, -20); if (d < 2.4) { K.delete('KeyW'); if (P.fistWait <= 0) press('KeyF'); } }
    },
    1() {
      const z = B.pos.z;
      if (z > -13.5) { to(0, -20); return; }
      if (z > -24) { to(0, z - 10); if (z < -17 && z > -24) { if (!P.sliding && z < -17.5) press('KeyC'); K.add('KeyC'); } return; }
      if (z > -28) { to(2.45, -29.5); if (z < -26.6) jump(); return; }
      look(2.2, P.eyePos.y, z - 12); P.yaw = 0; K.add('KeyW'); K.add('ShiftLeft'); if (z > -28.5) jump();
    },
    2() { if (!M.fight) to(0, -60); else if (!parts()) fight(); },
    3() {
      const p = B.pos;
      if (game.enemies.list.length && B.onGround && p.y > 5) { const e = game.enemies.list[0]; if (e.eye.distanceTo(P.eyePos) < 11) { look(e.eye.x, e.eye.y, e.eye.z); game.input.fire = true; } }
      if (p.y < 5.5) { if (B.onGround) { if (p.z > -94) door(0, -92, -96); else to(-6, -97); } else to(-6, -103); }
      else if (p.y < 12) {
        if (p.x < 3.5 && p.y < 7.8 && (B.onGround || phase === 1)) { const d = to(6.5, -110); if (p.x > -4.2 && p.x < -2.5) { jump(); phase = 1; } }
        else if (B.onGround) { phase = 0; to(6.5, -109); } else to(6, -103);
      } else if (p.x > 2.6) { to(-5, -104); if (p.x < 4.1) jump(); }
      else if (p.z > -112) to(-5, -112.5); else to(-5, -118);
      if (!B.onGround && p.y > 12) K.add('KeyW');
    },
    4() { if (B.pos.x < 4) { if (M.t < 2) return; } to(B.pos.x < 5.5 ? 5.6 : 12, -128); },
    5() {
      const p = B.pos;
      const e = game.enemies.list[0]; if (e && B.onGround && e.eye.distanceTo(P.eyePos) < 9) { look(e.eye.x, e.eye.y, e.eye.z); game.input.fire = true; if (P.shells) return; }
      const hug = p.x < 42 ? -131.35 : -124.65;
      if (p.x < 13 || (p.x > 38 && p.x < 42)) { to(p.x < 13 ? 13.2 : 42.2, hug); return; }
      P.yaw = -Math.PI / 2 + (B.onGround || !P.wall ? (p.z - hug) * (1) * 0.4 : 0); P.pitch = 0; K.add('KeyW'); K.add('ShiftLeft');
      if ((p.x > 15.4 && p.x < 17) || (p.x > 44.4 && p.x < 46)) jump();
    },
    6() { if (!M.fight) to(84, -128); else if (!parts()) fight(); },
    7() { const p = B.pos; if (M.riding) return; if (p.z > -140 && Math.abs(p.x - 99) < 8 && p.z > -136) to(p.x > 99 ? 106 : 92, -138); else door(99, -150, -157); },
    8() { if (!M.step) to(99, -171); else if (!parts() || M.boss.act === 'stunned') fight(); },
    9() { door(99, -204, -215); },
  };
  while (t < limit && !won && M.stage < until) {
    t += 1 / 60; K.clear(); game.input.fire = false;
    if (god) P.hp = Math.max(P.hp, 60);
    if (M.talk && P.held) { if (M.talk.over) press('KeyF'); else if (t % 0.4 < 0.017) press('Space'); }
    else if (!P.dead) { steps[M.stage](); if (K.has('KeyW') && P.speed < 2.5 && B.onGround && t % 0.5 < 0.02) { press('Space'); if (t % 2 < 1) K.add(strafe === 'KeyA' ? 'KeyA' : 'KeyD'); } }
    game.step(1 / 60);
    minHp = Math.min(minHp, P.hp);
    if (P.dead && P.deadT > 1) { deaths++; log.push(`  died in stage ${M.stage} at ${t.toFixed(0)}s` + (M.boss ? ` boss hp ${M.boss.hp | 0}` : '')); game.restart(); phase = 0; if (deaths > 6) break; }
    if (M.stage !== stage) { log.push(`stage ${stage}: ${(t - began).toFixed(1)}s, lowest hp ${minHp | 0}`); stage = M.stage; began = t; minHp = P.hp; phase = 0; lastProg = t; }
    if (B.pos.distanceTo(progPos) > 3) { progPos = B.pos.clone(); lastProg = t; }
    if (t - lastProg > 14 && !M.riding) { stuck.push(`stage ${stage} step ${M.step} at ${B.pos.toArray().map((n) => n.toFixed(1))} yaw ${P.yaw.toFixed(2)} enemies ${game.enemies.list.map((e) => e.constructor.name + e.pos.toArray().map((n) => n.toFixed(0))).join(' ')}`); break; }
  }
  K.clear(); game.input.fire = false; game.win = oldWin;
  return { won, time: +t.toFixed(0), stage: M.stage, deaths, kills: game.enemies.kills, log, stuck };
}
