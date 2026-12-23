// WRATH: setup, input and the game loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Arena } from './arena.js';
import { Endless } from './endless.js';
import { Level1 } from './level1.js';
import { Player } from './player.js';
import { Enemies } from './enemies.js';
import { Salvage } from './salvage.js';
import { ViewModel } from './viewmodel.js';
import { FX, SCALE } from './fx.js';
import { Hud } from './hud.js';
import { audio } from './audio.js';
import { LINES, pixelateAll, setText } from './retro.js';

const TEST = location.hash.includes('test'); // #test: starts at once, no mouse capture, for automated checks
const ENDLESS = new URLSearchParams(location.search).has('endless');
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- drawing
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap; // hard, blocky shadow edges
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 900);
const flashLight = new THREE.PointLight(0xffb070, 0, 16, 1.8);
scene.add(flashLight);

const arena = new Arena(scene);
const map = ENDLESS ? new Endless(arena) : new Level1(arena);
arena.finish();
const fx = new FX(scene, arena);
const player = new Player(camera);
const enemies = new Enemies(scene);
const salvage = new Salvage(scene);
const vm = new ViewModel(innerWidth / innerHeight);
pixelateAll();
const hud = new Hud();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const vmPass = new RenderPass(vm.scene, vm.camera); vmPass.clear = false; vmPass.clearDepth = true;
composer.addPass(vmPass);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(640, 480), 0.32, 0.35, 1.0));
// the last pass: keep bright colours loud instead of washing out, then cut the
// picture down to a few levels per channel with an ordered dither
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSplit: { value: 0 }, uDead: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSplit, uDead; varying vec2 vUv;
    float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
    float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    void main(){ vec2 o = (vUv - 0.5) * uSplit * 0.005;
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float m = max(c.r, max(c.g, c.b));
      if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.07, 0.0, 0.75));
      float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 1.18);
      c = mix(c, vec3(l * 1.4, 0.0, 0.0), uDead * 0.85);
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      const float N = 22.0;
      c = floor(c * N + bayer4(gl_FragCoord.xy)) / N;
      gl_FragColor = vec4(c, 1.0); }`,
});
composer.addPass(grade);

// Draw small and let the browser blow it up with hard pixels. Each game pixel is a
// whole number of screen pixels, so they all come out the same size.
let lines = 0;
function resize() {
  const n = Math.max(1, Math.round(innerHeight * devicePixelRatio / LINES[lines]));
  renderer.setPixelRatio(devicePixelRatio / n); renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(devicePixelRatio / n); composer.setSize(innerWidth, innerHeight);
  SCALE.uScale.value = innerHeight * devicePixelRatio / n * 0.6;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); vm.resize(camera.aspect);
}
resize();
addEventListener('resize', resize);

// ---------------------------------------------------------------- input
const input = { keys: new Set(), pressed: new Set(), mx: 0, my: 0, fire: false };
let state = 'title'; // title, play, paused, won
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
  if (e.code === 'KeyP') { lines = (lines + 1) % LINES.length; resize(); }
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('mousemove', (e) => {
  if (!locked() || Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; // Chrome sometimes reports a huge false jump
  input.mx += e.movementX; input.my += e.movementY;
});
addEventListener('mousedown', (e) => {
  if (state === 'won' && performance.now() > wonAt + 1200) { $('end').classList.add('hidden'); state = 'play'; hud.show(true); map.stage = 0; restart(true); lock(); return; }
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
$('mode').addEventListener('click', (e) => { e.stopPropagation(); location.search = ENDLESS ? '' : '?endless'; });
$('pause').addEventListener('click', lock);
document.addEventListener('pointerlockchange', () => {
  if (locked() && state === 'paused') { state = 'play'; $('pause').classList.add('hidden'); }
  else if (!locked() && state === 'play' && !TEST) { state = 'paused'; audio.hush(); $('pause').classList.remove('hidden'); letGo(); }
});

// ---------------------------------------------------------------- the game
let flashT = 0, flashPower = 0, wonAt = 0;
const game = {
  scene, arena, map, fx, player, enemies, salvage, hud, input, vm, renderer, composer,
  hitstop: 0, time: 0,
  flash(pos, colour, power) { flashLight.position.copy(pos); flashLight.color.setHex(colour); flashPower = power; flashT = 0.07; },
  // the end of the level
  win() {
    if (state !== 'play') return;
    state = 'won'; wonAt = performance.now(); letGo(); hud.show(false);
    setText($('endTime'), 'TIME ' + clock(game.time)); setText($('endKills'), enemies.kills + ' DESTROYED'); setText($('endDeaths'), map.deaths + ' TIMES OFFLINE');
    $('end').classList.remove('hidden');
  },
};
enemies.game = game;
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function begin() {
  if (state !== 'title') return;
  if (!TEST) audio.init();
  state = 'play';
  $('overlay').classList.add('hidden'); $('story').classList.remove('hidden');
  hud.show(true);
  lock();
}
function restart(fresh) {
  $('dead').classList.add('hidden'); $('crosshair').classList.remove('hidden');
  letGo();
  if (!fresh && map.deaths !== undefined) map.deaths++;
  map.respawn(game, fresh); game.hitstop = 0;
}

function step(real) {
  // hitstop: the world all but freezes for a moment when a big hit lands
  let dt = real;
  if (game.hitstop > 0) { game.hitstop -= real; dt = real * 0.05; }
  if (player.dead) { player.view(dt); if (!shown && player.deadT > 0.7) showDead(); } else { shown = false; game.time += dt; player.update(dt, input, game); }
  map.update(dt, game);
  enemies.update(dt, game);
  arena.update(dt, [player.body, ...enemies.list.map((e) => e.body)], player.body.pos);
  salvage.update(dt, game);
  fx.update(dt, player.groundY);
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
  setText($('deadStats'), `${enemies.kills} DESTROYED   ${clock(game.time)}`);
  setText($('deadSub'), 'Click to restart');
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'play' && !game.freeze && dt > 0) { if (dt > 1 / 45) { step(dt / 2); step(dt / 2); } else step(dt); }
  composer.render();
}
map.respawn(game, true);
step(0.001);
if (!ENDLESS) hud.show(false);
setText($('startText'), 'CLICK TO BEGIN');
requestAnimationFrame(frame);

// ---------------------------------------------------------------- for testing
window.game = Object.assign(game, {
  begin, restart, step,
  // jump to a stage of the level
  to(stage) { map.stage = stage; map.respawn(game); },
  run(seconds, each) { for (let t = 0; t < seconds; t += 1 / 60) { if (each) each(); step(1 / 60); } },
  draw: () => composer.render(),
});
Object.defineProperties(game, { state: { get: () => state } });
if (TEST) begin();
