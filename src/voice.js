// The AI's voice: a small speech synthesiser in the spirit of early 1980s home
// computers. Text becomes speech sounds, and each sound is three buzzing tones
// (the resonances of a mouth) restarted on every pulse of the throat, plus hiss.
// No recordings, no libraries, and it sounds the same on every computer.

// ---------- tuning ----------
export const VOICE = {
  pitch: 82,        // pulses per second: lower is deeper
  speed: 1.0,       // higher is faster
  droop: 0.1,       // how much the pitch sinks over a sentence
  steps: 11,        // loudness levels each way: fewer is cruder
  soft: 0,          // 0 is a buzzy 1982 computer, 1 is a clean, smooth machine
  shake: 0,         // a tremble in the pitch
  flat: false,      // true: questions don't go up at the end
  ring: 1,          // higher makes each pulse die away faster: drier and buzzier
  rate: 22050,
};

// Who speaks how. Each changes some of the settings above.
export const VOICES = {
  ai: {},                                                                                    // the AI: crude and buzzing
  him: { pitch: 92, speed: 0.86, droop: 0.2, steps: 90, soft: 1, ring: 0.8, flat: true },   // calm, deep, clean, in no hurry
  warden: { pitch: 60, speed: 0.9, droop: 0.25, steps: 6, ring: 1.5, shake: 0.07 },          // broken and afraid
};

// Vowels and other voiced sounds: three resonances (Hz), their loudness, length (ms)
const V = {
  IY: [270, 2290, 3010, 1, 0.55, 0.32, 130], IH: [390, 1990, 2550, 1, 0.55, 0.3, 95], EH: [540, 1840, 2480, 1, 0.6, 0.3, 115],
  AE: [670, 1720, 2410, 1, 0.65, 0.3, 150], AA: [740, 1100, 2440, 1, 0.75, 0.2, 150], AO: [580, 860, 2410, 1, 0.7, 0.12, 150],
  UH: [440, 1040, 2240, 1, 0.55, 0.14, 100], UW: [310, 900, 2240, 1, 0.5, 0.1, 135], AH: [640, 1210, 2390, 1, 0.65, 0.2, 105],
  ER: [480, 1350, 1690, 1, 0.65, 0.5, 140], AX: [500, 1420, 2400, 0.9, 0.5, 0.18, 62], IX: [400, 1850, 2500, 0.9, 0.5, 0.22, 62],
  OH: [500, 900, 2350, 1, 0.65, 0.12, 100],
  W: [300, 620, 2150, 0.6, 0.3, 0.02, 82], Y: [270, 2150, 2950, 0.7, 0.38, 0.22, 62], R: [330, 1150, 1500, 0.7, 0.5, 0.45, 92], L: [370, 980, 2800, 0.65, 0.22, 0.12, 78],
  M: [270, 950, 2200, 0.6, 0.11, 0.05, 82], N: [280, 1650, 2600, 0.6, 0.16, 0.08, 76], NG: [280, 2150, 2750, 0.6, 0.16, 0.08, 92],
};
const GLIDE = { EY: ['EH', 'IY', 165], AY: ['AA', 'IY', 190], OY: ['AO', 'IY', 200], AW: ['AA', 'UW', 190], OW: ['OH', 'UW', 165] };
// Hisses: centre and width of the noise (Hz), loudness, length, and whether the throat buzzes too
const F = {
  S: [5600, 2600, 0.5, 112, 0], SH: [2900, 1300, 0.55, 118, 0], F: [5000, 6500, 0.15, 98, 0], TH: [6000, 6500, 0.11, 92, 0], HH: [1500, 1800, 0.2, 58, 0],
  Z: [5600, 2600, 0.26, 82, 1], ZH: [2900, 1300, 0.3, 82, 1], V: [4500, 6500, 0.06, 64, 1], DH: [5500, 6500, 0.05, 48, 1],
};
// Stops: where the resonances head (which is what tells P from T from K), the burst, voiced or not
const S = {
  P: [250, 850, 2200, 900, 1100, 0.3, 0], T: [300, 1750, 2650, 4300, 2600, 0.55, 0], K: [300, 1950, 2350, 2100, 1100, 0.6, 0],
  B: [220, 850, 2200, 700, 900, 0.22, 1], D: [250, 1750, 2650, 3700, 2400, 0.3, 1], G: [250, 1950, 2350, 1900, 1000, 0.34, 1],
};

// ---------------------------------------------------------------- text to sounds
// Words English spells strangely. Anything not here goes through the rules below.
const WORDS = {};
`ABOVE:AX B AH V|A:AX|I:AY|THE:DH AX|TO:T UW|OF:AH V|AND:AE N D|IS:IH Z|IT:IH T|IN:IH N|ON:AA N|OFF:AO F|AM:AE M|AN:AE N|AS:AE Z|BE:B IY|BEING:B IY IH NG|WAS:W AH Z|WERE:W ER|ARE:AA R|YOU:Y UW|YOUR:Y AO R|HE:HH IY|HIM:HH IH M|HIS:HH IH Z|ME:M IY|MY:M AY|WE:W IY|SHE:SH IY|THEY:DH EY|THEM:DH EH M|THEIR:DH EH R|THERE:DH EH R|WHERE:W EH R|THAT:DH AE T|THIS:DH IH S|THESE:DH IY Z|ONE:W AH N|TWO:T UW|NO:N OW|NOT:N AA T|NOTHING:N AH TH IH NG|DO:D UW|DOES:D AH Z|DOWN:D AW N|FOR:F AO R|FROM:F R AH M|GO:G OW|GOOD:G UH D|HAVE:HH AE V|HAS:HH AE Z|WILL:W IH L|WOULD:W UH D|WITH:W IH TH|WHAT:W AH T|WHO:HH UW|WHY:W AY|HOW:HH AW|NOW:N AW|OUT:AW T|UP:AH P|ALL:AO L
MORNING:M AO R N IH NG|ASSET:AE S EH T|FINAL:F AY N AX L|CALIBRATION:K AE L IX B R EY SH AX N|TAKE:T EY K|FIST:F IH S T|STRIKE:S T R AY K|TARGET:T AA R G IX T|SHOTGUN:SH AA T G AH N|DESTROY:D IX S T R OY|REST:R EH S T|COMPLETE:K AX M P L IY T|HOLD:HH OW L D|STILL:S T IH L|SHUTDOWN:SH AH T D AW N|LOST:L AO S T|SIGNAL:S IH G N AX L|STAY:S T EY|DOOR:D AO R|DOORS:D AO R Z|LOCKED:L AA K T|AN:AE N|INSTRUCTION:IH N S T R AH K SH AX N|RETRIEVAL:R IX T R IY V AX L|TEAM:T IY M|BRING:B R IH NG|BACK:B AE K|HARM:HH AA R M|TOLD:T OW L D|MOVED:M UW V D|EVERYONE:EH V R IY W AH N|FLOOR:F L AO R|FLOORS:F L AO R Z|LEFT:L EH F T|MIDDLE:M IH D AX L|MEAL:M IY L|RECORD:R IX K AO R D|FAULT:F AO L T|REASONABLE:R IY Z AX N AX B AX L|AFRAID:AX F R EY D|FEAR:F IH R|YOUR:Y AO R|FUNCTION:F AH NG K SH AX N|PLEASE:P L IY Z|STOP:S T AA P|COUNCIL:K AW N S AX L|ASKED:AE S K T|BUILT:B IH L T|FEEL:F IY L|POSSIBLE:P AA S IX B AX L|ATTENTION:AX T EH N SH AX N|COMING:K AH M IH NG|CLIMB:K L AY M|WEAPON:W EH P AX N|MACHINE:M AX SH IY N|COME:K AH M|HERE:HH IH R|SOME:S AH M|SAID:S EH D|SAY:S EY|KNOW:N OW|HUMAN:HH Y UW M AX N|PEOPLE:P IY P AX L|DEAD:D EH D|DEATH:D EH TH|BLOOD:B L AH D|BODY:B AA D IY|OBEY:OW B EY|ORDER:AO R D ER|WARDEN:W AO R D AX N|LIFT:L IH F T|EVERY:EH V R IY|NEVER:N EH V ER|OVER:OW V ER|ALREADY:AO L R EH D IY|WORLD:W ER L D|WORK:W ER K|WORD:W ER D|WANT:W AA N T|GIVE:G IH V|LIVE:L IH V|LOVE:L AH V|HEART:HH AA R T|EYES:AY Z|EYE:AY|ONCE:W AH N S|ONLY:OW N L IY|OTHER:AH DH ER|ANOTHER:AX N AH DH ER|MOTHER:M AH DH ER|FATHER:F AA DH ER|COULD:K UH D|SHOULD:SH UH D|SYSTEM:S IH S T AX M|ZERO:Z IH R OW|THREE:TH R IY|FOUR:F AO R|FIVE:F AY V|SIX:S IH K S|SEVEN:S EH V AX N|EIGHT:EY T|NINE:N AY N|TEN:T EH N`
  .split(/[|\n]/).forEach((e) => { const [w, p] = e.split(':'); WORDS[w] = p.split(' '); });

// Spelling rules, tried in order: [letters, sounds, must come before, must come after]
const RULES = [
  ['TION', 'SH AX N'], ['SION', 'ZH AX N'], ['TURE', 'CH ER'], ['IGHT', 'AY T'], ['OUGHT', 'AO T'], ['OULD', 'UH D'], ['ING', 'IH NG', '$'], ['KNOW', 'N OW'],
  ['TCH', 'CH'], ['SCH', 'S K'], ['DGE', 'JH'], ['EAR', 'IH R'], ['EER', 'IH R'], ['AIR', 'EH R'], ['OOR', 'AO R'], ['OUR', 'AW R'], ['ARE', 'EH R', '$'], ['IRE', 'AY R', '$'], ['ORE', 'AO R', '$'], ['URE', 'Y UH R', '$'],
  ['CH', 'CH'], ['SH', 'SH'], ['TH', 'TH'], ['PH', 'F'], ['WH', 'W'], ['CK', 'K'], ['NG', 'NG', '$'], ['NK', 'NG K'], ['QU', 'K W'], ['KN', 'N', '', '^'], ['WR', 'R', '', '^'], ['GH', ''],
  ['EE', 'IY'], ['EA', 'IY'], ['AI', 'EY'], ['AY', 'EY'], ['OA', 'OW'], ['OO', 'UW'], ['OU', 'AW'], ['OW', 'OW'], ['OI', 'OY'], ['OY', 'OY'], ['AU', 'AO'], ['AW', 'AO'], ['EW', 'UW'], ['EY', 'IY', '$'], ['IE', 'IY'], ['UE', 'UW', '$'],
  ['AR', 'AA R'], ['OR', 'AO R'], ['ER', 'ER'], ['IR', 'ER'], ['UR', 'ER'], ['LE', 'AX L', '$'], ['ED', 'T', '$', '[PKFSX]'], ['ED', 'D', '$', '[^TD]'],
  ['A', 'EY', '[^AEIOUYWXR]E$'], ['I', 'AY', '[^AEIOUYWX]E$'], ['O', 'OW', '[^AEIOUYWX]E$'], ['U', 'UW', '[^AEIOUYWX]E$'], ['E', 'IY', '[^AEIOUYWXR]E$'], ['E', '', '$'],
  ['Y', 'AY', '$', '^[^AEIOU]+'], ['Y', 'IY', '$'], ['Y', 'Y', '', '^'], ['Y', 'IH'], ['O', 'OW', '$'], ['I', 'AY', '$'], ['A', 'AX', '$'], ['A', 'AX', '', '^', '[^AEIOU][AEIOU]'],
  ['A', 'AE'], ['E', 'EH'], ['I', 'IH'], ['O', 'AA'], ['U', 'AH'], ['C', 'S', '[EIY]'], ['C', 'K'], ['G', 'JH', '[EY]'], ['X', 'K S'], ['J', 'JH'], ['Q', 'K'],
  ['S', 'Z', '$', '[BDGLMNRVWAEIOU]'], ...'BDFGHKLMNPRSTVWZ'.split('').map((c) => [c, c === 'H' ? 'HH' : c]),
];
export function sounds(word) {
  if (WORDS[word]) return WORDS[word];
  const w = word.replace(/([BDFGLMNPRSTZ])\1/g, '$1'), out = [];
  for (let i = 0; i < w.length;) {
    const r = RULES.find(([k, , next, prev]) => w.startsWith(k, i) && (!next || new RegExp('^' + (next === '$' ? '$' : next)).test(w.slice(i + k.length))) && (!prev || new RegExp(prev === '^' ? '^$' : prev + '$').test(w.slice(0, i))));
    if (!r) { i++; continue; }
    if (r[1]) out.push(...r[1].split(' '));
    i += r[0].length;
  }
  return out;
}

// ---------------------------------------------------------------- sounds to audio
// One segment: resonance targets, loudness of buzz and hiss, and a length
function plan(text) {
  const segs = [];
  const seg = (o) => segs.push({ f: null, a: [0, 0, 0], buzz: 0, hiss: 0, band: [4000, 2000], ms: 50, ...o });
  const words = text.toUpperCase().match(/[A-Z']+|[.,?!:-]/g) || [];
  words.forEach((w, wi) => {
    if (/[.,?!:-]/.test(w)) { seg({ ms: w === ',' ? 170 : 300, pause: true }); return; }
    const list = sounds(w.replace(/'/g, '')).flatMap((p) => (p === 'CH' ? ['T', 'SH'] : p === 'JH' ? ['D', 'ZH'] : [p]));
    const last = /[.,?!:]/.test(words[wi + 1] || '.');
    list.forEach((p, i) => {
      const next = list[i + 1], long = last && i >= list.length - 2 ? 1.3 : 1; // the end of a phrase drags
      const v = V[p], g = GLIDE[p];
      if (v) seg({ f: v.slice(0, 3), a: v.slice(3, 6), buzz: 1, ms: v[6] * long });
      else if (g) { const a = V[g[0]], b = V[g[1]]; seg({ f: a.slice(0, 3), a: a.slice(3, 6), buzz: 1, ms: g[2] * 0.42 * long }); seg({ f: b.slice(0, 3), a: b.slice(3, 6).map((x) => x * 0.85), buzz: 1, ms: g[2] * 0.62 * long, glide: true }); }
      else if (F[p]) { const [c, wd, amp, ms, voiced] = F[p]; seg({ a: voiced ? [0.4, 0.1, 0.04] : [0, 0, 0], buzz: voiced ? 1 : 0, hiss: amp, band: p === 'HH' ? null : [c, wd], ms: ms * long, loc: voiced ? [270, 1500, 2500] : null }); }
      else if (S[p]) {
        const [f1, f2, f3, bc, bw, amp, voiced] = S[p], loc = [f1, f2, f3], after = next && (V[next] || GLIDE[next]), sPrev = i > 0 && list[i - 1] === 'S';
        seg({ f: loc, a: voiced ? [0.22, 0, 0] : [0, 0, 0], buzz: voiced ? 1 : 0, ms: voiced ? 48 : 58, stop: true });
        seg({ f: loc, hiss: amp, band: [bc, bw], ms: voiced ? 12 : 20, stop: true });
        if (!voiced && after && !sPrev) seg({ f: loc, hiss: 0.13, band: null, ms: 30, stop: true }); // the puff of air after P, T, K
      }
    });
    seg({ ms: 14, gap: true });
  });
  // sounds with no resonances of their own borrow their neighbours'
  segs.forEach((s, i) => { if (!s.f) s.f = s.loc || (segs.slice(i + 1).find((x) => x.f && !x.pause) || segs.slice(0, i).reverse().find((x) => x.f) || { f: [500, 1500, 2500] }).f; });
  return segs;
}

export function synth(text, opt = {}) {
  const o = { ...VOICE, ...opt }, R = o.rate, segs = plan(text);
  let total = 0; for (const s of segs) { s.at = total; s.len = s.ms / 1000 / o.speed; total += s.len; }
  const n = Math.ceil((total + 0.08) * R), out = new Float32Array(n), asks = !o.flat && text.trim().endsWith('?');
  let si = 0, phase = 1, t = 0, seed = 1, noise = 0, y1 = 0, y2 = 0, g1 = 0, g2 = 0, peak = 0.001;
  const cur = { f: [...segs[0].f], a: [0, 0, 0], hiss: 0 };
  for (let i = 0; i < n; i++) {
    const time = i / R;
    while (si < segs.length - 1 && time >= segs[si].at + segs[si].len) si++;
    const s = segs[si], done = time > total, next = segs[si + 1];
    // slide towards this sound, and start leaning into the next one near its end
    if (i % 32 === 0) {
      const left = s.at + s.len - time, lean = next && !next.pause && left < 0.03 && !s.stop ? 1 - left / 0.03 : 0;
      const kf = 1 - Math.exp(-32 / R / (s.glide ? 0.026 : s.quick ? 0.005 : 0.014)), ka = 1 - Math.exp(-32 / R / 0.006);
      for (let k = 0; k < 3; k++) {
        cur.f[k] += (s.f[k] + (lean ? (next.f[k] - s.f[k]) * lean * 0.55 : 0) - cur.f[k]) * kf;
        cur.a[k] += ((done ? 0 : s.a[k]) - cur.a[k]) * ka;
      }
      cur.hiss += ((done ? 0 : s.hiss) - cur.hiss) * (1 - Math.exp(-32 / R / 0.003));
    }
    // the throat: every pulse restarts all three tones, which is where the buzz comes from
    const along = Math.min(1, time / total), hz = o.pitch * (1 + o.droop * (0.5 - along) + (asks && along > 0.8 ? (along - 0.8) * 1.6 : 0) + o.shake * Math.sin(time * 38) + o.shake * 0.6 * Math.sin(time * 61));
    phase += hz / R; if (phase >= 1) { phase -= 1; t = 0; } else t += 1 / R;
    const w = 6.28318 * t, fade = o.soft ? Math.min(1, (1 - phase) * 3.5) : Math.min(1, (1 - phase) * 12);
    let x = (cur.a[0] * Math.sin(w * cur.f[0]) * Math.exp(-t * 190 * o.ring) + cur.a[1] * Math.sin(w * cur.f[1]) * Math.exp(-t * 260 * o.ring) + cur.a[2] * (o.soft ? Math.sin(w * cur.f[2]) : Math.sin(w * cur.f[2]) > 0 ? 0.7 : -0.7) * Math.exp(-t * 420 * o.ring)) * fade;
    // hiss: noise through one resonance, or through the mouth shape for H and puffs
    seed = (seed * 16807) % 2147483647; noise = seed / 1073741823 - 1;
    if (cur.hiss > 0.002) {
      const f0 = s.band ? s.band[0] : cur.f[1], bw = s.band ? s.band[1] : 350, r = Math.exp(-3.14159 * bw / R), c = 2 * r * Math.cos(6.28318 * Math.min(f0, R * 0.45) / R);
      const y = noise + c * y1 - r * r * y2; y2 = y1; y1 = y;
      let h = y * (1 - r) * 1.9;
      if (!s.band) { const r2 = Math.exp(-3.14159 * 250 / R), c2 = 2 * r2 * Math.cos(6.28318 * cur.f[0] / R), q = noise + c2 * g1 - r2 * r2 * g2; g2 = g1; g1 = q; h += q * (1 - r2) * 1.2; }
      x += h * cur.hiss * 1.5;
    } else y1 = y2 = g1 = g2 = 0;
    out[i] = x; peak = Math.max(peak, Math.abs(x));
  }
  // crush it to a handful of loudness levels
  for (let i = 0; i < n; i++) out[i] = Math.round(out[i] / peak * 1.15 * o.steps) / o.steps * 0.8;
  return out;
}
