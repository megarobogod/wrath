// The look: tiny unfiltered textures, flat-shaded low-poly shapes whose corners
// snap to a coarse grid, and a pixel font. Everything visual is built from these.
import * as THREE from 'three';

// ---------- tuning ----------
export const LINES = [480, 300, 720];  // picture height in pixels; P cycles through them
const SNAP = 260;                      // lower = models wobble more

// a repeatable random, so textures and the megastructure are the same every time
let seed = 7;
export const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// smooth-ish blotches that tile, for grime and rust
export function blotches(size, cells) {
  const g = Array.from({ length: cells * cells }, rand), at = (x, y) => g[(y % cells) * cells + (x % cells)];
  return (x, y) => {
    const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
// Paint a texture pixel by pixel. f(x, y) gives a brightness (snapped to a few
// steps so it reads as pixel art), or [brightness, colour] to change the colour.
export function pixelTexture(size, base, f, alpha) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), im = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = f(x, y), col = base;
    if (Array.isArray(v)) [v, col] = v;
    v = Math.round(v * 9) / 9;
    const i = (y * size + x) * 4;
    for (let k = 0; k < 3; k++) im.data[i + k] = Math.min(255, col[k] * v);
    im.data[i + 3] = alpha ? alpha(x, y) : 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// scratched plating for models: light, so a material's colour tints it
const bl = blotches(32, 6);
export const plating = pixelTexture(32, [255, 255, 255], (x, y) => {
  if (x === 0 || y === 0) return 0.45;
  if (x === 1 || y === 1) return 1.0;
  if (x === 31 || y === 31) return 0.55;
  if ((x === 4 || x === 27) && (y === 4 || y === 27)) return 0.35;
  if (y === 19 && x > 6) return 0.5;
  return 0.66 + bl(x, y) * 0.3 + (rand() < 0.07 ? -0.25 : 0) + rand() * 0.08;
});
export const rough = pixelTexture(32, [255, 255, 255], (x, y) => 0.6 + bl(x, y) * 0.3 + ((x + y) % 4 === 0 ? -0.14 : 0) + rand() * 0.14);

// flat-lit material for anything that moves; corners snap like an old console
export function retro(color, map = plating) {
  const m = new THREE.MeshLambertMaterial({ color, map, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      if (gl_Position.w > 0.2) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * ${SNAP}.0 + 0.5) / ${SNAP}.0 * gl_Position.w;`);
  };
  return m;
}

// A tapered block: w x h x d, with the top and bottom scaled. 4 sides is a
// wedge, 6 a chunky limb. Remembers its size so bodies can break into pieces.
const shapes = new Map();
export function shape(w, h, d, top = 1, bottom = 1, sides = 4) {
  const key = [w, h, d, top, bottom, sides].join();
  if (!shapes.has(key)) {
    const r = sides === 4 ? Math.SQRT1_2 : 0.54;
    const g = new THREE.CylinderGeometry(r * top, r * bottom, 1, sides, 1);
    g.rotateY(Math.PI / sides); g.scale(w, h, d);
    g.size = [w, h, d];
    shapes.set(key, g);
  }
  return shapes.get(key);
}

// ---------------------------------------------------------------- pixel font
// each letter is 7 rows of 5 bits
const FONT = {};
`A0E11111F111111 B1E11111E11111E C0E11101010110E D1E11111111111E E1F10101E10101F F1F10101E101010 G0E11101711110F H1111111F111111
I0E04040404040E J0702020202120C K11121418141211 L1010101010101F M111B1515111111 N11191513111111 O0E11111111110E P1E11111E101010
Q0E11111115120D R1E11111E141211 S0F10100E01011E T1F040404040404 U1111111111110E V11111111110A04 W11111115151B11 X11110A040A1111
Y11110A04040404 Z1F01020408101F 00E11131519110E 1040C040404040E 20E11010608101F 31F02040201110E 402060A121F0202 51F101E0101110E
60608101E11110E 71F010204080808 80E11110E11110E 90E11110F01020C .00000000000C0C :000C0C000C0C00 /01010204081010 -0000001F000000
,000000000C0408 '0C040800000000 ?0E110102040004 !04040404040004`
  .split(/\s+/).forEach((s) => { FONT[s[0]] = s.slice(1).match(/../g).map((h) => parseInt(h, 16)); });

// Draw one line of text with its top left corner at x, y; one pixel per dot.
export function drawText(g, text, x, y, colour) {
  g.fillStyle = colour;
  [...text.toUpperCase()].forEach((ch, i) => (FONT[ch] || []).forEach((row, j) => { for (let b = 0; b < 5; b++) if (row >> (4 - b) & 1) g.fillRect(x + i * 6 + b, y + j, 1, 1); }));
}
// A wall sign: lines of text on a dark board. Faces +z until you turn it.
export function sign(rows, colour, height = 1.2, back = '#120808') {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.max(...rows.map((r) => r.length)) * 6 + 9; c.height = rows.length * 10 + 7;
  g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height); g.fillStyle = back; g.fillRect(1, 1, c.width - 2, c.height - 2);
  rows.forEach((r, i) => drawText(g, r, 5 + (c.width - 9 - r.length * 6) / 2 | 0, 5 + i * 10, colour));
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(height * c.width / c.height, height), new THREE.MeshBasicMaterial({ map: t }));
}

// Fill an element with pixel text. data-px on the element sets the pixel size.
export function setText(el, text) {
  text = String(text).toUpperCase();
  if (el.dataset.text === text) return;
  el.dataset.text = text; el.setAttribute('aria-label', text);
  const px = +el.dataset.px || 2, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.max(1, text.length * 6 - 1) + 1; c.height = 8;
  for (const [o, col] of [[1, '#000'], [0, el.dataset.col || '#fff']]) { // hard drop shadow, then the letters
    drawText(g, text, o, o, col);
  }
  c.style.width = c.width * px + 'px'; c.style.height = c.height * px + 'px';
  el.replaceChildren(c);
}
export function pixelateAll() { document.querySelectorAll('[data-px]').forEach((el) => setText(el, el.textContent.trim())); }
