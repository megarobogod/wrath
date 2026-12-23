# WRATH

A fast first-person shooter about being the thing everyone else is afraid of. This is a prototype: one full level that ends in a mini-boss, plus an endless arena.

The level saves checkpoints as you go, and tells you how to play along the way. The endless arena is on the start screen.

It runs in the browser with [Three.js](https://threejs.org). There's no build step, nothing to install, and no asset files: every texture, model and sound is made in code.

## Run it

You need [Node.js](https://nodejs.org).

```
node serve.mjs
```

Then open http://localhost:5177. The first run downloads Three.js and keeps a copy, so after that it works offline.

## Controls

| Key | Does |
| --- | --- |
| W A S D | Move |
| Shift | Sprint |
| C (hold) | Slide. Press it just before landing and it starts as you touch down |
| Space | Jump. Jumping out of a slide keeps your speed |
| Jump along a wall | Wall run, while you hold that direction. Space kicks off it |
| Right click or F | Fist. The faster you're moving, the harder it hits |
| Left click | Shotgun |
| R | Reload |
| P | Pixel size: normal, chunkier, sharper |
| M | Mute |
| Esc | Pause |

## If it runs slowly

Press P for bigger pixels, which is less work. On a laptop with two graphics chips, Windows may be running the browser on the weak one: Settings > System > Display > Graphics, pick your browser, and choose High performance.

## Files

| File | What's in it |
| --- | --- |
| `src/main.js` | Setup, input, game loop |
| `src/player.js` | Movement, fist, shotgun, health. Tuning in `MOVE`, `FIST`, `SHOTGUN` |
| `src/level1.js` | Level 1: its layout, what happens in it, and what the AI says (`LINES`) |
| `src/endless.js` | The endless arena and its waves |
| `src/enemies.js` | The cyborgs, their fear, the drones, their shots. Tuning in `CYBORG`, `FEAR`, `GUN`, `DRONE` |
| `src/voice.js` | The AI's voice, a small speech synthesiser. Tuning in `VOICE`; spell words it says wrong in `WORDS` |
| `src/boss.js` | The mini-boss and the practice targets. Tuning in `BOSS` |
| `src/salvage.js` | Parts and healing. Tuning in `SALVAGE` |
| `src/arena.js` | Building blocks for maps: rooms, doors, lights, textures, collision |
| `tools/pilot.js` | A scripted player that runs the level, for testing |
| `src/retro.js` | The look: pixel textures, low-poly shapes, the pixel font |
| `src/viewmodel.js` | The arms on screen |
| `src/fx.js`, `src/audio.js`, `src/hud.js` | Effects, sound, HUD |
