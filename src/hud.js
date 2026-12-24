// The heads-up display: plain HTML over the game.
import { SHOTGUN } from './player.js';
import { setText } from './retro.js';
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    for (const id of ['hud', 'hpNum', 'hpFill', 'vitals', 'shells', 'shellLabel', 'hostileNum', 'hitmarker', 'crosshair', 'hurt', 'heal', 'hurtdir', 'bossbar', 'bossFill', 'shellRow']) this[id] = $(id);
    for (let i = 0; i < SHOTGUN.shells; i++) this.shells.appendChild(document.createElement('i'));
    this.last = {}; this.hitT = 0; this.promptT = 0;
  }
  set(key, value, fn) { if (this.last[key] !== value) { this.last[key] = value; fn(value); } }
  show(on) { this.hud.classList.toggle('hidden', !on); }
  // the AI's words, split over lines, along the bottom
  subtitle(text, colour = '#ff6a50') {
    this.set('sub', text && text + colour, () => {
      const rows = ['']; for (const w of text.split(' ')) { if ((rows.at(-1) + ' ' + w).length > 40) rows.push(''); rows[rows.length - 1] = (rows.at(-1) + ' ' + w).trim(); }
      this.subtitle_ ||= $('subtitle');
      this.subtitle_.replaceChildren(...(text ? rows.map((r) => { const d = document.createElement('div'); d.dataset.px = 3; d.dataset.col = colour; setText(d, r); return d; }) : []));
      this.subtitle_.classList.toggle('hidden', !text); this.subtitle_.style.borderColor = colour;
    });
  }
  // what to do next. secs 0 = until it changes
  prompt(text, secs = 0, colour = '#ffb02e', px = 3) {
    this.promptT = secs || Infinity;
    const e = $('prompt'); e.dataset.col = colour; e.dataset.px = px; e.dataset.text = '\u0000'; setText(e, text); e.classList.toggle('hidden', !text);
  }
  boss(frac) {
    this.set('bossOn', frac !== null, (on) => this.bossbar.classList.toggle('hidden', !on));
    if (frac !== null) this.set('boss', Math.round(Math.max(0, frac) * 300), (v) => { this.bossFill.style.width = v / 3 + '%'; });
  }
  hit(kill) { this.hitT = kill ? 0.28 : 0.12; this.hitmarker.classList.toggle('kill', kill); }
  update(dt, p, hostiles) {
    this.set('hp', Math.ceil(p.hp), (v) => { setText(this.hpNum, v); this.hpFill.style.width = v + '%'; this.vitals.classList.toggle('low', v <= 30); });
    this.set('shells', p.shells, (v) => [...this.shells.children].forEach((c, i) => c.classList.toggle('empty', i >= v)));
    this.set('reload', p.reloadT > 0, (v) => { setText(this.shellLabel, v ? 'RELOADING' : 'SHELLS'); });
    this.set('hostiles', hostiles, (v) => { setText(this.hostileNum, v); });
    this.set('reach', !!p.inReach && p.fistWait <= 0, (v) => this.crosshair.classList.toggle('reach', v));
    this.set('gun', p.hasGun, (v) => { this.shellRow.style.visibility = v ? 'visible' : 'hidden'; });
    if ((this.promptT -= dt) <= 0) { this.promptT = Infinity; this.prompt(''); }
    this.hitT -= dt;
    this.set('hit', this.hitT > 0 ? 1 : 0, (v) => { this.hitmarker.style.opacity = v; });
    this.set('hurt', Math.min(1, p.hurtFlash + (p.hp <= 30 ? 0.3 : 0)).toFixed(2), (v) => { this.hurt.style.opacity = v; });
    this.set('heal', p.healFlash.toFixed(2), (v) => { this.heal.style.opacity = v; });
    this.set('dir', Math.max(0, p.hurtT).toFixed(2), (v) => { this.hurtdir.style.opacity = v; });
    if (p.hurtT > 0) this.hurtdir.style.transform = `rotate(${p.hurtAngle}rad)`;
  }
}
