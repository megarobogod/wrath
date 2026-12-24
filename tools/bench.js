// Measures difficulty with a sloppy player: wobbly aim, slow reactions, random dodging.
// In the console of /?v=1#test :  (await import('/tools/bench.js')).bench(game)
export function bench(game, { fights = 24, shots = 60 } = {}) {
  const P = game.player, K = game.input.keys, r = Math.random, avg = (l) => +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(0);
  game.freeze = true;
  const face = (e, low, ax, ay) => { const c = e.eye.clone().sub(P.eyePos), L = Math.hypot(c.x, c.z); P.yaw = Math.atan2(-c.x, -c.z) + ax; P.pitch = Math.atan2(c.y - low, L) + ay; return L; };
  let won = 0; const time = [], left = [];
  for (let i = 0; i < fights; i++) {
    game.to(8); P.body.pos.set(99, 43, -171);
    const B = game.map.boss; let t = 0, ax = 0, ay = 0, side = 'KeyD';
    while (t < 150 && !P.dead && B.act !== 'broken' && B.alive) {
      t += 1 / 60; K.clear();
      const e = B.act === 'stunned' ? B : game.enemies.list.find((o) => !o.boss && o.pos.distanceTo(P.body.pos) < 12) || B;
      ax += -ax / 30 + (r() - 0.5) * 0.09; ay += -ay / 30 + (r() - 0.5) * 0.05;
      const L = face(e, 0.4, ax, ay);
      if (r() < 0.012) side = side === 'KeyD' ? 'KeyA' : 'KeyD';
      K.add('ShiftLeft'); K.add(side); if (L > 8 || B.act === 'stunned') K.add('KeyW');
      if (L < 5 && r() < 0.12 && P.fistWait <= 0) game.input.pressed.add('KeyF');
      game.input.fire = L < 11 && r() < 0.25; if (r() < 0.02) game.input.pressed.add('Space');
      game.step(1 / 60);
    }
    if (!P.dead && t < 150) won++; time.push(t); left.push(P.hp);
  }
  const hit = { gun: 0, fist: 0 };
  for (let i = 0; i < shots; i++) for (const how of ['gun', 'fist']) { // one shot or punch at a drone, aimed a few degrees off
    game.to(2); game.map.fight = { i: 9, t: 99 }; P.body.pos.set(0, 0, -58);
    const d = game.enemies.droneAt(how === 'gun' ? 2 : 1, 3, how === 'gun' ? -67 : -64, game.map.a1), ex = (r() - 0.5) * (how === 'gun' ? 0.17 : 0.8), ey = (r() - 0.5) * 0.12;
    K.clear(); game.input.fire = false;
    for (let k = 0; k < 48 && d.alive; k++) {
      if (k < 20 || how === 'fist') face(d, 0, ex, ey);
      game.input.fire = how === 'gun' && k === 20; if (how === 'fist' && k === 20) game.input.pressed.add('KeyF');
      P.hp = 100; game.step(1 / 60);
    }
    if (!d.alive) hit[how]++;
  }
  K.clear(); game.input.fire = false;
  return { warden: `beaten ${won}/${fights}, ${avg(time)}s, ${avg(left)} health left`, drones: `one shot kills ${Math.round(hit.gun / shots * 100)}%, one punch ${Math.round(hit.fist / shots * 100)}%` };
}
