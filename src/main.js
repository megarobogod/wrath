// WRATH: setup, input and the game loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Arena } from './arena.js';
import { Player } from './player.js';
import { Enemies } from './enemies.js';
import { Salvage } from './salvage.js';
import { ViewModel } from './viewmodel.js';
import { FX } from './fx.js';
import { Hud } from './hud.js';
import { audio } from './audio.js';

const TEST = location.hash.includes('test'); // #test: starts at once, no mouse capture, for automated checks
const MAX_PIXEL_RATIO = 1.25;                // sharpest it will draw
const MIN_PIXEL_RATIO = 0.6;                 // it drops towards this by itself when the frame rate is low
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- drawing
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 900);
const flashLight = new THREE.PointLight(0xffb070, 0, 16, 1.8);
scene.add(flashLight);

const arena = new Arena(scene);
const fx = new FX(scene, arena);
const player = new Player(camera);
const enemies = new Enemies(scene);
const salvage = new Salvage(scene);
const vm = new ViewModel(innerWidth / innerHeight);
const hud = new Hud();

const pr = renderer.getPixelRatio();
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: 2 }));
composer.addPass(new RenderPass(scene, camera));
const vmPass = new RenderPass(vm.scene, vm.camera); vmPass.clear = false; vmPass.clearDepth = true;
composer.addPass(vmPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.5, 1.0);
const bloomSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSize(w / 2, h / 2); // the glow is blurry anyway, so half size is free speed
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSplit: { value: 0 }, uDead: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSplit, uDead; varying vec2 vUv;
    void main(){ vec2 c = vUv - 0.5; float r = dot(c, c); vec2 o = c * r * uSplit * 0.03;
      vec3 col = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float l = dot(col, vec3(0.3, 0.59, 0.11)); col = mix(col, vec3(l * 1.1, l * 0.35, l * 0.3), uDead * 0.8);
      gl_FragColor = vec4(col * (1.0 - r * 0.75), 1.0); }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- input
const input = { keys: new Set(), pressed: new Set(), mx: 0, my: 0, fire: false };
let state = 'title'; // title, play, paused
const locked = () => document.pointerLockElement === canvas;
const letGo = () => { input.keys.clear(); input.fire = false; };
function lock() {
  if (TEST) return;
  const p = canvas.requestPointerLock();
  if (p && p.catch) p.catch(() => {}); // browsers refuse for a second after Esc; click again
}
addEventListener('keydown', (e) => {
  if (['Space', 'F1', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  input.keys.add(e.code); input.pressed.add(e.code);
  if (e.code === 'KeyM') audio.toggleMute();
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('mousemove', (e) => {
  if (!locked() || Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; // Chrome sometimes reports a huge false jump
  input.mx += e.movementX; input.my += e.movementY;
});
addEventListener('mousedown', (e) => {
  if (state !== 'play') return;
  if (!locked()) lock(); // the browser can refuse the first time, so any click asks again
  if (player.dead) { if (player.deadT > 1) restart(); return; }
  if (!locked() && !TEST) return;
  if (e.button === 0) input.fire = true;
  input.pressed.add('Mouse' + e.button);
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', letGo);
$('overlay').addEventListener('click', begin);
$('pause').addEventListener('click', lock);
document.addEventListener('pointerlockchange', () => {
  if (locked() && state === 'paused') { state = 'play'; $('pause').classList.add('hidden'); }
  else if (!locked() && state === 'play' && !TEST) { state = 'paused'; $('pause').classList.remove('hidden'); letGo(); }
});

// ---------------------------------------------------------------- the game
let flashT = 0, flashPower = 0;
const game = {
  scene, arena, fx, player, enemies, salvage, hud, input, vm, renderer, composer,
  hitstop: 0, time: 0,
  flash(pos, colour, power) { flashLight.position.copy(pos); flashLight.color.setHex(colour); flashPower = power; flashT = 0.07; },
};
function begin() {
  if (state !== 'title') return;
  if (!TEST) audio.init();
  state = 'play';
  $('overlay').classList.add('hidden');
  hud.show(true);
  lock();
}
function restart() {
  $('dead').classList.add('hidden'); $('crosshair').classList.remove('hidden');
  letGo();
  player.reset(); enemies.reset(); salvage.clear();
  game.time = 0; game.hitstop = 0;
}

function step(real) {
  // hitstop: the world all but freezes for a moment when a big hit lands
  let dt = real;
  if (game.hitstop > 0) { game.hitstop -= real; dt = real * 0.05; }
  if (player.dead) { player.view(dt); if (!shown && player.deadT > 0.7) showDead(); } else { shown = false; game.time += dt; player.update(dt, input, game); }
  enemies.update(dt, game);
  arena.update(dt, [player.body, ...enemies.list.map((e) => e.body)]);
  salvage.update(dt, game);
  fx.update(dt);
  vm.update(dt, player);
  hud.update(real, player, enemies.list.length);
  audio.listen(player.body.pos, player.yaw);
  input.pressed.clear(); input.mx = input.my = 0;
  flashT -= real; flashLight.intensity = flashT > 0 ? flashPower * flashT / 0.07 : 0;
  grade.uniforms.uSplit.value = player.shake * 1.5 + player.hurtFlash;
  grade.uniforms.uDead.value += ((player.dead ? 1 : 0) - grade.uniforms.uDead.value) * Math.min(1, real * 5);
}
let shown = false;
function showDead() {
  shown = true;
  $('dead').classList.remove('hidden'); $('crosshair').classList.add('hidden');
  const s = Math.floor(game.time);
  $('deadStats').textContent = `${enemies.kills} DESTROYED   ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('deadSub').textContent = 'Click to restart';
}

// If frames are slow (over about 19 ms), step the drawing resolution down and time
// each step. At the bottom, keep the sharpest one that was about as fast as the best,
// so nothing is blurred for no gain.
let ratio = pr, total = 0, count = 0, settled = false;
const tried = [];
function setRatio(r) { ratio = r; renderer.setPixelRatio(r); composer.setPixelRatio(r); }
function watchSpeed(ms) {
  if (settled || ms > 200) return; // over 200 ms means the tab was hidden
  count++;
  if (count > 8) total += ms;      // skip the hiccup right after a change
  if (count < 45) return;
  const avg = total / (count - 8);
  total = count = 0;
  if (avg <= 19) return;
  tried.push({ ratio, avg });
  if (ratio > MIN_PIXEL_RATIO) { setRatio(Math.max(MIN_PIXEL_RATIO, ratio * 0.85)); return; }
  const best = Math.min(...tried.map((t) => t.avg));
  setRatio(tried.find((t) => t.avg < best * 1.1).ratio);
  settled = true;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (state === 'play' && !document.hidden) watchSpeed(now - last);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'play' && !game.freeze && dt > 0) { if (dt > 1 / 45) { step(dt / 2); step(dt / 2); } else step(dt); }
  composer.render();
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); vm.resize(camera.aspect);
});

step(0.001);
$('startText').textContent = 'CLICK TO BEGIN';
requestAnimationFrame(frame);

// ---------------------------------------------------------------- for testing
window.game = Object.assign(game, {
  begin, restart, step,
  run(seconds, each) { for (let t = 0; t < seconds; t += 1 / 60) { if (each) each(); step(1 / 60); } },
  draw: () => composer.render(),
  setRatio, tried,
});
Object.defineProperties(game, { state: { get: () => state }, ratio: { get: () => ratio } });
if (TEST) begin();
