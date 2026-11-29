# Turbo Mayhem

A top-down arcade **combat racing championship** that runs in the browser, in the spirit of *Super Cars II*, *Micro Machines* and *All Terrain Racing*.

Pick a car, race **14 computer drivers**, shoot, mine and bomb your way through the pack, spend your winnings on upgrades and win the season. **Every race is on a freshly generated track.**

No assets, no external services and no runtime dependencies: all graphics and sounds are drawn and synthesised in code.

**Play online: <https://pietrorosa77.github.io/turbo-mayhem/>**

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

To get a standalone build:

```bash
npm run build        # outputs dist/
```

`dist/index.html` also works when opened straight from disk (double-click it); no web server is needed. `npm run preview` serves the build locally.

Requires Node 18 or newer to build. Any modern desktop browser can play.

## Controls

These are the default keys. **Every one of them can be changed**: choose **CONTROLS** on the title screen or in the pause menu (see [Your own keys](#your-own-keys)).

| Key | Action |
| --- | --- |
| **↑** | Accelerate |
| **↓** | Brake, then reverse |
| **←  →** | Steer |
| **Z** | Fire the **front** weapon (machine gun, laser, missiles) |
| **X** | Fire the **rear** weapon (rear gun, laser, bombs) |
| **C** | Drop a **mine** behind you |
| **R** | Put your car back on the road if you are stuck |
| **P** / **Esc** | Pause |
| **M** | Sound on / off |
| **F** | Show the frame rate (FPS) |
| **Enter** | Confirm in menus, or skip to the results after you cross the finish line |

Menus are fully keyboard driven (↑ ↓ to select, ← → to change a value, Enter to confirm) and also respond to the mouse. In the garage, your front and rear weapon keys (**Z** and **X** by default) mount the highlighted weapon on the front or rear.

**Steering.** The wheel eases in and out instead of snapping to full lock: a short tap nudges the car a few degrees, holding the key turns it further, and the car turns more gently the faster it goes. Tires add grip and steering, so a car with better tires can turn harder before it slides.

### Your own keys

The **CONTROLS** screen lists every action with room for **two keys** each (for example both the arrows and **W A S D**):

- **↑ ↓** pick an action, **← →** pick its first or second key, **Enter** (or a click) then press the new key. **Esc** cancels.
- **Backspace** removes the selected key; an action always keeps at least one key.
- A key can do one thing only. Pressing a key that is already used swaps the two actions' keys (or takes it from an action that has a spare one). **Reset to defaults** puts everything back.
- Keys you cannot use: **Esc**, **Enter**, **Backspace** and **Tab** (menus), **Ctrl**, **Alt**, the Windows/Command key and the **F1-F12** keys (browser and system), and the lock keys. Shift, Space, digits, the numpad and the punctuation keys are fine.
- The menus always work with the arrow keys, Enter and Esc, and also with your own driving keys, so you can never lock yourself out.
- Letters follow the character printed on the key, so Dvorak, AZERTY and QWERTZ players just press the key they mean. Your choice is saved in the browser. The HUD, garage and help screen show your keys.

### Cheats

Type one of these as the **driver name** when you start a new championship (capital letters do not matter):

| Name | Effect |
| --- | --- |
| `pietro` | Unlimited money (shown as `$∞`): buy everything in the garage |
| `champion` | A fully upgraded car: engine, tires and armor at the top level, every weapon at the top level, missiles on the front and bombs on the rear |

They also apply when you continue an older save with that driver name. The names live in `src/game/cheats.ts`; delete a line there to remove a cheat.


## How the game works

**Championship.** You choose a car, colour, driver name, difficulty (Rookie, Pro, Legend) and the length of the season (4 to 10 races). Each race is 3 to 5 laps against 14 rivals; the lap count adapts to the track length. Points (25-20-16-13-11-10-9-8-7-6-5-4-3-2-1) decide the champion.

**Money.** Your finishing position pays prize money, which grows as the season goes on. You also earn cash from crates on the road, a bounty for every rival you wreck and a bonus for the fastest lap.

**Garage.** Between races you spend money on:

- **Engine**: acceleration and top speed
- **Tires**: grip and less slowdown off the tarmac
- **Armor**: hit points and damage reduction
- **Weapons**: buy new ones and upgrade damage and ammunition (5 levels each)

Rivals get stronger every round, so you have to keep investing. Speed without grip is hard to keep on the road, so pair engine upgrades with tires; the **CONTROL** bar in the garage shows how well your car holds its line.

**Driving aids.** Tracks change every race, so you cannot learn the corners. With driving aids on (the default) the car brakes for you, and an **AUTO-BRAKE** light shows on the HUD, when you are about to take a corner much too fast. Turn them on or off from the title or pause menu.

**Weapons.** Each car has a front slot, a rear slot and a mine slot (keys **Z**, **X** and **C** by default).

| Weapon | Mounts | Notes |
| --- | --- | --- |
| Machine gun | front or rear | Starting weapon. Rapid fire, low damage |
| Laser | front or rear | Instant hit along a line |
| Missiles | front | Homing, with a blast radius |
| Bombs | rear | Lobbed backwards, explode after a short fuse |
| Mines | mine slot | Explode when a car drives over them and spin it out |

Ammo is refilled between races and by ammo crates during a race. A wrecked car explodes, loses a few seconds and re-enters the track on the road.

**Tracks.** Each race uses a procedurally generated circuit (technical grid-style layouts with hairpins and switchbacks, flowing curves, rounded polygons) in one of five themes: *Green Valley*, *Dusty Canyon*, *Frostbite Valley* (icy road), *Ember Ridge* and *Neon City*. Themes change surface grip, off-road drag, barriers, scenery and weather. The circuits are wide and roomy (`TRACK_SCALE` in `src/game/trackgen.ts` makes every track and its road bigger or smaller; the lap count follows, so a race stays about as long).

**Cars.** Six models with different strengths (all-rounder, light and fast, heavy bruiser, off-road rally car, supercar, armoured monster truck). Each has its own engine sound: a four-cylinder hum, a high-revving scream, a lumpy V8, a turbo whistle, a smooth V12 and a deep monster rumble. Engines rev through the gears, dip at every gear change, and you can rev yours on the grid before the lights go out; rivals close to you are heard too.

**Music.** Four original songs are written as data and played by the built-in synthesizer: a slow-burn theme for the menus and three race songs (*Redline*, *Neon Drive* and *Heat*), picked by the kind of track. Each race song's intro ends as the lights go out. Press **M** to mute the sound, or switch the music off on the title screen.

**Your own menu song.** The title screen has a **MENU SONG** row: press **Enter** and choose an audio file from your computer (MP3, M4A, OGG, WAV or FLAC) to play it in the menus instead of the built-in theme. The file is read by your browser and kept in its local storage (IndexedDB); it is never uploaded and is not part of the game. **← →** switch between your song and the built-in theme, **Backspace** removes it. Race music is always the built-in songs. Please do not commit music files to this repository: it is public, and the game has no need of them.

**Saving.** Your championship is saved in the browser (local storage) after every shop purchase and race. Use **Continue** on the title screen to resume.

## Development

```bash
npm run dev          # dev server with hot reload
npm run typecheck    # tsc --noEmit
npm test             # vitest
npm run build        # type-check and production build
```

Every push to `main` runs the tests, builds the game and publishes `dist/` to GitHub Pages (`.github/workflows/pages.yml`).

Extra dev-only pages served by `npm run dev`:

- `/gallery.html`: grid of generated tracks. Query parameters: `seed`, `count`, `style` (`grid`, `blob`, `wavy`).

The simulation (`src/game`) has no DOM dependencies, so full 15-car races run headless in the tests. They cover track generation, car physics, weapons, lap counting, the championship economy and an entire short season. A keyboard-like bot (`tests/helpers/bot.ts`, used by `tests/handling.test.ts`) checks that every car stays controllable, and `tests/steering.test.ts` checks how far a tap or a hold of a steering key turns the car; the handling constants live in `src/game/tuning.ts`. The key binding rules (`src/core/keymap.ts`) and the keyboard listener are tested without a browser too.

**Performance.** The track is painted once into cached texture tiles (`src/render/tileCache.ts`) and drawn as image blits, which keeps the game at 60 fps on large and high-DPI windows. Press **F** in the game for a frame-rate readout. If a machine still cannot keep up, the render resolution is lowered automatically (never below 60% of native).

**Audio.** Everything you hear is synthesised with the Web Audio API; there are no audio files. Engines (`src/core/engineSound.ts`) are looping buffers of exhaust pulses and body resonances rendered once per car, cross-faded and pitched while driving. Songs (`src/core/musicData.ts`) are chord progressions and 16-step patterns that compile into per-step events, and `src/core/musicPlayer.ts` plays them with a drum kit, bass, pads, guitars, plucked arpeggios and a lead through a shared reverb, delay and sidechain-style ducking. Add or change a song in `musicData.ts`; the tests check that every pattern is the right length and every melody stays in key.

### Project layout

```
src/
  main.ts             entry point
  style.css           menus and UI
  core/               input and key bindings, synthesised audio (engines, music, the player's own menu song), seeded RNG, math, local storage
  game/
    data.ts           cars, weapons, upgrades, themes, prizes, difficulty (tune the game here)
    trackgen.ts       procedural track generator and validation
    track.ts          track model: nearest-point queries, surfaces, start grid
    car.ts            car stats and arcade physics (slip-angle tyre model)
    physics.ts        capsule car-vs-car and car-vs-wall collisions
    weapons.ts        guns, lasers, missiles, bombs, mines, explosions, damage
    ai.ts             computer driver (racing line, braking planner, avoidance, weapons)
    race.ts           race simulation: countdown, laps, pickups, wrecks, results
    championship.ts   season state, opponents, shop rules, results and standings
    cheats.ts         secret driver names (unlimited money, maxed car)
  render/             track, cars, particles, HUD and minimap (Canvas 2D)
  ui/                 title, setup, garage, results, pause screens and the app controller
tests/                vitest suites
```

### Tuning

- Car handling: `src/game/tuning.ts` (grip, speed, steering ramp and turn limits, walls, driving aid), plus the models in `src/game/data.ts` and the constants at the top of `src/game/car.ts`. Weapon balance: `src/game/data.ts`.
- Engine sounds: `ENGINE_PROFILES` in `src/core/engineSound.ts` (cylinders, revs, gears, lumpiness, resonances, turbo whistle). Music: the songs and `THEME_SONG` in `src/core/musicData.ts`, the instrument voices and mix levels in `src/core/musicPlayer.ts`, the overall music level in `MUSIC_LEVEL` in `src/core/audio.ts`.
- Opponent strength and aggression: `DIFFICULTIES` in `src/game/data.ts`, plus the weights at the top of `src/game/ai.ts`.
- Prize money and points: `PRIZE_BASE` and `POINTS_TABLE` in `src/game/data.ts`.
- Track shapes: `src/game/trackgen.ts` (`TRACK_SCALE`, width, minimum corner radius and clearance constants at the top).
