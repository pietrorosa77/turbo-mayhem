# Turbo Mayhem

A top-down arcade **combat racing championship** that runs in the browser, in the spirit of *Super Cars II*, *Micro Machines* and *All Terrain Racing*.

Pick a car, race the computer drivers, shoot, mine and bomb your way through the pack, spend your winnings on upgrades and win the season. **Every race is on a freshly generated track**, and up to **four people can play on one screen**. Prefer a quick game? Play a **single race** (with as many cars as you like), or go to **practice** and try every weapon on the computer cars. Want to settle a score? A **death race** puts two to four people on the same track and nobody else.

No assets, no external services and no runtime dependencies: all graphics and sounds are drawn and synthesised in code.

**Play online: <https://pietrorosa77.github.io/turbo-mayhem/>**

Choose **BACK TO GAME COLLECTION** on the title screen to open [Pietro's Arcade](https://pietrorosa77.github.io/tank-arena/arcade/).

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Ways to play](#ways-to-play)
- [Controls](#controls)
- [Playing on a phone](#playing-on-a-phone)
- [Playing with friends: split screen for up to four](#playing-with-friends-split-screen-for-up-to-four)
- [How the game works](#how-the-game-works)
- [Cheats](#cheats)
- [How the program is built](#how-the-program-is-built) (diagrams)
- [Development](#development)
- [Credits](#credits)

## Features

- **Three ways to play**: the **championship** (a season of 4 to 10 races, 15 cars on the grid, points for the final standings and prize money for every finishing position), a **single race** on the track, laps, budget and number of cars (2 to 15) you choose, and **practice**, an endless session with every weapon to try on the computer cars.
- **Death race**: two to four people on the same track and no computer cars at all. It is a single race whose number of cars is the number of players, with a shortcut on the title screen.
- **Hardcore damage** (a championship option): armor stays damaged from race to race and repairs cost money, for a season where every hit counts.
- **Track codes**: every single race has a short code that brings the same track back, to race it again or to send to a friend.
- **Wrecks that stay out**: in a single race (and so in a death race) a wrecked car can be out for good, and the last car on the road wins.
- **A new track every race**: procedurally generated circuits in five themes (grass, desert, ice, lava and neon city).
- **Combat**: machine guns, lasers, a flamethrower, homing missiles, bombs, an oil slick, mines and the **plasma cannon** that destroys a car in one hit, fired forwards and backwards; the **C** key drops mines, or the bombs, oil slick or magnetic shield you mount on it. The **magnetic shield** goes in any weapon slot and, for four to five seconds, stops every weapon.
- **Garage**: spend money on engine, tires, armor and weapons between races, on a **dealership** that swaps your car for another model, and on **special equipment**: **nitro** (up to 10 canisters, each a massive burst of speed), the **turbo jump** (up to 5 charges: leap over rivals, mines and the bends of the track) and the very expensive **all-terrain wheels** that never slow down off the track.
- **Rivals with a wallet**: the computer drivers earn prize money from the races they really finish in and shop in the same garage, at the same prices. Those who finish well soon turn up with nitro, a shield and turbo jumps of their own, and use them.
- **Power-ups on the road**: cash, ammo, repairs and the **all-terrain tires** that make grass, sand and snow as grippy as the road for a few seconds.
- **Boost strips and ramps** on the straights: drive over a **boost strip** for a short burst of nitro that costs nothing, or take a **ramp** to fly along the road like a free turbo jump.
- **Mystery crates and road hazards**: pink **mystery crates** hold one surprise (a shield, a free turbo, armor, full magazines or cash), and patches of **mud** and **ice** on the straights drag cars down or take their grip away.
- **Save slots, career and trophies**: up to three seasons can be saved at once (a new championship no longer replaces the old one), and **CAREER** keeps your statistics and 14 **trophies** over every race you run.
- **Night mode**: race in the dark, by headlights and street lamps (in **SETTINGS** and in the pause menu; add `?night` to the address to try it).
- **Wider roads**: for a driver who keeps ending up on the grass, **TRACK WIDTH** (in **SETTINGS** and on every setup) makes the road **WIDE** (40 % wider) or **EXTRA WIDE** (80 % wider), with gentler corners; see [Wider roads](#wider-roads).
- **Plays on a phone**: buttons on the screen (a bar under the left thumb to steer, the brake, the weapons, the nitro and the turbo jump under the right one), the car goes by itself, menus laid out for a small screen; see [Playing on a phone](#playing-on-a-phone).
- **Installable app**: put the game on the home screen of a phone (or among the programs of a computer) and it opens full screen, with no address bar, and starts even with no connection; see [Installing the game as an app](#installing-the-game-as-an-app).
- **A guide to the track**: **ON THE TRACK** (in HOW TO PLAY, and as TRACK GUIDE in the pause menu) shows a picture of everything you can find on a track, from the crates to the mines, the ramps and the walls, and says what each one does.
- **1 to 4 players on one screen** (split screen), with keyboard or game pads: choose **MULTIPLAYER** on the title screen. The computer fills the rest of the 15-car field (or nothing of it, in a death race).
- **Your own keys**: every action of every player can be rebound, from the settings, the pause menu, **or right in the garage and the setup before a race**; game pads are supported too, and they **rumble** when the car is hit.
- **The setup remembers** each player's car, colour and name and the options of the last game.
- **Twelve cars**, from a wedge supercar and an open-wheel racer to a hot rod, a pickup and a bubble microcar, each with its own shape and engine sound; **four original songs** and all effects synthesised live, plus an optional menu song of your own.
- **Fast**: the track and the tyre marks live in cached tiles, and the cars and the HUD are drawn from cached pictures; 60 fps on large and high-DPI windows, split screen for four included, with an automatic resolution fallback.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

To get a standalone build:

```bash
npm run build        # outputs dist/
```

`dist/index.html` also works when opened straight from disk (double-click it); no web server is needed. `npm run preview` serves the build locally. (The installable app, see [Installing the game as an app](#installing-the-game-as-an-app), needs a server, over https or on localhost: a page opened from a file has none of it, and `npm run preview` is enough to try it.)

Requires Node 18 or newer to build. Any modern browser can play, on a computer or on a phone.

## Ways to play

The title screen offers three ways to play, **MULTIPLAYER**, which is any of them with two to four people, and **DEATH RACE**, a single race with nobody but people in it. They all start on the same setup screen, where the **MODE** row switches between them.

| Mode | What it is | What you set up |
| --- | --- | --- |
| **Championship** | A season of 4 to 10 races. Prize money and points carry over from race to race, and the season is saved. | Difficulty, the length of the season, **DAMAGE** (cars repaired free after every race, or [hardcore](#hardcore-damage)) and **TRACK WIDTH** (see [Wider roads](#wider-roads)) |
| **Single race** | One race, nothing saved. Afterwards choose **RACE AGAIN** (a new track and new opponents, same options), **SAME TRACK** (this track and these opponents once more, to beat your time) or **MAIN MENU**. The computer drivers are as strong as in the second (Rookie), third (Pro) or fourth (Legend) race of a season (they are given the money such a driver would have won by then, see [Rivals and their money](#rivals-and-their-money)), and never carry a plasma cannon. | Difficulty (not asked when no computer drives), **LAPS** (the track decides, or 2 to 8), **CARS** (how many cars race, the players included: 2 to 15, or as many as there are players at the least), **WRECKS** (a wrecked car comes back, or is out for good: see [Wrecks that stay out](#wrecks-that-stay-out)), **TRACK** (random or one of the five themes), **TRACK CODE** (see [Track codes](#track-codes)), **TRACK WIDTH** (see [Wider roads](#wider-roads)) and **BUDGET**, the cash to spend in the garage (none, $1,500, $5,000, $15,000, $30,000 or unlimited) |
| **Practice** | An endless drive in a fully upgraded car with every weapon, the special wheels, endless ammunition, endless nitro and endless turbo jumps, with computer cars to practise on (they never run dry either, so **FIGHT BACK** stays lively, and they carry no nitro, jumps or shield of their own). Nothing is saved or scored: the panel counts the cars you have wrecked. | **TRACK**, **TRACK WIDTH**, **TARGETS** (3, 6, 10 or 14 cars) and **FIGHT BACK** (whether the computer cars shoot at you) |

In **practice** you start behind the computer cars, which drive a little slower than usual so that you can catch up with them. The garage becomes a **LOADOUT** screen where you choose the weapons for the front and rear slots: press **Enter** on a weapon to mount it (again to move it between front and rear), or use the front and rear keys. You can change weapons at any time: press **Enter** while driving (it opens the loadout of the player who pressed it) or choose **CHANGE WEAPONS** in the pause menu (every player in turn). There is no finish line, no position and no prize money, and only repair crates and tires lie along the road.

The secret driver names (see [Cheats](#cheats)) work in championships and single races.

### Death race

A death race is a **single race with only people in it**: two, three or four players on one screen, each in a car and a garage of their own, and no computer drivers to hide behind or to blame. Choose **DEATH RACE** on the title screen (it opens the single-race setup with two players and two cars), or set it up yourself: in a single race, put **PLAYERS** at 2, 3 or 4 and the **CARS** row at the number of players. The setup then calls the race a death race (the **DIFFICULTY** row goes away, since no computer drives).

- **CARS** goes from 2 (or from the number of players, when they are more) to 15, wrapping round: with one player a few cars make a duel, with fifteen it is the usual field. The computer drivers are the first ones of the usual field, so the same names turn up in a smaller race.
- **A field of only people stays that way**: when you change the number of players, the number of cars follows while it equals the number of players (2 players and 2 cars become 3 players and 3 cars). Any other number of cars is left alone, unless it is too few for the people who play. One player cannot race alone, so a death race that loses all but one of its players has the two cars every race needs: the player and a computer driver.
- **The race ends when every player has finished** and, with no computer cars to wait for, at once. Every player gets a place, the results screen is called **DEATH RACE RESULTS** and **RACE AGAIN** plays another one on a new track.
- A car goes on autopilot after its player has crossed the line, so somebody who finished early does not block the track while the others carry on. Wrecks, bounties, pickups and every weapon work as in any race.
- The keyboard limits apply as in any [split-screen game](#playing-with-friends-split-screen-for-up-to-four): for three or four players, a game pad each is the comfortable way.

### Track codes

Every single race has a **track code** such as `1Z141Z3-V`: the seed of the race in base 36, a dash, and a letter for the scenery (M meadow, D desert, A arctic, V volcano, C city). The same code brings back **the same track** (and the same computer drivers, the same start grid and the same pickups) on any computer. A race on a [wider road](#wider-roads) has a digit after the letter: `1Z141Z3-V2` is the same race on a **WIDE** road and `1Z141Z3-V3` on an **EXTRA WIDE** one. A code with no digit is the usual road, which is every code that was made before the roads could be wider.

- The code is shown in the garage, under the track, and on the results with a **COPY CODE** button.
- **SAME TRACK** on the results plays that track once more. **RACE AGAIN** is a new random track, unless the race was started from a code (then it is that track again).
- In the single-race setup, type or paste a code in the **TRACK CODE** row to race it. Capitals, spaces and dashes do not matter. The **TRACK** row then follows the code (the scenery is in it), and so does the **TRACK WIDTH** row (it says the width is set by the code). A text that is not a code is flagged in red and **START** will not go on until it is fixed or emptied.
- The people playing and the number of cars decide which computer drivers turn up (the track is the same regardless).

### Wrecks that stay out

In a single race the **WRECKS** row of the setup says what becomes of a car that is wrecked: **RESPAWN** (the usual: it is back on the road, repaired to 65%, after two seconds) or **OUT**, where it is out of the race for good. It stays where it stopped, burning, for the rest of the race, and the others have to get round it. Any single race can be played this way, and it makes a death race a real one.

- **Who wins.** A car that crosses the line first wins as always. If only one car is left that is not out, and nobody has crossed the line yet, **the last car standing wins at once**, without having to finish: the race ends, with a "LAST CAR STANDING!" banner. Two people in a two-car death race are a duel to the death: the first wreck ends it.
- **The order of the results.** The cars that finished come first, in the order they crossed the line, then those still racing (by how far they got), then the cars that are out, the one that lasted longest ahead. A car that has already crossed the line is never put out: it is done racing and comes back after a wreck as usual.
- **When a person is out.** Their screen says **YOU ARE OUT!**, then follows the leader, with where they finished (**OUT 3RD**) and how many cars are left on the HUD instead of their gauges; the standings mark the cars that are out. The race goes on for the others. When every person is out (or finished) the computer cars get a few seconds to carry on and the race ends, or **Enter** ends it at once. Their wrecks stay in the way meanwhile, which the computer drivers steer round.
- Practice and the championship always respawn.

### The setup remembers

The setup screen starts from what the last game used: each player's car, colour and name, the difficulty, the length of the season, the laps, the number of cars, the budget and the practice options. The title screen still decides the mode and the number of people (and a death race's cars). The secret driver names are never remembered, so a cheat does not stay switched on in every game that follows, and neither is a track code.

### Save slots

Up to **three seasons** can be kept at once. A new championship goes in the **first empty slot** (the **SAVE IN** row of the setup says which, and what it would replace if all three are full; the arrows pick another), so starting a new season no longer replaces the old one. With one season saved, **CONTINUE** goes straight into it, as it always did; with more than one it opens **SAVED SEASONS**, where each slot has **PLAY** and **DELETE** (which asks twice). Slot 1 is the save the game always had (the same key and the same backup), so a season saved before there were slots is simply in the first. Single races, death races and practice are never saved.

The slots are switched off with `?off=slots`: the game then keeps the one save it always had, and the seasons in the other slots are left alone, out of sight, until the switch is on again.

### Career and trophies

**CAREER** (next to **CREDITS** on the title screen) keeps the statistics of **player 1** over every race run, in a championship or on its own (not practice): races, wins, podiums (in races of four cars or more), fastest laps, championships (and hardcore ones), cars wrecked, times wrecked, clean wins (without being wrecked), wins as the last car standing, ramps taken, boost strips, mystery crates and prize money. Fourteen **trophies** are earned by those deeds, from **First Flag** to **Hardcore Hero**; the screen shows how far along each one is, and the race that earns one says so under its result. The career is kept in this browser under a key of its own (`turbo-mayhem-stats`), apart from the saves; **RESET CAREER** wipes it (asking twice).

It is switched off with `?off=career`: nothing is counted, shown or kept, and the CAREER button is not there.

### Night mode

**NIGHT MODE** (in **SETTINGS**, and in the pause menu in the middle of a race, where it takes effect at once) puts every race in the dark. The cars switch on their **headlights** (a beam that is longer for the people than for the computer drivers, and longer the faster the car goes, because the camera pulls back with the speed) and their **tail lights** (brighter under the brakes), and the nitro and the shield glow when they are used. **Street lamps** stand along the edge of the road, one side and then the other, so that the bends can be read from afar. **Pickups** glow in their own colour, the pads and patches on the road are lit a little, and mines blink red. Shots, flames, lasers and explosions light up what is around them, and a wreck burns with an orange glow. The HUD, the minimap and the menus stay as bright as by day.

It is only how a race looks: nothing in the race knows about it (the simulation, the computer drivers, the saves and the career are untouched), so it can be switched on and off at any time, in a split screen too (each view is lit by the cars in it). Add `?night` to the address to try it without changing the setting. It is switched off for good with `?off=night`: the rows disappear and every race is by day, whatever the setting or `?night` say.

### Wider roads

The road is narrow for a car this fast: even a careful keyboard driver spends some of every lap on the grass, and somebody who steers in jerks, as a keyboard makes you do, spends a good deal more. **TRACK WIDTH** gives the road more room: **NORMAL** (the road as it always was), **WIDE** (1.4 times as wide) or **EXTRA WIDE** (1.8 times as wide). The grass, the barriers, the pickups, the pads, the start grid and the lines of the computer drivers follow the road, and the computer drivers take the corners as before, since their speed comes from the bend of the road and not from its width.

- **Where.** **TRACK WIDTH** in **SETTINGS**, or the **TRACK WIDTH** row of the setup of a championship, a single race and practice (they are the same setting, which stays as you leave it). It applies to the next track that is made, so choosing it in the middle of a season gives the next race a wider road (the garage then says **WIDE ROAD** or **EXTRA WIDE ROAD** on the race card), and the race you are in is not changed.
- **Gentler corners.** A wider road cannot take a tight corner (its inside edge would fold over itself), so the generator asks for gentler ones from the start, and for more room between the parts of the circuit that come close. The same seed therefore gives, on a WIDE road, mostly the same layout with gentler corners and, on an EXTRA WIDE road, often another layout (more flowing circuits, fewer tight technical ones). On NORMAL it is exactly the circuit it always was, to the last digit (`tests/trackgen.test.ts` keeps five tracks of the generator as it was), so the track code of a race from before still brings back the same track.
- **Track codes** remember the width with a digit at the end (see [Track codes](#track-codes)). A code fixes the road it was made on, and the **TRACK WIDTH** row of the setup says so.
- **How wide.** The two factors (`TRACK_WIDTHS` in `src/game/data.ts`) were chosen with the bot of `tests/helpers/bot.ts`, on eight tracks with four cars. Driving like a keyboard player who struggles (it reacts in a quarter of a second and misjudges corners), it spends about 43 % of its time off the road on NORMAL, 25 % on WIDE and 10 % on EXTRA WIDE, and hits a wall hard 11, 4 and 1 times a lap. One that drives carefully is off the road about 2 % of the time on NORMAL and hardly at all on the others. `tests/handling.test.ts` keeps this: the wider the road, the less a struggling driver leaves it.
- It is switched off with `?off=width` (see [Releases and rolling back](#releases-and-rolling-back)): every road is NORMAL, the rows are not offered, and a code with a digit brings the usual road.

## Controls

These are the default keys. **Every one of them can be changed**: choose **SETTINGS**, then **CONTROLS**, on the title screen, or **CONTROLS** in the pause menu, in the garage or in the setup before a race (see [Your own keys](#your-own-keys)).

### Player 1 (and everybody, for the shared keys)

| Key | Action |
| --- | --- |
| **↑** | Accelerate |
| **↓** | Brake, then reverse |
| **←  →** | Steer |
| **Z** | Fire the **front** weapon (machine gun, laser, missiles) |
| **X** | Fire the **rear** weapon (rear gun, laser, bombs) |
| **C** | **Drop** a mine behind you. The drop key carries mines, or the bombs, the oil slick or the magnetic shield if you mount them on it in the garage |
| **Space** | **Nitro**: a massive burst of speed for 3 seconds. One canister per press (see [Special equipment](#special-equipment)) |
| **B** | **Turbo jump**: leap into the air for about a second, over cars, mines, oil and the barrier. One charge per press (see [Special equipment](#special-equipment)) |
| **R** | Put your car back on the road if you are stuck |
| **P** / **Esc** | Pause (anybody can) |
| **M** | Sound on / off |
| **F** | Show the frame rate (FPS) |
| **Enter** | Confirm in menus, or skip to the results after everybody has crossed the finish line |

Menus are fully keyboard driven (↑ ↓ to select, ← → to change a value, Enter to confirm) and also respond to the mouse and to a game pad. In the garage, your front, rear and drop keys (**Z**, **X** and **C**) mount the highlighted weapon on the front, the rear or the drop slot.

**Steering.** The wheel eases in and out instead of snapping to full lock: a short tap nudges the car a few degrees, holding the key turns it further, and the car turns more gently the faster it goes. Tires add grip and steering, so a car with better tires can turn harder before it slides.

### Players 2, 3 and 4

Everybody gets a different corner of the keyboard:

| Action | Player 2 | Player 3 | Player 4 |
| --- | --- | --- | --- |
| Accelerate | **W** | **I** | **Numpad 8** |
| Brake / reverse | **S** | **K** | **Numpad 5** |
| Steer left | **A** | **J** | **Numpad 4** |
| Steer right | **D** | **L** | **Numpad 6** |
| Front weapon | **Q** | **U** | **Numpad 7** |
| Rear weapon | **E** | **O** | **Numpad 9** |
| Drop (mines, bombs, oil or shield) | **V** | **,** | **Numpad 0** |
| Nitro | **G** | **H** | **Numpad +** |
| Turbo jump | **N** | **Y** | **Numpad -** |
| Reset car | **T** | **.** | **Numpad .** |

Pause, sound and the frame rate are shared and stay on **P**, **M** and **F**.

> Keyboards cannot register every combination of keys at once ("ghosting"), and three or four people on one keyboard is a squeeze. **A game pad each is the comfortable way to play with three or four.**

### Game pads

Any pad with the standard layout (Xbox, PlayStation, Switch Pro and most others) works. Open **CONTROLS** (in **SETTINGS**), choose the player, select the **DEVICE** row, press **Enter** and then any button on the pad you want that player to use (or use **← →** to pick a pad by number; **Backspace** goes back to the keyboard). A pad drives one car, and the player's keys keep working too.

**Rumble.** A pad that can vibrate (Chrome and Edge pass that on; other browsers may not) rumbles when its car is hit, bumps a wall, lands a jump, lights the nitro or is wrecked, harder for harder blows, and a little while the nitro burns. It is the same measure as the screen shake, so it feels like what you see. Switch it off with **PAD RUMBLE** in **SETTINGS**.

| Pad | Action |
| --- | --- |
| **RT** | Accelerate |
| **LT** | Brake, then reverse |
| **Left stick** or **d-pad** | Steer (the stick is analog) |
| **X** | Front weapon |
| **Y** | Rear weapon |
| **B** | Drop a mine (or the bombs, oil slick or shield mounted on the drop key) |
| **RB** | Nitro |
| **LB** | Turbo jump |
| **Back / View** | Reset car |
| **Start / Menu** | Pause |
| **A** | Confirm in menus (and skip to the results once everybody has finished) |
| **B** | Back in menus (it drops in a race) |

Any connected pad can also move around the menus, even before it has been given to a player. Browsers only show a pad after a button has been pressed on it.

### Your own keys

You can open the **CONTROLS** screen from four places: **SETTINGS** on the title screen, the **pause menu**, **the garage** (the **CONTROLS** button right under **START**: it opens on the keys of the player whose turn it is) and **the setup** (the **CONTROLS** button in the corner of the heading). So you never have to quit to the main menu to change a key before a race: change it, press **BACK**, and the garage shows your new keys (on its chips, its weapon badges and its hint line) as you left everything else.

The screen lists the actions of one player at a time (pick the player in the first row), with room for **two keys** each (for example both the arrows and **W A S D**):

- **↑ ↓** pick an action, **← →** pick its first or second key, **Enter** (or a click) then press the new key. **Esc** cancels.
- **Backspace** removes the selected key; an action always keeps at least one key.
- A key can do one thing only, **even across players**. Pressing a key that is already used swaps the two actions' keys (or takes it from an action that has a spare one). **Reset all to defaults** puts everything back.
- Keys you cannot use: **Esc**, **Enter**, **Backspace** and **Tab** (menus), **Ctrl**, **Alt**, the Windows/Command key and the **F1-F12** keys (browser and system), and the lock keys. Shift, Space, digits, the numpad and the punctuation keys are fine.
- The menus always work with the arrow keys, Enter and Esc, and also with every player's driving keys, so you can never lock yourself out.
- Letters follow the character printed on the key, so Dvorak, AZERTY and QWERTZ players just press the key they mean (numpad keys are matched by position, so Num Lock does not matter). Your choices are saved in the browser. The HUD, garage and help screen show your keys, or your pad's buttons.

## Playing on a phone

Open the game in the browser of a phone or a tablet and play: there are buttons on the screen instead of keys. **Turn the phone on its side** (the game is a good deal better that way: the road is seen from the side, as it is on a computer; upright, it is a narrow slice of it, and the game says so).

| Where | What it is |
| --- | --- |
| **Left thumb**, the bar at the bottom | **Steering.** Put a thumb anywhere on the bar and slide it: the further from the middle, the harder the wheels turn, and a thumb in the middle drives straight. The bar reaches to the edge of the screen, so it is found by feel |
| **Right thumb**, bottom row | **FRONT** and **REAR** fire the weapons mounted there (each shows its ammunition and its reload), and **BRAKE** slows down and then reverses |
| **Right thumb**, the row above | **DROP** (mines, or the bombs, oil or shield mounted there), and **NITRO** and **JUMP** for a car that brought some (practice has them all) |
| Top left, under the position | **PAUSE** and **RESET** (put the car back on the road), and in practice **WEAPONS** |
| In the middle, after the finish | **RESULTS** skips to the results once you have crossed the line and the others race on |

**The car accelerates by itself**: the one pedal that is left is the brake, so that both thumbs are free for steering and shooting. Fingers are independent, so you can steer, fire and brake at once.

**Steering sensitivity.** How much a slide of the thumb turns the wheels comes in five levels, from **1** (gentle: it takes a long slide) to **5** (quick: the bar as it first was, which was found too quick on a phone). It starts at **3**, which turns the wheels about a quarter less than 5 for the same place of the thumb, and full lock is about nine tenths of the way from the middle of the bar to its end. Change it with **TOUCH SENSITIVITY** in **SETTINGS**, or with **SENSITIVITY** in the **pause menu**, which is the quick way to find the right one: pause, tap it (a tap goes round, from 5 back to 1), resume, and feel the difference at once. At every level a thumb in the middle drives straight and a thumb at the end of the bar has full lock; the game also bends what the bar gives it (`TUNING.steerExpo`), so a small slide is a small turn.

On a screen as short as a phone's on its side the camera comes **closer** (`touchZoom`), and the HUD is laid out again for it: the standings and the weapon panels give way to the buttons, which show the same things. The menus change too: side by side on a short screen (the title, the setup, the garage and the pause menu in two columns), one above the other upright, with bigger arrows and buttons, no hints for keys, and the badges that mount a weapon in the garage within reach of a thumb. **MULTIPLAYER** and **DEATH RACE** are not offered, because sharing a screen takes a keyboard or a game pad for each person.

The **pause menu** has **FULLSCREEN** where the browser allows it (Chrome on Android does; it also turns the screen on its side), which takes the address bar off the picture. An iPhone does not let a page go fullscreen: **Add to Home Screen** in Safari opens the game without the bar. The better way for both is to put the game on the home screen: see [Installing the game as an app](#installing-the-game-as-an-app) (an app that opened full screen has nothing to go into, so the pause menu does not offer FULLSCREEN there).

**It is on by itself** where the main pointer of the screen is a finger. **TOUCH CONTROLS** in **SETTINGS** (shown on screens that can be touched) says it by hand: **AUTO**, **ON** or **OFF** (for a keyboard or a game pad on a tablet: they work beside the buttons anyway). Add `?touch` to the address to try it on a computer, with the mouse for a finger, and `?off=touch` to switch it off for good: the buttons and the touch menus are then gone, whatever the setting says (the menus keep the layout they have on a small screen, which is only style).

How it is built: `src/core/touch.ts` is the geometry of the controls for a screen of a given size, the bookkeeping of the fingers (one steers; every button is held by its own finger, and a thumb that rolls from one button to the next takes the next) and the rule for when a screen is played by touch, all of it pure and tested without a browser. `src/render/touchHud.ts` draws what it says over the HUD every frame, so that a finger is answered at once, and `App` listens to the pointer events of the canvas and merges the fingers into the same keys the keyboard and the pads feed (see [From a key press (or a pad) to a car](#from-a-key-press-or-a-pad-to-a-car)).

### Installing the game as an app

Put the game on the home screen and it opens like any other app: **full screen, with no address bar, on its side**, and it **starts even when there is no connection** (a season is kept on the device anyway, so it goes on offline too). Nothing changes about how it is played, and a new version still reaches you by itself.

| Where | How |
| --- | --- |
| **Android** (Chrome, Edge, Samsung Internet) | **INSTALL APP** in **SETTINGS** (the browser's own offer, kept for the button), or **Install app** in the browser's menu |
| **iPhone and iPad** (Safari) | **Share**, then **Add to Home Screen**. Apple gives a page no button of its own for it, so the **INSTALL APP** row in **SETTINGS** only says how |
| **A computer** (Chrome, Edge) | **INSTALL APP** in **SETTINGS**, or the install icon at the end of the address bar |

The row is not there when the game is installed already or opened as an app, when the browser makes no offer (Firefox on a computer, for one), or with `?off=pwa`.

**Your saves.** On Android and on a computer the app shares the browser's data, so your seasons, settings and career are there. On an **iPhone or iPad** an app on the home screen keeps its data apart from Safari's: a season started in Safari is not in it (and the other way round), so start the season in the app.

**Why it cannot leave anybody on an old version.** An app that keeps its files has one way to go badly wrong, which is to go on showing them after the game has moved on, so the worker (`pwa/worker.ts`, whose rules are in its first lines) is built around not doing that:

- **The page is asked of the network first**, afresh (never from the browser's ten-minute memory of it), so a new version reaches everybody who is online as soon as it is published. The copy on the device is only for when there is no network, when the server is down (any 5xx) or when the page has not come in four seconds (`PATIENCE`). A missing page (404) is an answer, not an outage.
- **One build at a time, all or nothing.** The page, the program and the manifest (about 400 KB) are kept together, in a cache named after the build (the name is a hash of its files). It is only kept when every file has been had *and* the page names the very files that were kept (which is not so while the site is being replaced), otherwise nothing is kept and the worker in charge stays in charge. Once the new one is kept it takes over, and the caches of the old builds are deleted.
- **Only its own.** It answers the game's own files and nothing else: the visit counter and every other address go to the network as if there were no worker, and it never touches a cache whose name does not start with `turbo-mayhem-` (the site may be the home of other pages).
- **It keeps the game, not you.** The saves, the settings, the career and the menu song are where they always were (`localStorage` and IndexedDB) and this does not touch them.

**The files.** `pwa/manifest.ts` is the manifest (name, how it opens: `display` standalone with `display_override` fullscreen, `orientation` landscape as the FULLSCREEN button does, colours, icons); `public/icons` holds the icons (`icon-192.png`, `icon-512.png`, also used as a maskable icon, `apple-touch-icon.png` for an iPhone and the small `favicon-32.png`), which are pictures of `pwa/icon.svg` (open it in a browser at 512, 192, 180 and 32 pixels and save the picture; what matters is kept inside the part a round mask leaves); `pwa/worker.ts` is the worker, kept as text because the build's configuration cannot read a file of its own; `pwa/plugin.ts` is the build step that writes `sw.js` and `manifest.webmanifest` into the build with the list of files and the name of the build. The page's side is `src/core/pwa.ts`: `startPwa` links the manifest and registers the worker once the page has loaded (so it never competes with the game for the network), and `Installer` keeps the browser's offer for the INSTALL APP row. Both are pure, with everything the browser does handed in, and tested.

The dev server registers nothing (so what you edit shows at once), and neither does a page opened from a file. To try the app locally: `npm run build`, then `npm run preview`.

**Taking it out.**

- **For one visit:** `?off=pwa` (or `?safe`) in the address. The page then links no manifest, shows no INSTALL APP row, plays from the network and removes this game's worker and its caches from that browser (and no one else's), so it is also the way out of a browser that has gone wrong. Without it the app comes back.
- **For everybody:** set `PWA_MODE` to `'remove'` at the top of `vite.config.ts` and push. The build then writes a worker that deletes everything the app kept and unregisters itself, and the page stops asking for one and links no manifest; a browser that has the app is cleaned on its next visit and stays clean. Do this *before* `git revert -m 1 <the merge>` if the worker is the problem: a revert alone takes the code away, but a browser that already has the worker keeps it (harmlessly, since it asks the network first) until something cleans it.
- The icon on a home screen belongs to the phone: with the app gone it opens the game in the browser, as a shortcut does.

## Playing with friends: split screen for up to four

### How to start

1. On the title screen choose **MULTIPLAYER**. (**NEW CHAMPIONSHIP**, **SINGLE RACE** and **PRACTICE** open the same screen with one player selected; MULTIPLAYER simply starts with two. The **MODE** row picks what you play. **DEATH RACE** starts a single race with two players and no computer cars.)
2. On the **PLAYERS** row use **← →** to choose 2, 3 or 4 players.
3. Use the **PLAYER** row to pick whose car you are setting up, then choose a car, a colour and a driver name for each player (the colours of two players can never be the same).
4. Press **START**. The players visit the garage one after the other: **DONE** hands over to the next player, and the last player presses **START RACE** (or **START PRACTICE**).
5. Everybody drives with their own keys (see [Players 2, 3 and 4](#players-2-3-and-4)) or with a game pad (see [Game pads](#game-pads)).

To carry on a saved championship, use **CONTINUE**: the title screen shows how many players it has. Starting a new championship replaces the saved one.

### How it plays

| Players | Screen |
| --- | --- |
| 1 | The whole window |
| 2 | Two halves: side by side on a wide window, one above the other on a tall or nearly square one (whichever gives each player the bigger picture) |
| 3 | Three quarters of a 2x2 grid; the fourth quarter shows the shared minimap and standings |
| 4 | A 2x2 grid |

- **The field is 15 cars.** With three players there are 12 computer drivers, and they adjust their pace to the nearest human, so nobody is left alone at the back. (A single race can have fewer cars, down to one for each player: see [Death race](#death-race).)
- **Everybody has their own camera, HUD, minimap, cash and garage.** Before every race the players visit the garage one after the other (the title of the screen says whose turn it is), and the last one starts the race.
- **The race ends when every human has finished**: the computer drivers still on the track get a few seconds to cross the line, and anyone can press Enter to skip ahead.
- **After each race** the results show every human's prize money, bounties and points. At the end of the season each player gets a summary of their own, and the champion can be a person or a computer driver.
- **Saved games** keep all the players. An older single-player save is upgraded automatically.

Alone, the game plays as it always did. The `FPS` readout (press **F**) is handy on slower machines: four views cost more than one, and the game lowers its render resolution on its own when it cannot keep up.

## How the game works

**Championship.** You choose a car, colour, driver name, difficulty (Rookie, Pro, Legend) and the length of the season (4 to 10 races). Each race is 3 to 5 laps against 15 minus the number of players computer drivers; the lap count adapts to the track length. Points (25-20-16-13-11-10-9-8-7-6-5-4-3-2-1) decide the champion.

**Money.** A finishing position pays prize money, which grows as the season goes on. You also earn cash from crates on the road, a bounty for every rival you wreck and a bonus for the fastest lap.

**Garage.** Between races you spend money on:

- **Engine**: acceleration and top speed
- **Tires**: grip and less slowdown off the tarmac
- **Armor**: hit points and damage reduction
- **Weapons**: buy new ones and upgrade damage and ammunition (5 levels each); the **magnetic shield** is one of them
- **Special equipment**: **nitro** canisters, **turbo jumps** and the all-terrain **wheels** (see [Special equipment](#special-equipment))
- **Dealership**: swap your car for any other of the twelve models for a flat **$1,500**. Use the arrows of the **CAR** row (left and right, or the arrow buttons) to look at the cars, with their ratings compared to your own car's, and ENTER to buy. Everything you fitted to the old car (upgrades, weapons, wheels, nitro, jumps) goes across to the new one, and nothing is paid back for the old car, so a swap is a change of taste and handling, never a step back. It is in every garage that sells things: the championship and single races (with a budget to spend), not the practice loadout. The computer drivers keep the cars they have

Your rivals earn money too and shop in the same garage (see [Rivals and their money](#rivals-and-their-money)), so you have to keep investing. Speed without grip is hard to keep on the road, so pair engine upgrades with tires; the **CONTROL** bar in the garage shows how well your car holds its line.

### Hardcore damage

Choose **DAMAGE: HARDCORE** when you set up a championship (the default, **REPAIRED FREE**, is the game as it always was: the car is as good as new before every race). In a hardcore season:

- **The armor you have as you cross the finish line is the armor you start the next race with.** Hits your car takes afterwards, while it drives itself round until the race is over, are not billed to you. A car that is wrecked when the race ends counts as put back on the road (65% of its armor, as after any wreck). Whatever the damage, the mechanics get the car going again with **at least 25%** of its armor, even with no money to pay them.
- **The garage has a WORKSHOP.** Its **REPAIR** row puts back **a quarter of the car's full armor** each time you press ENTER, for what the hit points cost (about $6 a hit point, to the nearest $10: a quarter of a 125-point car is $190). A car with armor upgrades has more to put back, so it costs more. The ARMOR bar shows the points the car has now against its full armor.
- **A new car is a new car.** Swapping cars at the dealership gives you one that is as good as new.
- The repair crates on the road still work during a race (and so do the mystery crates, which can hold a repair of their own). The results say how much armor is left, and the title screen marks a hardcore season on **CONTINUE**.
- The computer drivers are not affected: they keep starting every race with their cars repaired. Single races, death races and practice never carry damage.

The option is switched off with `?off=hardcore` in the address (see [Releases and rolling back](#releases-and-rolling-back)): the row is not offered, and a hardcore season saved earlier is played with free repairs until it is back on. Hardcore adds only two optional fields to a save (`hardcore` on the season and `condition`, the share of armor, on a player), so an older version of the game still reads it.

**Driving aids.** Tracks change every race, so you cannot learn the corners. With driving aids on (the default) the car brakes for you, and an **AUTO-BRAKE** light shows on the HUD, when you are about to take a corner much too fast. Turn them on or off in **SETTINGS** or in the pause menu. If it is the road that is too narrow, see [Wider roads](#wider-roads).

**Weapons.** Each car has a front slot (**Z**), a rear slot (**X**) and a drop slot (**C**). The front and rear slots fire forwards and backwards; the drop slot leaves its weapon on the road behind you. It carries mines until you mount bombs, the oil slick or the magnetic shield on it in the garage (press the weapon's mount key, or click its badge). Bombs and oil may go on the rear slot or the drop slot, so you can keep a rear gun and still drop oil. Every slot has its own ammunition and reload, and a weapon mounted on two slots has a magazine in each.

| Weapon | Mounts | Notes |
| --- | --- | --- |
| Machine gun | front or rear | Starting weapon. Rapid fire, low damage |
| Laser | front or rear | Instant hit along a line |
| Flamethrower | front or rear | A stream of fire with a short reach (about 175 units) and a big magazine. It burns whatever is close |
| Missiles | front | Homing, with a blast radius |
| Bombs | rear or drop | Lobbed backwards, explode after a short fuse |
| Oil slick | rear or drop | Leaves a puddle on the road for 14 seconds. Every car that drives through it is spun out once (no damage), and then cannot be spun by oil again for 3 seconds. You are safe from your own oil for the first second and a half. The computer drivers steer round it |
| **Plasma cannon** | front or rear | **One bolt, one wreck.** Whatever it hits is destroyed, whatever its armor, and stays out about twice as long as after an ordinary wreck. Only a few shots (3 at level 1, 7 at level 5) and a long reload (2.4 seconds at level 1). The bolt flies through its owner and through cars that are still flashing after a respawn. It is the most expensive weapon in the garage |
| **Magnetic shield** | front, rear or drop | A bubble around the car that **stops every weapon for 4 seconds (5 at level 5)**: bullets bounce off it, and lasers, flames and even the plasma bolt are absorbed. Missiles, bombs and mines go off on its surface without hurting, pushing or spinning the car, and oil slicks do not catch it. Bumping into cars and walls still hurts. It is not a weapon to fire: it has a few charges (2 at level 1, 4 at level 5) and a long reload (9 seconds at level 1). Pressing its key while it is up wastes nothing, and it is lost if the car is wrecked. See [Special equipment](#special-equipment) |
| Mines | drop | Explode when a car drives over them and spin it out |

Only the **Legend** drivers ever carry a plasma cannon: a few of them (about one in six), only from the fifth race on and only once they can pay for it, and they hold their fire much longer with it than with other weapons. The computer drivers shop for the other weapons, the shield, nitro and turbo jumps as their money allows (see [Rivals and their money](#rivals-and-their-money)).

Ammo is refilled between races and by ammo crates during a race. A wrecked car explodes, loses a few seconds and re-enters the track on the road.

**Power-ups.** Groups of pickups lie along every track, and they come back after a while:

| Pickup | Effect |
| --- | --- |
| Cash crate | $100, $150 or $250, added to your winnings |
| Ammo crate | Refills half of every magazine (front, rear and drop) |
| Repair | Gives back 35% of your armor |
| **All-terrain tires** (the violet tire) | For **12 seconds** the car drives with the same grip and speed everywhere: grass, sand, snow and ice no longer slow it down. A violet ring shows who has them, and a timer shows how long is left. Taking a second pair starts the 12 seconds over. They are lost if the car is wrecked and take twice as long as the other pickups to come back. (The garage's [special wheels](#special-equipment) do the same for good) |

Computer drivers pick them up too.

### Everything on the track

**ON THE TRACK** in the game (the button in the corner of HOW TO PLAY, or TRACK GUIDE in the pause menu) shows a picture of each of these, painted by the very code that paints them in a race, with the words below. The numbers in its texts are read from the game's own constants, so they always match the rules.

| Thing | It looks like | What it does |
| --- | --- | --- |
| **Cash crate** | A gold disc with a $ | $100, $150 or $250 added to your winnings. Back 14 seconds after somebody takes it |
| **Ammo crate** | A blue crate with three bars | Refills half of every magazine: front, rear and drop |
| **Repair** | A green disc with a + | Gives back 35% of your armor, never more than a full bar |
| **All-terrain tires** | A violet tire, turning | For 12 seconds grass, sand, snow and ash do not slow you down. They take 24 seconds to come back |
| **Mystery crate** | A pink diamond with a ? | One prize, drawn when you open it: a free turbo (3 seconds), a shield (4 seconds), 60% of your armor, full magazines, or $300, $500 or $800. Back after 20 seconds (see [Mystery crates and road hazards](#mystery-crates-and-road-hazards)) |
| **Boost strip** | Yellow chevrons on a dark strip | 1.5 seconds of nitro, free (see [Boost strips and ramps](#boost-strips-and-ramps)) |
| **Ramp** | A grey wedge with a striped lip | A free jump along the road: 0.9 seconds in the air |
| **Mud** | A brown, churned-up patch on half of a straight | Rough ground on the road: slows you down and takes grip away, unless you have all-terrain tires or wheels |
| **Ice** | A pale, glossy sheet on half of a straight | Cuts your grip to 38% of the road's, whatever you drive on: steering and braking hardly work |
| **Mine** | A spiked black disc with a blinking red light | Armed after 0.7 seconds, then goes off under the first car over it: damage and a spin-out. It lies there for 50 seconds |
| **Oil slick** | A glossy black puddle | Spins out every car that drives through it, once. It stays for 14 seconds |
| **Bomb** | A black ball with a blinking red light | Goes off after 1.35 seconds, or sooner when a car comes close: a wide blast that spins cars out |
| **Burning wreck** | A burnt-out car, on fire | A car that has blown up. Solid: steer round it or jump it. It is put back after 2 seconds (3.6 after a plasma hit), and never where wrecks stay out |
| **Start / finish line** | The chequered line | A lap is complete each time you cross it; the first car over it on the last lap wins |
| **Rough ground** | The shoulder and the grass beside the tarmac | Slows you down and takes grip away, unless you have all-terrain tires or wheels. The Dirt Rally, Mega Monster and Trail Hauler hardly mind it |
| **Barrier** | The wall of tires, fence, snow, concrete or rock at the edge | Slows you down when you brush it and costs armor when you hit it hard. A turbo jump can fly over it |

A turbo jump flies over the mines, the bombs, the oil and the wrecks, and a magnetic shield keeps you safe from the mines, the bombs and the oil.

### Boost strips and ramps

Some of the straights of every track have something painted on them, the same for everybody, in every kind of game (a track code or **SAME TRACK** brings the same ones back, because they are worked out from the track's seed):

- **Boost strips** (yellow chevrons on a dark panel; one to three on a track, near the start of a straight, so a good corner exit is rewarded). Drive over one, along its arrows, and for **1.5 seconds** the engine pushes as hard as with nitro and the flame comes out of the back, **without using up a canister**. You can still brake, and the driving aid still brakes before a corner, but a boost makes the straight shorter, so brake in good time. A boost and a canister do not add up: the stronger push wins, so light a canister after the strip, not on it.
- **A ramp** (a grey wedge with a hazard-striped lip at the far end; at most one on a track, only where a long straight follows, and often to one side so that a car can choose to miss it). Drive onto it and the car takes off as with a [turbo jump](#special-equipment), **without costing a charge**. The ramp throws the car **along the road**, whichever way it came at it, so the flight comes down on the road (a ramp is only put where a jump at the speed of a car on nitro comes down on a straight). The rules of the jump apply: the car flies over cars, mines and oil for 0.9 seconds and cannot steer or brake until it lands.
- Both work for everybody: the computer drivers take them as they come, and they are drawn under the cars. A pad is set off once each time a car goes over it, and not by a car that is backing over it, crawling, crossing it sideways, in the air, spinning, wrecked or done.

### Mystery crates and road hazards

Two newer things on the road. Like the pads they are worked out from the track's seed (a track code brings the same ones back), they are the same for everybody, the computer drivers included, and they are only in championship and single races: never in practice, and not in the race behind the menus.

- **Mystery crates** (a pink diamond with a question mark; two to four on a track, away from the other crates and from the pads). Drive through one and it holds **one prize**, drawn when you open it: a **free turbo** (3 seconds of nitro, no canister used), a **magnetic shield** for 4 seconds, **60% of your armor** back, **every magazine full**, or **$300, $500 or $800** for your winnings. A message and a flash tell you what it was. Each prize is used on the spot and none touches what you carry from race to race (nitro, jumps), so a season's economy is not thrown off. A crate is back 20 seconds after somebody takes it.
- **Mud and ice** (one or two patches on the straights of a track, on **one half of the road**, so that there is always a clean way past, with straight road after them to get the car back in hand). **Mud** is rough ground laid on the road: it slows you down and takes your grip away exactly as the grass does, so better tires help, the rally cars hardly mind it, and all-terrain tires and wheels cancel it. **Ice** cuts the grip to **38% of the road's for every car**, whatever it drives on: the car turns and brakes hardly at all for as long as it is on it, so hold it straight or steer round it. Ice is the thing of arctic tracks and mud of the others (each turns up on the other's now and then). The computer drivers do not steer round either. A car in the air (a ramp, a turbo jump) flies over a patch, and a message tells you when you drive onto one.

Both have a kill switch (`?off=mystery` and `?off=hazards`; see [Releases and rolling back](#releases-and-rolling-back)). A race without them is exactly the race it was before: they have dice of their own and are placed after everything else (the crates, the pads and the physics of a car off a patch are untouched), and the guide leaves out what is switched off. Nothing is added to a save.

### Special equipment

The garage sells four things (the shield is a weapon, the rest are not) that are what the money is for late in a season. Rivals buy nitro, the shield and turbo jumps too, and use them (see [Rivals and their money](#rivals-and-their-money)).

**Nitro** (press **Space**, **G**, **H** or **Numpad +** for players 1 to 4, **RB** on a pad). A canister costs **$500** and a car holds up to **10**, which are kept from race to race (what you do not use is still there next time). Each press lights **one** canister, even if you hold the key down. For **3 seconds** the engine pushes three times as hard and the top speed goes up by half, and the last moments die away instead of cutting off. You can still brake: the brakes win over the nitro, and so does the driving aid before a corner, so a burst of nitro does not have to end in the wall. A wreck puts the flame out (the canisters you did not light are kept), and a car that is spun out gets no push while it spins. Flames come out of the back, and the picture shakes. In **practice** the supply never ends.

**Turbo jump** (press **B**, **N**, **Y** or **Numpad -** for players 1 to 4, **LB** on a pad). A charge costs **$700** and a car holds up to **5**, which are kept from race to race. Each press makes **one** jump: the car leaves the ground, a little faster than it was going (a car that is slow or standing is kicked forward along its nose), and **flies on the way it was going for 0.9 seconds**, which is about 540 units at a cruiser's top speed (some ten car lengths), and further with nitro. Up there:

- **Cars, mines, bombs and oil are below you.** A car in the air does not collide with other cars, does not set off mines or bombs, and oil does not catch it. It does not pick up crates either. Weapons still reach it: bullets, missiles, lasers, flames and the plasma bolt all can hit a car in the air, so a jump is not a shield.
- **The barrier is below you too.** You can fly over the barrier and across a bend, and cut the track short. But there is no steering, braking or pushing in the air: you land where the flight takes you, and if that is outside the barrier it puts you back on the road, which hurts a little. Come down more than about 250 units beyond the barrier (a long flight with nitro off a bend, say) and the car is put back on the road as if you had pressed reset. A jump is for straight lines: line up the car before you take off.
- **The race keeps count.** Laps and the order of the cars follow the car in the air, so a jump across the finish line counts. The car keeps to its own stretch of the track while it flies, however far it goes.
- A wreck ends a jump on the spot, and in **practice** the supply never ends.

The car grows a little and its shadow stays on the ground while it is up, and the **TURBO JUMP** panel on the HUD says **AIRBORNE** with the time left.

**All-terrain wheels** (**$20,000**, once). Wheels with a violet stripe that grip everywhere for good: grass, sand, snow and ice slow the car down no more than the road, just as with the tire power-up, but with no time limit and no pickup. They are the dearest thing in the garage, so they take a good season or the **$30,000** choice in a single race. A badge on the HUD tells you when they are doing their job. A wreck does not take them away.

**Magnetic shield** (a weapon: **$3,000**, upgrades $1,000 to $3,400). It can be mounted in any slot, so a car can carry it **instead of a gun on the front or rear, or on the drop key in place of the mines**. Fire it with the key of that slot and a cyan bubble surrounds the car for **4 seconds (5 at level 5)**: every weapon is stopped (bullets bounce off, the plasma bolt fizzles, explosions do nothing), but cars and walls still hurt. The panel of its slot on the HUD shows how long it has left, and the bubble blinks over its last second.

What you take with you is shown on the HUD: a **NITRO** panel and a **TURBO JUMP** panel to the left of the weapons (what is left, and the burn or the flight in progress) for a car that has them, and the shield's own panel lights up while it is up.

### Rivals and their money

The computer drivers play the same game as you. Nothing about them is made up from round numbers: **a rival earns the prize money, the cash from the crates and the bounties of the races it really finishes in, and spends it in the same garage, at the same prices.**

- **Their garage is worked out from the season's record.** Every race of the season is written down for all 15 cars: where each finished, what it earned and how much nitro and how many jumps it had left. Before race *n* a rival's garage is rebuilt by replaying the first *n* races: it starts with a little money, shops down its wish list, earns its prizes, uses up what it burned, shops again. Nothing extra is saved, so loading a game gives the same rivals again, and a save from before this existed still works (a rival then gets the prize its finishing positions paid, and counts everything it had as used up).
- **The ones who win get stronger.** A rival that keeps finishing near the front has more to spend than one stuck at the back, so the championship leaders turn up with a better engine, a shield and more nitro than the tail-enders.
- **Everybody has a style.** Each rival is a *racer* (engine, tires, nitro), a *brawler* (weapons and armor) or a *defender* (armor, oil and the shield), and buys down its own wish list, saving up for something it could afford after the next race and giving up on what is too far away (the wheels, for example, come last). Nitro and turbo jumps are used up, so no more than a third of a rival's money goes on them at a time: the engine keeps its turn.
- **When things appear.** Nobody has nitro in the first race. Some rivals have it from the second race, and nearly all by the fifth; turbo jumps and the shield come from the third race on and not to everybody; the special wheels are for the richest, late in a season. The plasma cannon stays rare (see the weapons table above).
- **They use it.** A rival lights a canister of nitro on a long open stretch (more readily when it has cars to catch, on the last lap or with a person close by), never where a corner is close, and rations itself with a wait between canisters. It raises its shield when a missile or plasma bolt is about to find it, or when bullets and flames are raining on it. And it takes a turbo jump to hop over a slower car (or a wreck) that is in its way, when it would land on the road, facing the right way and clear of other cars. A person's car on autopilot after the finish never touches what is in its owner's boot, a rival that has crossed the line keeps what it has left, and in practice the targets carry none of it.
- **The settings.** On **Rookie** a rival gets 0.55 of what it wins to spend and starts with nothing; on **Pro** all of it and $600; on **Legend** 1.6 times as much and $1,500 (`aiBudget` and `aiStart` in `DIFFICULTIES`, `src/game/data.ts`). In a **single race** the rivals are given the money of the 2nd (Rookie), 3rd (Pro) or 4th (Legend) race, worked out from their skill, since there is no record to replay.

**Tracks.** Each race uses a procedurally generated circuit (technical grid-style layouts with hairpins and switchbacks, flowing curves, rounded polygons) in one of five themes: *Green Valley*, *Dusty Canyon*, *Frostbite Valley* (icy road), *Ember Ridge* and *Neon City*. Themes change surface grip, off-road drag, barriers, scenery and weather. The circuits are wide and roomy (`TRACK_SCALE` in `src/game/trackgen.ts` makes every track and its road bigger or smaller; the lap count follows, so a race stays about as long), and the road can be made wider still: see [Wider roads](#wider-roads).

**Cars.** Twelve models, each with a shape of its own and different strengths; no car is better than another at everything.

| Car | What it is | Engine sound |
| --- | --- | --- |
| Street Cruiser | All-rounder, easy to drive | four-cylinder hum |
| Hot Dart | Light, fast and twitchy | high-revving scream |
| Road Bruiser | Heavy muscle car that wins the shoving matches | lumpy V8 |
| Dirt Rally | Superb grip, hardly slowed by rough ground | turbo whistle |
| Night Phantom | Supercar with the highest top speed | smooth V12 |
| Mega Monster | Armoured monster truck, slow to launch | deep rumble |
| Stiletto | Razor-sharp wedge supercar: brutal launch and brakes, breaks like glass | howling V10 |
| Fiamma GT | Elegant long-nosed coupe with silky handling | wailing flat-plane V8 |
| Open Wheeler | Exposed wheels, the best grip of all and almost no armor | screaming 12,500 rpm V10 |
| Hot Rod | Huge blown engine: wild off the line, loose in corners | lumpy V8 with a supercharger whine |
| Trail Hauler | Rugged pickup that shrugs off rough ground and rough drivers | gruff V6 |
| City Bubble | Tiny and quick to turn, a small target made of tin | buzzy three-cylinder |

The names are made up, and the shapes are only inspired by the kinds of car they are. Engines rev through the gears, dip at every gear change, and you can rev yours on the grid before the lights go out; rivals close to you are heard too. In a split screen every player's engine is heard, panned to the side of the screen their view is on. The computer cars are a different mix of models every season.

**Music.** Four original songs are written as data and played by the built-in synthesizer: a slow-burn theme for the menus and three race songs (*Redline*, *Neon Drive* and *Heat*), picked by the kind of track. Each race song's intro ends as the lights go out. Press **M** to mute the sound, or switch the music off in **SETTINGS**.

**Your own menu song.** **SETTINGS** has a **MENU SONG** row: press **Enter** and choose an audio file from your computer (MP3, M4A, OGG, WAV or FLAC) to play it in the menus instead of the built-in theme. The file is read by your browser and kept in its local storage (IndexedDB); it is never uploaded and is not part of the game. **← →** switch between your song and the built-in theme, **Backspace** removes it. Race music is always the built-in songs. Please do not commit music files to this repository: it is public, and the game has no need of them.

**Saving.** Your championship is saved in the browser (local storage) after every shop purchase and race. Use **Continue** on the title screen to resume. The save also remembers how many people play. Single races and practice sessions are never saved (and never replace a saved championship). The settings (sound, keys, pads, rumble) and the choices on the setup screen are kept in the browser too, apart from the championship.

**Credits.** The **CREDITS** button on the title screen rolls the credits. They start by themselves; the wheel, the arrow keys, a game pad stick or a mouse drag move them, and **Esc** goes back. They end with the address of the source code, and a **SOURCE CODE** button next to **BACK** (**←** and **→** pick one, **Enter** or a click presses it) opens the repository on GitHub in a new tab, for anybody who wants to read the code or fork it.

### Cheats

Type one of these as a **driver name** when you start a new championship (capital letters do not matter). With several players, every player whose name matches gets the cheat:

| Name | Effect |
| --- | --- |
| `pietro` | Unlimited money (shown as `$∞`): buy everything in the garage |
| `champion` | A fully upgraded car: engine, tires and armor at the top level, every weapon (the shield too) at the top level, the all-terrain wheels and a full boot of 10 nitro canisters and 5 turbo jumps (which are filled up again after every race), missiles on the front and bombs on the rear |

They also apply when you continue an older save with that driver name. The names live in `src/game/cheats.ts`; delete a line there to remove a cheat.

## How the program is built

The game is a TypeScript program built with Vite. It has **no runtime dependencies**: the browser's own Canvas 2D, Web Audio, Gamepad and storage APIs do all the work. The code is split into four folders, and the dependencies between them only go one way:

- **`src/game`** is the simulation. It knows nothing about the browser (it only borrows the pure helpers `math.ts` and `rng.ts` from `core`), so whole 15-car races run in the unit tests.
- **`src/core`** wraps the browser: keys, pads, sound, saving.
- **`src/render`** draws a `Race` on a canvas. It reads the simulation and never changes it.
- **`src/ui`** holds the menus and the `App` controller that ties everything together.

### The layers

```mermaid
flowchart TB
    UI["<b>src/ui</b><br/>the App controller and the screens:<br/>title, setup, garage, results, pause, settings, controls, credits"]
    REN["<b>src/render</b><br/>RaceView, split-screen layout, tile cache,<br/>sprites, HUD, effects"]
    CORE["<b>src/core</b><br/>keys and pads, audio, saving, resolution governor"]
    GAME["<b>src/game</b><br/>championship, Race, cars, physics, weapons,<br/>AI, track generator, game data"]
    WEB["<b>The browser</b><br/>keyboard, gamepads, Canvas 2D, DOM,<br/>Web Audio, localStorage, IndexedDB"]

    UI --> REN
    UI --> CORE
    UI --> GAME
    REN --> GAME
    REN --> CORE
    CORE --> GAME
    CORE --> WEB
    REN --> WEB
    UI --> WEB
```

### What exists while the game runs

```mermaid
flowchart LR
    MAIN["main.ts"] --> APP["App (ui/app.ts)"]
    APP --> INPUT["Input: keyboard"]
    APP --> PADS["PadInput: game pads"]
    APP --> AUDIO["AudioEngine: sound and music"]
    APP --> GOVR["QualityGovernor: render resolution"]
    APP --> CFG["Settings: keys, pads, sound, music, aids"]
    APP --> SCREEN["the current Screen, plus overlays"]
    APP --> CHAMP["Championship: players, drivers, points, history<br/>(a throwaway one for a single race or practice)"]
    APP --> RULES["RaceRules: laps, scenery, opponent strength, number of cars, practice targets<br/>(only for a single race or practice)"]
    APP --> VIEW["RaceView: draws the race for every human"]
    CHAMP -- "createRace" --> RACE["Race: cars, humans, pickups, projectiles, results"]
    CHAMP -- "opponentSetup" --> RIV["rivals.ts: each computer driver's garage, replayed from the season's record"]
    RIV -. "same prices and rules" .-> SHOP["shop.ts: the garage"]
    RIV -- "its car" --> RACE
    RULES -. "createRace" .-> RACE
    VIEW -- "reads" --> RACE
    VIEW --> VPS["a viewport per human: camera, HUD state, messages"]
    VIEW --> TV["TrackView and TileCache"]
    VIEW --> FX["Effects: particles"]
    RACE --> CARS["Cars: the humans are driven by HumanDriver, the others by AIDriver"]
```

### The screens and the flow of a game

```mermaid
stateDiagram-v2
    [*] --> Title
    Title --> Setup: NEW CHAMPIONSHIP, SINGLE RACE, PRACTICE, MULTIPLAYER or DEATH RACE
    Title --> Garage: CONTINUE
    Setup --> Garage: START, 1 to 4 players (the Loadout screen in practice)
    Setup --> Controls: CONTROLS
    Controls --> Setup: BACK
    Garage --> Garage: DONE, the next player's garage
    Garage --> Controls: CONTROLS
    Controls --> Garage: BACK
    Garage --> Race: START RACE or START PRACTICE, last player
    Garage --> Title: MAIN MENU
    Race --> Paused: P, Esc or pad Start
    Paused --> Race: resume or restart
    Paused --> Loadout: practice only, CHANGE WEAPONS
    Race --> Loadout: practice only, Enter
    Loadout --> Race: BACK TO PRACTICE
    Paused --> Title: quit to menu
    Race --> Results: every human has finished
    Results --> Garage: championship, next race
    Results --> Garage: single race, RACE AGAIN or SAME TRACK
    Results --> Title: single race, MAIN MENU
    Results --> Finale: season over
    Finale --> Setup: NEW CHAMPIONSHIP
    Finale --> Title: MAIN MENU
    note right of Title: HOW TO PLAY, SETTINGS and CREDITS open on top of the title screen, ON THE TRACK on top of HOW TO PLAY or of the pause menu, CONTROLS on top of SETTINGS, of the pause menu, of the garage or of the setup
```

The menus are mounted on top of an *attract mode*: a computer-only race that runs on the canvas behind them. Help, the track guide, Settings, Controls and Credits are overlays: the screen under them is hidden, not destroyed, and it is told when it is on top again (`Screen.onResume`), which is how the garage and the setup show the keys you have just changed. A race that nobody finishes ends after 15 minutes; a practice session never ends by itself.

### What happens in a frame

`App.frame` runs once per display refresh. The simulation advances in fixed steps of 1/120 s (at most 8 per frame), so the physics behave the same on a 60 Hz and a 144 Hz screen.

```mermaid
sequenceDiagram
    participant B as Browser (requestAnimationFrame)
    participant A as App.frame
    participant P as PadInput
    participant V as RaceView
    participant S as Race (simulation)
    participant C as Canvas and tile cache

    B->>A: frame(now)
    A->>P: poll(now)
    P-->>A: button presses (menus, pause, reset)
    A->>A: feedKeys: keys and pad of each player into HumanKeys
    A->>V: update(dt)
    loop fixed steps of 1/120 s
        V->>S: step()
        S-->>V: events (shots, hits, wrecks, pickups, laps)
    end
    V->>V: cameras, messages, engine and effect sounds, particles
    V->>C: tyre marks made since the last print go into the cached ground tiles (every 50 ms)
    A->>V: render(ctx, W, H)
    V->>C: one viewport per human (shared tile cache)
    V->>C: at night, the dark over the world of each viewport with the lights cut out of it (src/render/nightLayer.ts), under its HUD
    V->>C: HUD of each viewport (a picture repainted a few times a second when the screen is shared), shared minimap and standings
    A->>A: checkRaceEnd: results screen when the race is over
```

One simulation step (`Race.step`) does this, in order:

```mermaid
flowchart TB
    A["readInputs: humans from HumanKeys, computer from AIDriver (which also decides on nitro, the shield and the turbo jump)"] --> B["updatePatch (with hazards on) says which patch of mud or ice a car is on, then Car.integrate: tire model, surface (mud, ice, all-terrain tires and wheels), nitro, shield timer; in the air: no tires, no steering, just the flight"]
    B --> C["collide: car vs car, car vs wall (not for a car in the air)"]
    C --> D["updateTracking: progress, laps, finish"]
    D --> E["handleWeapons: guns, lasers, flames, missiles, bombs, oil, plasma, mines and the shield, and lights the nitro and takes off on a key press"]
    E --> F["projectiles and beams"]
    F --> G["updatePickups: cash, ammo, repair, tires, mystery crates"]
    G --> G2["updatePads: a car driving along a boost strip gets a burst of nitro, one driving onto a ramp takes off"]
    G2 --> H["updateWrecks: explosions and respawns"]
    H --> I["sortOrder: race positions"]
    I --> J["checkEnd: every human finished? (never in practice)"]
```

### From a key press (or a pad) to a car

Every key is bound to at most one of 43 actions (ten driving actions for each of four players, plus pause, sound and frame rate for everybody). A key press therefore always says *what* was meant and *who* pressed it.

```mermaid
flowchart TB
    KB["Keyboard"] --> INP["Input (core/input.ts)"]
    KEYS["Settings.keys: 43 actions, two keys each (core/keymap.ts)"] --> INP
    GPI["Gamepads"] --> PI["PadInput (core/gamepad.ts)"]
    PADS["Settings.pads: which pad each player uses"] --> PI
    TCH["Fingers on the screen (pointer events of the canvas)"] --> TI["TouchInput (core/touch.ts), with the layout of the controls"]

    INP -- "press: action and player" --> ACT["App.onAction"]
    PI -- "press: action and player (-1 for an unassigned pad)" --> ACT
    TI -- "taps: pause, reset, results, weapons" --> ACT
    INP -- "isDown(player, action)" --> FEED["App.feedKeys"]
    PI -- "stateOf(player): triggers, buttons, stick" --> FEED
    TI -- "held buttons, the steering bar, the throttle held for the driver" --> FEED

    ACT -- "menus" --> SCR["Screen.onAction(action, player)"]
    ACT -- "pause, reset, skip, practice loadout" --> RV["RaceView"]
    FEED --> HK["HumanKeys of each player: up, down, left, right, front, rear, mine, nitro, jump, stick"]
    HK --> RACE["Race: HumanDriver steering and pedals"]
    RACE --> CAR["Car.input and physics"]
```

In menus, any player's driving keys (and any pad) move the selection, so the menus are always reachable. While racing, the same keys drive the cars. A race played by touch (see [Playing on a phone](#playing-on-a-phone)) has one driver, and what their fingers hold is added to what their keys and pad hold: the steering bar acts as an analog stick, and the throttle is held for them until the brake is.

### How a split screen is drawn

```mermaid
flowchart TB
    LAY["splitLayout(players, W, H): one rectangle per human, plus a spare cell for three players"] --> CLIP
    CLIP["For each human: clip to their rectangle and set their camera and zoom (viewScale)"] --> WORLD
    WORLD["Draw the world: cached track tiles (tyre marks included), pickups, cars, projectiles, effects"] --> HUD
    HUD["Draw that player's HUD: position, lap, speed, armor, nitro, turbo jump, weapons, power-up timer"] --> NEXT{"Another human?"}
    NEXT -- "yes" --> CLIP
    NEXT -- "no" --> SPARE["With three players: shared minimap and standings in the spare cell"]
    TILES[("TileCache: the tiles are painted once and shared by every viewport")] -.-> WORLD
```

The expensive part of a frame, the road and the ground, is painted once into tiles of a texture atlas and then only copied (blitted). All the viewports of a frame share the same tiles; the cache is told which viewport starts a new frame so that the second view does not throw away the first view's tiles.

A HUD is many small drawings, and with four players there are four of them, which would cost more than the world. Each view therefore keeps its HUD as a picture (`HudLayer`), paints it about 20 times a second, and the views take turns so that a frame never has all of them to paint. The countdown and lap banners animate, so they are the one thing still drawn every frame.

### Saving and loading

```mermaid
flowchart TB
    RACE["Race finished"] --> REC["recordRace: points for all, prize money for each human, and for every car what it earned and had left of its nitro and jumps"]
    SHOP["Garage purchase"] --> SAVE
    REC --> SAVE["saveChampionship: localStorage key turbo-mayhem-save for slot 1, turbo-mayhem-save-2 and -3 for the others (the save it replaces, if it was good, becomes the same key with .prev)"]
    RACE --> STATS["recordCareer: the race of player 1, in a championship or alone, is added to the career (key turbo-mayhem-stats) and any trophy it earns is shown on the results"]
    SOLO["Single race or practice"] -. "never saved" .-> SAVE
    LOAD["CONTINUE on the title screen (SAVED SEASONS when more than one slot is used)"] --> CHK{"loadChampionship(slot): valid?"}
    CHK -- "version 2" --> NEW["add what the save does not list yet: new weapons at level 0, no wheels, no nitro, no turbo jumps (results without earnings are fine: see rivals.ts)"]
    NEW --> OK["apply cheats for the player names and continue"]
    CHK -- "version 1 (one player)" --> UP["upgradeSave: the player becomes players[0]"]
    UP --> NEW
    CHK -- "broken" --> BACK{"the backup of that slot, for example turbo-mayhem-save.prev: valid?"}
    BACK -- "yes" --> NEW
    BACK -- "no, or nothing was saved" --> DROP["discard the save: no CONTINUE button"]
    SET["Settings (keys, pads, sound, aids): key turbo-mayhem-settings"] --> LOAD2["loadSettings: invalid or old values fall back to defaults; old key lists (one player, four players without nitro, or without the turbo jump) are upgraded"]
```

The championship (`Championship`) holds `players[]` (the humans, who always take the first cars of the field), `drivers[]` (the computer drivers), the points of all 15 cars and the history of the season. Everything in it is plain JSON, the special wheels, the canisters of nitro and the turbo jumps of each player included. The computer drivers' garages are not in it: they are worked out again from `history` every time (see [Rivals and their money](#rivals-and-their-money)).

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
- In the dev server the running game is available in the browser console as `__app`, which is handy for jumping to a screen or fast-forwarding a race.

Add `?fps` to the address (or press **F** in the game) to see the frame rate.

### Project layout

```
src/
  main.ts             entry point
  style.css           menus and UI
  core/
    keymap.ts         the 43 bindable actions, default keys, rebinding rules, upgrades of older key lists (pure data, no DOM)
    input.ts          keyboard listener: key to (action, player), held keys, capture for rebinding
    gamepad.ts        game pads: standard layout to actions, presses with key repeat, pad per player
    haptics.ts        pad rumble: how hard a camera shake should shake a pad, and which pad, without ever getting in the way (pure, tested with a made-up pad)
    controls.ts       what each player's controls are called on screen (keys or pad buttons)
    storage.ts        settings, the remembered setup, saved championships (three slots, each versioned, validated and upgraded, with the save before the latest kept as its backup) and the career
    features.ts       the kill switches of the newest features (`?off=name` or `?safe` in the address) (pure)
    touch.ts          playing by touch: where the buttons and the steering bar go on a screen of a given size, which control a finger is on, how far a thumb has turned the wheels (at each of five levels of sensitivity), the fingers on the screen, and when a screen is played by touch (pure, tested)
    analytics.ts      counting the visits, and the races and championships played, with GoatCounter, by one image asked for from the game's own code, on the counted hosts only (pure, tested)
    pwa.ts            the game as an app: asking for the service worker (or taking it away), and the INSTALL APP button's bookkeeping, with everything the browser does handed in (pure, tested)
    build.ts          the commit the running page was built from, for the title screen
    audio.ts          Web Audio mixer: engines, effects, music, spatial sound
    engineSound.ts    engine loops and the gearbox model
    musicData.ts      the songs, written as data
    musicPlayer.ts    the synthesizer that plays them
    customSong.ts     the player's own menu song (IndexedDB)
    governor.ts       lowers the render resolution when the machine cannot keep up
    math.ts, rng.ts   helpers and the seeded random generator
  game/
    data.ts           cars, weapons, upgrades, special equipment, themes, prizes, difficulty (tune the game here)
    trackgen.ts       procedural track generator and validation
    track.ts          track model: nearest-point queries, surfaces, start grid
    car.ts            car stats and arcade physics (slip-angle tire model, all-terrain tires and wheels, nitro, the turbo jump's flight, the shield's clock)
    physics.ts        capsule car-vs-car and car-vs-wall collisions
    weapons.ts        guns, lasers, flames, missiles, bombs, oil, plasma, mines, the magnetic shield, explosions, damage
    ai.ts             computer driver (racing line, braking planner, avoidance, weapons, catch-up, and the use of nitro, the shield and the turbo jump)
    planning.ts       corner speed limits for the braking planner and the driving aid
    tuning.ts         handling constants
    race.ts           race simulation: countdown, laps, pickups and mystery crates, boost strips, ramps and patches of mud and ice, wrecks (that come back, or stay out), humans, nitro, turbo jumps, results, practice sessions
    championship.ts   season state, players and opponents, results and standings (re-exports the shop)
    shop.ts           the garage: prices and rules for upgrades, weapons, wheels, nitro, turbo jumps and the dealership's car swap, used by the players and by the rivals
    rivals.ts         the computer drivers' garages: wish lists, earnings replayed from the season's record, what they mount
    modes.ts          single race and practice: the options, the rules (laps, scenery, number of cars) and the throwaway championship behind them; the death race
    trackCode.ts      the code of a track (seed, scenery and width of the road) and reading one back (pure)
    pads.ts           boost strips, ramps and patches of mud and ice: where they go on the straights of a track, when a car sets a pad off and when it is on a patch (pure)
    guide.ts          the track guide: the name and the words for everything on a track, with the numbers read from the game's constants (pure)
    career.ts         the career of player 1: the counters, what a race adds to them, the trophies, and how stored numbers are cleaned (pure)
    cheats.ts         secret driver names (unlimited money, maxed car)
  render/
    raceView.ts       one camera and HUD per human, sound mixing, drawing the world
    layout.ts         where the split-screen views go on the window (pure geometry)
    trackView.ts      draws the track and its scenery; keeps the minimap outline as a picture
    trackGeometry.ts  which stretches of the track reach a tile, with the points thinned out (pure geometry)
    tileCache.ts      the cached track tiles (texture atlases), built a few at a time; tyre marks are printed into them
    skidMarks.ts      tyre marks as trails per wheel, and how they are painted into the ground
    hud.ts            position, lap, speed, armor, nitro and turbo jump gauges, weapons (the shield's countdown), minimap, standings, power-up badges
    hudLayer.ts       a view's HUD kept as a picture and repainted a few times a second, taking turns with the other views
    touchHud.ts       the touch controls drawn over the HUD every frame: the steering bar with its knob, the buttons with their ammunition and reloads, the hints of the first seconds
    effects.ts        particles: smoke, fire, sparks, debris, weather, a trail of nitro sparks, take-off and landing dust; collects the tyre marks
    nightLayer.ts     night mode: the dark laid over the world, with the headlights, street lamps and glows cut out of it
    sprites.ts        the saloon-shaped cars, weapons, icons and scenery, drawn in code; where each car's outline and wheels are set; the pictures of wheels (plain and special) and shadows
    carMounts.ts      the weapons mounted on a car, painted once per look and blitted
    shieldBubble.ts   the bubble of a magnetic shield, painted once per size of car
    nitroFlame.ts     the flame of a burning nitro canister, painted once
    padArt.ts         boost strips (chevrons that run), ramps, mud and ice painted on the road
    roadArt.ts        the crates (the mystery crate too), the tire power-up, mines, bombs and oil as they are painted on the road (used by the race and by the guide)
    guideArt.ts       the little pictures of the track guide
    carPaint.ts       the cars with a shape of their own: wedge, GT, open-wheeler, hot rod, pickup and bubble
    carArt.ts         drawing helpers shared by the car painters (rounded polygons, mirrored shapes, the number disc)
    color.ts          shade and rgba colour helpers
    preview.ts        track thumbnails for the garage
  ui/
    app.ts            the App: frame loop, screens, input, garage chain, race, season, single race and practice flow
    title.ts          title screen and the help overlay
    settings.ts       the SETTINGS overlay: sound, music, driving aids, track width, night mode, touch controls and their sensitivity, menu song, way to the controls
    setup.ts          new game: mode, players, cars, colours, names and the options of each mode (the number of cars of a single race, the death race, the width of the roads, a button to the controls)
    garage.ts         the garage of one player (the loadout screen in practice), with a button to the controls
    results.ts        race results, single-race results and the end-of-season screen
    slots.ts          SAVED SEASONS: the save slots, to play or delete one
    career.ts         CAREER: the statistics and the trophies
    pause.ts          pause menu (with FULLSCREEN for a game played by touch)
    fullscreen.ts     taking the whole screen, and turning it on its side where the browser allows it, without ever throwing
    steeringRow.ts    the SENSITIVITY row of SETTINGS and of the pause menu: a level from 1 to 5, a tap goes round, the arrows stop at the ends
    guide.ts          ON THE TRACK, the screen of the track guide: opens from HOW TO PLAY and from the pause menu
    controls.ts       key and pad settings, an overlay opened from the settings, the pause menu, the garage and the setup
    credits.ts        the credits roll, and its BACK and SOURCE CODE buttons (the address of the repository, `SOURCE_URL`, is there)
    creditsRoll.ts    how the roll moves: where it starts, its speed, wrapping, moving it by hand (pure, tested)
    menu.ts, selector.ts, dom.ts   keyboard menu, value selector, tiny DOM helper
  dev/gallery.ts      the track gallery page
pwa/                  the installable app, written into the build: manifest.ts (name, icons, how it opens), worker.ts (the service worker, as text, with the list and hash helpers), plugin.ts (the build step that writes sw.js and manifest.webmanifest), icon.svg (the icon, drawn once)
public/icons/         the icons of the app (pictures of pwa/icon.svg), copied into the build as they are
tests/                vitest suites (see below)
```

### Tests

The simulation has no DOM dependencies, so full 15-car races run headless. `npm test` covers:

| Suite | What it checks |
| --- | --- |
| `trackgen`, `physics`, `weapons` | Valid tracks (on wider roads too: no oval to fall back on, corners and gaps that fit the road, and the usual road exactly as the generator made it before the option, so that old track codes keep their tracks), collisions, every weapon (the flamethrower, oil slick and plasma cannon included), what the drop key fires (mines, bombs, oil), bounties and respawns, and the magnetic shield (how long it lasts, that it stops every weapon and bounces bullets but not bumps, that pressing it twice wastes nothing) |
| `race` | Complete races, determinism, laps, the start lights, races with several humans (4 people, ending when every human has finished) |
| `championship`, `season`, `cheats` | The economy, mounting weapons (the drop key and the shield included), the special equipment (wheels, nitro, turbo jumps and the canisters and charges that carry over), the dealership (the fee, everything fitted going across to the new car, the car that races being the one bought), saving and loading, upgrading old saves (also those from before the newest weapons, before the drop key could carry bombs and oil, before the wheels and nitro, before the turbo jump, and before the rivals had wallets), whole short seasons (one and three people), the cheat names |
| `hardcore` | Hardcore damage: a season that is hardcore only when asked (and says nothing of it in a save otherwise), the car starting a race with the condition the last one left it (and every other kind of race with a new car), the armor kept from race to race but never below the floor, a wrecked car counting as put back, nothing kept when the season is not hardcore or the option is switched off, a real race carrying its damage into the next, the damage counted up to the flag and not after it, repairs by quarters with the price of the hit points (dearer with more armor, refused without the money, never beyond as new), the dealership giving a new car, and the save keeping the option and refusing a condition that is not a share |
| `modes` | Single races (cash, laps, scenery, the secret names, the number of cars: from two to the whole grid, people first, a grid place for each, the same computer drivers in a smaller field, how the number follows the number of players, the same seed bringing the same track back, the width of road a track code asks for), death races (nothing but people, over when the last player is home), practice (the field, never ending, endless ammunition, nitro and jumps, computer cars that only shoot back when asked, swapping weapons) and who gets the plasma cannon |
| `trackcode`, `setupmemory`, `haptics` | Track codes (round trip, the digit of a wider road with every older code still meaning the usual road, any way of typing one, refusing what is not one), the remembered setup (only choices still on offer, no secret names, old settings getting the new rumble option and the usual road width, a width that is not one turning into the usual) and pad rumble (which pad, never more than one effect at a time, no pad or a failing pad changing nothing) |
| `wrecks` | Wrecks that stay out: a wreck that is never put back, the order of the results (finished, racing, out with the last one out first), the last car standing winning at once, duels, a person who is out, who is still left, a car that has crossed the line never going out, and a whole race of computer drivers past the wrecks they leave |
| `handling`, `steering` | A keyboard-like bot (`tests/helpers/bot.ts`) laps every car, and a clumsy one leaves a wider road less than a narrow one; how far a tap or a hold turns the car. The constants live in `src/game/tuning.ts` |
| `cars` | The 12 models: no car beats another at everything, the stat bars agree with the numbers, and every car paints inside its sprite (checked with a fake canvas, since there is no DOM) |
| `powerup` | The all-terrain tires: no slowdown, the 12 seconds, pickup, respawn, wrecks and the computer drivers; the special wheels that do the same for good |
| `nitro` | How hard and how long a canister pushes, one canister per press, the limit of ten, braking, wrecks, a person's autopilot never using it, and what is left after a race |
| `jump` | The turbo jump: the launch, one jump per press, flying over cars, mines and the barrier (and meeting the barrier again), the lap count across the line, wrecks, practice and what is left after a race |
| `pads` | Boost strips and ramps: where they go (on straights, away from the start and from each other, a ramp only where the jump comes down on straight road, the same for the same seed), when one is set off (driving along it, fast enough; not backing over it, crawling, in the air, spinning, wrecked or done), a boost that costs no canister and makes the car quicker, a ramp that costs no jump and sends the car off along the road however it came, and races of computer drivers that come down on the road from every ramp |
| `hazards` | Mud and ice: where the patches go (one or two on the straights, on one half of the road with straight road after them, away from the start, the pads and each other, ice mostly on arctic tracks, the same for the same seed), mud that slows and loosens a car exactly as rough ground does and that tires, the tire power-up and the wheels cancel, ice that cuts grip for everybody (it keeps a slide going, hardly lets the car turn, lengthens the braking), a car put on a patch while it is on it and told once, a car in the air or wrecked on none, a patch that is not a pad that goes off, no patch in a race that does not ask for any, in practice or behind the menus, and a race of computer drivers with every option on that ends with the field intact |
| `mystery` | Mystery crates: where they go (two to four on a track, on the road, off the other pickups and the pads, the others unmoved), one prize at a time and used on the spot (a shield of the usual length, a free turbo, armor never beyond a full bar, full magazines, cash), what a car carries from race to race untouched, a longer shield or turbo never cut short, the weights showing in a great many draws, no crate opened by a car in the air or wrecked, and the crate back after twenty seconds |
| `career` | The career of player 1: what a race adds (a win in a full field with everything that went with it, a podium only in a field of four or more and only when placed, no win for a car that did not finish, a clean win only without a wreck, the last car standing, a championship only when won and a hardcore one only when played so, nothing from a number that is not one, the cap), a trophy earned in the race that does the deed, once, and several at once, a career read from disk made safe (junk is an empty career, numbers whole and capped, only known trophies kept), and what a race tells it (boost strips, ramps and mystery crates taken, wrecks counted up to the flag and not after it) |
| `slots` | The save slots: the first is the save the game always had (its key and backup unchanged, and a season saved before the slots is in it), a season each that one never touches, a backup each, one slot emptied at a time with its own backup, a slot that is not one being the first, nothing thrown when the browser will not store, and the career kept under a key of its own that no save or deletion touches (damaged or missing is an empty career) |
| `night` | Night mode: the lights of a race (a headlight and a glow for every car in view and nothing where there is none, a longer reach for the people and with speed, none for a wreck, which burns orange instead, pickups lit while they are there, mines (blinking red once armed), bombs, shots and explosions lit, every light on the screen where the thing is in the world whatever the camera, the scale and the shake, never more than the limit with the cars kept), the street lamps (all round the track, one side and then the other, outside the road, the same every time), the painting (the picture of the light at a fraction of the view, the cuts, the dark put over the view once, the canvas left as it was found, no coloured glows when frames are late, a limit for wide views, no new picture for views that differ by a pixel), the bright particles, the setting (off to begin with, kept, safe against anything that is not a yes or a no) and the kill switch |
| `analytics` | The visit counter: the address of the one image that reports a visit (the counter of the site, the path, the title, the referrer without its query or fragment, the size of the screen, a new address every time, the folder and its index file as one page, nothing in it for what is empty and nothing a title can turn into another parameter), no visit counted without a site code or with a code that could not be one, on a host that is not meant (a fork, a copy, localhost, a file), with the switch off or for a browser that a program drives, the page of the browser (its path without the switches of the address, its referrer, a program told from a person, nothing sent from a host that is not counted), the wait for a page in a tab in the background (reported once, when it is shown), and the events of play (a name and a title for each of the five, nothing else in the address, counted every time through the no-session flag, and made in the cases a visit is, from the page of the browser too), and what the start and the end of a race report (not a restart, not practice, the championship only with the last race of a season) |
| `guide` | The track guide: an entry for every kind of pickup and pad and for what the cars leave behind, every name used once, the numbers in the texts being the game's own (seconds, amounts, the cars that cope with rough ground), and the painters of the crates, mines, bombs, oil, pads and patches drawing something and leaving the canvas as they found it (checked with a fake canvas), and the guide leaving out what a switched-off feature takes off the road |
| `rivals` | The computer drivers' garages: nothing special in the first race, nitro then jumps and the shield as the season goes on, never spending more than they earn, richer where they finish better, only their own results counting, what they did not burn being kept, old saves, the same garage every time, practice targets without special equipment |
| `rivalai` | What the rivals do with it in a race: nitro on long open stretches and never near a corner, the field not coming to grief, no use by a person's autopilot or in practice, jumps that land on the road and hop a car in the way, a shield that goes up when a missile comes |
| `keymap`, `input`, `gamepad` | The binding rules (swaps across players, upgrades of old key lists: one player, or four players without nitro or without the turbo jump), the key listener, pad mapping, dead zones, key repeat and assignment |
| `features`, `savebackup` | The kill switches (nothing asked means everything on, `?off=` names, `?safe` turns every one off) and the save backup (the save before the latest kept, a damaged save giving way to it, a deleted save staying deleted, a good backup never pushed out by a damaged save, storage that fails never throwing) |
| `layout`, `tilecache` | The split-screen geometry, the shared tile cache and how it spreads the building of tiles over frames, and stamping over the tiles that exist |
| `trackgeometry` | The track painted tile by tile: every stretch is painted by some tile, the thinned points stay on the track, the dashes line up between tiles |
| `skidmarks`, `hudlayer`, `hud`, `carsprites` | Tyre trails (they join up from one print to the next), the HUD picture (when it is repainted, that views take turns), the position panel (it counts the cars on the grid) and the nitro and turbo jump gauges (checked with a fake canvas), and the car pictures (the weapon mounts stay on their sprite, the wheels and shadow have room, steering is shown in a few steps) |
| `credits` | The credits roll: it starts with the logo in view, keeps moving, starts over after the last line, and cannot be moved out of sight by hand |
| `pwa` | The installable app: the manifest (what a browser asks for before it offers an app, icons that are real files, the colour of the page, no link to it in the page itself), what the build writes (the list of files, a name for the build that follows the game and not the order of the files, the worker's values and that it parses, the plugin), the **worker itself, run against a made-up network, made-up caches and made-up events** (the page, the file it names and the manifest kept together in a cache named after the build; nothing kept, and the worker in charge left in charge, when a file cannot be had or the page does not name the files of the build; the caches of other builds deleted and other sites' never touched; the page from the network, asked afresh, when there is one, and from what was kept when there is none, when the server is down, or after four seconds, a 404 passed on, a redirect left to the browser, no timer left running; other files from the cache of this build only; a POST, the visit counter and a browser quirk left alone; and the worker that takes the app away), the INSTALL APP button's bookkeeping (an offer kept for the button and used once, installed, an iPhone or iPad, an app already, switched off), starting the app (the manifest linked at once, the worker asked for after the load for the folder of the game whichever page of it, only this game's worker and caches removed, nothing on the dev server or in a file or in a browser with no workers, never throwing) and the kill switch |
| `touch` | Playing by touch: the controls kept on the screen, never one on another (the strip included), each big enough for a thumb, with room for the speedometer, under the position panel and short of the minimap, whatever the screen from a small phone upright to a tablet and with or without the nitro, the jump, the practice button and the results button; which control a finger is on (the buttons first, the strip by feel, nothing on the road); how far a thumb has turned the wheels (nothing in the middle, all the way at the ends of the strip at every level, the same each way, five levels each gentler than the one above at every place of the thumb, the quickest exactly as the bar first was, the middle one a bit gentler than that where a thumb mostly is and the first about half as much, and the steps of a tap and of the arrows); the fingers (a button held as long as a finger is on it, several at once, one steering finger, a thumb rolling from one button to the next, a tap that fires once, everything let go when the controls go); the zoom of a short screen; when a screen is played by touch (never with the kill switch, always with `?touch`, otherwise as the setting says); and the settings (touch controls auto to begin with, the steering level the middle one, each kept and safe against anything else) and the kill switch |
| `engine`, `music`, `customsong`, `governor` | Synthesised audio, the songs' patterns and keys, the own-song checks, the resolution fallback |

### Performance

The aim is 60 fps on large and high-DPI windows, split screen for four included. Press **F** in the game (or add `?fps` to the address) for a frame-rate readout. If a machine still cannot keep up, the render resolution is lowered automatically (never below 60% of native).

The game's own JavaScript is cheap (about 2 ms a frame). What costs time is the canvas work the browser does afterwards in its graphics process, which no timer in the page can see, and it grows with the number of drawing calls and the complexity of the shapes stroked, not with how much of the screen changes. So the rules are: paint what does not change once, and blit it; keep what changes slowly as a picture and repaint it now and then; never stroke a long path every frame.

| What | How it is kept cheap |
| --- | --- |
| The track and the ground | Painted into cached tiles of a texture atlas (`src/render/tileCache.ts`) and drawn as image blits. A tile paints only the stretches of track that reach it, with the points thinned (`trackGeometry.ts`), not the whole circuit. Tiles are built about one a frame, and fewer when frames are already late, because the graphics card needs several milliseconds for each of them and none of that shows in a timer |
| Tyre marks | They never change once made, so they are printed into the tiles that exist (`TileCache.stamp`) every 50 ms instead of being stroked again on every frame. They stay while their tile is cached |
| The minimap | The outline of the track is a picture (`TrackView.minimapArt`) made once per size |
| The HUD in a split screen | A picture per view repainted about 20 times a second, the views taking turns (`hudLayer.ts`) |
| The cars | The body, the wheels (nine steering positions, plain and special), the shadow and the weapon mounts are pictures made when the race is created (`prepareCarSprites`) or the first time a look is needed, so a car costs a few blits instead of about sixty drawing calls |
| The shield and the nitro flame | The bubble of a magnetic shield (`shieldBubble.ts`) and the flame of a burning canister (`nitroFlame.ts`) are each one picture painted once and blitted. The first version of the flame was a stream of particles that cost over a hundred drawing calls a frame while it burned; as a picture it costs about fifteen (a few sparks are all that is left of the stream) |
| Night mode | The dark is a picture of the light made at 0.4 of the size of the view (light is soft, so nothing shows), with the lights cut out of it by blitting two small moulds (a disc and a headlight), and the coloured glows are added up in a second picture of the same small size and blended over the view once: painting each big glow at full size cost six times as much and, on a slow machine, made a four-way split screen unplayable. Frames that run late leave the coloured glows out for a while. The pictures are only ever made bigger, so the cells of a split screen, which can differ by a pixel, never make a new one every frame. Measured on a fast machine: +0.35 ms a frame for one player and +1.5 ms for four, and a race that is not at night does none of it |

To look for the next hitch, run a race in Chrome with DevTools open: in the Performance panel the frames that miss 16.7 ms show their time in the GPU track (the browser's graphics process) rather than in your scripts. Counting the canvas calls per frame (wrap the methods of `CanvasRenderingContext2D.prototype`) points to what issues them, and stubbing one part at a time while watching the CPU time of the graphics process tells what it costs. Measured at 1920 x 1080 on a laptop with Intel integrated graphics, a solo race and the combat practice stay at 60 fps with under 1% of the frames late, and four players on one screen at about 60 fps. A graphics chip that is hot or busy with other programs can run at half that speed (there the same solo race ran at 54 fps, against 28 to 38 fps before these changes); the resolution fallback then lowers the picture size.

In a split screen all views share the same tiles, so adding players costs mostly cars and effects, not track painting. With three or four players the cache gets a third texture atlas and each view loads fewer tiles around it.

### Audio

Everything you hear is synthesised with the Web Audio API; there are no audio files. Engines (`src/core/engineSound.ts`) are looping buffers of exhaust pulses and body resonances rendered once per car, cross-faded and pitched while driving. Songs (`src/core/musicData.ts`) are chord progressions and 16-step patterns that compile into per-step events, and `src/core/musicPlayer.ts` plays them with a drum kit, bass, pads, guitars, plucked arpeggios and a lead through a shared reverb, delay and sidechain-style ducking. Add or change a song in `musicData.ts`; the tests check that every pattern is the right length and every melody stays in key.

### Tuning

- Car handling: `src/game/tuning.ts` (grip, speed, steering ramp and turn limits, walls, driving aid), plus the models in `src/game/data.ts` and the constants at the top of `src/game/car.ts`.
- A new car: add its id and numbers to `CAR_MODELS` and `CAR_MODEL_ORDER` in `src/game/data.ts`, an engine to `ENGINE_PROFILES`, and its outline, wheels and (for a shape that is not a saloon) painter to `LOOKS` in `src/render/sprites.ts` and `src/render/carPaint.ts`. `tests/cars.test.ts` tells you if the new car is better than another at everything, or draws off its sprite.
- Weapons: prices, ammunition, damage and reload time in `WEAPONS` in `src/game/data.ts`; bolt speeds, reach, fuses and the oil slick's size and life at the top of `src/game/weapons.ts`. How reluctantly the computer fires a plasma cannon is `PLASMA_RESTRAINT` in `src/game/ai.ts`; which rivals buy one, and from which race, is `PLASMA_SHARE` and `PLASMA_FIRST_ROUND` in `src/game/rivals.ts`.
- Single race and practice: the choices on the setup screen (`LAP_CHOICES`, `BUDGET_CHOICES`, `TARGET_CHOICES`, `WRECK_RULES`), the fewest cars of a race (`MIN_CARS`, and `clampCars`, `stepCars` and `carsAfterPlayersChange` for how the number of cars follows the players) and the strength of the computer drivers are in `src/game/modes.ts`; how fast the practice targets drive is `PRACTICE_PACE` in `src/game/race.ts`, and so are `WRECK_TIME` (how long a wreck stays down before it respawns) and `FINISH_GRACE` (how long the others get once every person has finished or is out).
- All-terrain tires: `ALL_TERRAIN_TIME` in `src/game/data.ts` (how long they last), `TIRES_RESPAWN` in `src/game/race.ts` (how long before the tire comes back) and the `kinds` list in `Race.makePickups` (how often it appears).
- Hardcore damage: what a hit point costs to put back is `REPAIR_PRICE_PER_HP`, the share of the armor each repair puts back is `REPAIR_STEP`, and the least armor the mechanics leave a car with is `MIN_CONDITION`, all in `src/game/data.ts`. The share a wrecked car is put back on the road with is `RESPAWN_CONDITION` in `src/game/race.ts`.
- Special equipment: the prices of the wheels, of a canister and of a jump, how many canisters and jumps fit, and how hard, how fast and how long nitro pushes are `WHEELS_PRICE`, `NITRO_PRICE`, `JUMP_PRICE`, `MAX_NITRO`, `MAX_JUMPS`, `NITRO_TIME`, `NITRO_ACCEL`, `NITRO_SPEED` and `NITRO_FADE` in `src/game/data.ts`. The dealership's fee for a change of car is `CAR_SWAP_PRICE` there (a price for each model, or a trade-in, would be a change to `carOffer` in `src/game/shop.ts`). How long a jump lasts and how it takes off are `JUMP_TIME`, `JUMP_BOOST` and `JUMP_MIN_SPEED` there; how far beyond the barrier a car may come down before it is put back on the road is `FAR_LANDING` in `src/game/race.ts`; how high the car looks in the air is `JUMP_LIFT` and `JUMP_GROW` in `src/render/raceView.ts`. The shield's time, price and charges are `SHIELD_TIME` and its entry in `WEAPONS` (`shield`); how far its bubble reaches beyond the car is `SHIELD_REACH`.
- Boost strips and ramps: how long a strip pushes is `BOOST_TIME`, the slowest speed that sets a pad off is `MIN_PAD_SPEED` and the pause before the same car can set one off again is `PAD_COOLDOWN`, all in `src/game/pads.ts`; so are how many of each a track gets (`MAX_BOOSTS`, `MAX_RAMPS`), how much straight road they need (`MIN_RUN`, `RAMP_RUNWAY`) and how far apart they are (`SPACING`). A race made without them (`pads: false` in the options of `createRace`) is as it was before. How they look is `src/render/padArt.ts`.
- Mystery crates and patches: what a crate holds (the weights `MYSTERY_PRIZES`, the turbo `MYSTERY_TURBO_TIME`, the armor `MYSTERY_REPAIR_SHARE`, the cash `MYSTERY_CASH`, the wait `MYSTERY_RESPAWN`) is in `src/game/race.ts`; how much grip ice leaves is `ICE_GRIP` in `src/game/data.ts` (mud has no number of its own: it works as rough ground does, so each theme's `offroadGrip` and `offroadDrag` and the car's tires set it); how many patches a track gets (`MAX_PATCHES`), how much road they need before and after them (`PATCH_LEAD`, `PATCH_RUNWAY`) and the gap to the pads (`PATCH_GAP`) are in `src/game/pads.ts`. A race made without them (what `createRace` does unless asked) is as it was before. The guide's texts read these numbers too.
- Career and slots: what each trophy asks for is the `TROPHIES` table in `src/game/career.ts` (a deed from the `TALLY` and how many times), with `PODIUM_CARS` (the smallest field with a podium) and `COUNT_CAP`; how many seasons can be kept is `SLOT_COUNT` in `src/core/storage.ts`. Both switch off in the address (`?off=career`, `?off=slots`) and neither changes a race or the format of a save.
- Night mode: how dark it is where no light reaches is `NIGHT_DARKNESS` in `src/render/nightLayer.ts`, with how far apart the street lamps stand (`LAMP_SPACING`), how many lights a view can hold (`MAX_LIGHTS`) and the size of the picture of the light as a share of the view (`LIGHT_SCALE`). How far a headlight reaches and how big each glow is are in `NightLayer.collect`. It changes nothing but the picture, and `?off=night` takes it out.
- Touch controls: the size of the buttons (`unit`, a share of the short side of the screen between 50 and 78 pixels), where they go and how big the HUD is on a phone (`touchLayout` and `touchHudScale`), how close the camera comes on a short screen (`touchZoom`, at most 1.4) and how far a thumb must go along the bar for full lock and how gently its middle is read, at each of the five levels of sensitivity (`STEER_FEEL`, and `DEFAULT_STEER_LEVEL` for the one it starts at) are all in `src/core/touch.ts` (what the bar gives is bent once more by `TUNING.steerExpo` in `src/game/tuning.ts`, and its ramps are `steerRise`, `steerReturn` and `steerReverse` there); how the buttons look is `src/render/touchHud.ts`. Whether the car accelerates by itself is the `accelerating` rule of `TouchInput` and the `up` line of `App.feedKeys`. `?off=touch` takes it all out.
- The installable app: how it opens (the name, the colours, `display` and `orientation`) is `manifest()` in `pwa/manifest.ts` (`orientation: 'landscape'` opens it on its side, as the FULLSCREEN button does; `'any'` leaves that to the phone), how long the page may take before the copy on the device is used is `PATIENCE` in the worker (`pwa/worker.ts`, four seconds), and the way out for everybody is `PWA_MODE` in `vite.config.ts`. `?off=pwa` takes it out of a visit.
- The track guide: its texts (`src/game/guide.ts`) read their numbers from the constants above (the respawn times, `CASH_CRATES`, `AMMO_CRATE_SHARE` and `REPAIR_CRATE_SHARE` in `src/game/race.ts`, the fuses and lifetimes at the top of `src/game/weapons.ts`), so tuning them needs no edit there; a new kind of pickup or pad does not compile until the guide has an entry for it. The pictures are `src/render/guideArt.ts`, which reuses the painters of the race (`roadArt.ts`, `padArt.ts`).
- The rivals' wallets: how much of its winnings a rival gets to spend and what it starts with are `aiBudget` and `aiStart` in `DIFFICULTIES` (`src/game/data.ts`). What each style of rival wants, in what order and from which race (`WISHES`, `nitro()`, `jump()`, `shield()` and `wheels()`), how much of its money may go on nitro and jumps (`CONSUMABLE_SHARE`) and what a race with no record is taken to pay (`TYPICAL_PRIZE`, `TYPICAL_PICKUPS`) are at the top of `src/game/rivals.ts`. How readily they use it (`SPECIALS_START`, `NITRO_LOOK`, the chances and waits in `lightNitro`, `raiseShield` and `leap`) is in `src/game/ai.ts`.
- Engine sounds: `ENGINE_PROFILES` in `src/core/engineSound.ts` (cylinders, revs, gears, lumpiness, resonances, turbo whistle). Music: the songs and `THEME_SONG` in `src/core/musicData.ts`, the instrument voices and mix levels in `src/core/musicPlayer.ts`, the overall music level in `MUSIC_LEVEL` in `src/core/audio.ts`.
- Opponent strength and aggression: `DIFFICULTIES` in `src/game/data.ts`, plus the weights at the top of `src/game/ai.ts`.
- Prize money and points: `PRIZE_BASE` and `POINTS_TABLE` in `src/game/data.ts`.
- Track shapes: `src/game/trackgen.ts` (`TRACK_SCALE`, width, minimum corner radius and clearance constants at the top). How much wider WIDE and EXTRA WIDE are is `TRACK_WIDTHS` in `src/game/data.ts`: the generator asks for gentler corners (`minFilletRadius`) and a longer exempt stretch for the check on the gaps (`exclude` in `buildTrack`) as the road gets wider, and it takes more attempts to find a circuit the wider it is (about 1 on average on a WIDE road, about 4 on an EXTRA WIDE one, and it falls back to a plain oval, as for any road, when none is found); `Track.clearance` (where the scenery may go) looks 512 units around a point, which is enough for roads up to about twice the usual width.
- Default keys: `DEFAULT_BINDINGS` in `src/core/keymap.ts`. Pad layout: `src/core/gamepad.ts`.
- Players: `MAX_PLAYERS` and `FIELD_SIZE` in `src/game/data.ts`.

### Troubleshooting

- **No sound at first.** Browsers keep a page silent until it has been clicked or a key pressed (a pad button counts only in some browsers). Press any key.
- **The game stutters.** Close other heavy tabs, make sure the browser uses hardware acceleration, and press **F** to see the frame rate. With four players on a very large window the resolution fallback lowers the picture quality to keep the speed up.
- **A key does nothing with several people on one keyboard.** The keyboard cannot report that many keys at once. Give the players game pads, or choose other keys in **CONTROLS** (in **SETTINGS**).
- **A pad is not found.** Press a button on it while the page is open. Only pads with the standard layout are used.
- **The game looks old, or the app seems stuck.** The app asks the network first, so it only plays an old copy when there is no connection (or the server does not answer). Open the game once with `?off=pwa` in the address: it removes this game's worker and cache from that browser. Clearing the site's data does the same, and more.
- **There is no INSTALL APP row.** The browser makes no offer when the game is installed already or opened as an app, when the page is not served over https (or from localhost), in a browser that cannot (Firefox on a computer), or with `?off=pwa`. On an iPhone the row is there only to say how to do it by hand (Share, then Add to Home Screen).
- **Start from scratch.** Clear the site's data in the browser (this removes the saved championship, the settings and your own menu song).

### Releases and rolling back

The live game is whatever is on `main`: every push runs the whole test suite first, and only a green run replaces the live site, so a build that fails the tests never goes out. The title screen shows the **build** (the first seven characters of the commit) that the page was made from, so you can tell one deploy from the next.

**Known-good points.** A release that was deployed and checked is marked with an annotated tag named `stable-...` (`git tag -n1 -l "stable-*"`; the newest is the one to go back to). Each big feature goes into `main` as one merge commit (`git merge --no-ff`), so it can be taken out on its own.

| To... | Do this |
| --- | --- |
| Undo one feature | `git revert -m 1 <merge commit of the feature>` then `git push origin main` |
| Go back to a known-good state | `git revert --no-commit <tag>..HEAD`, then `git commit` and `git push origin main` (the files come out exactly as they were at the tag) |
| Look at an old version without touching `main` | `git switch --detach <tag>`, then `npm ci` and `npm run dev` |

Reverting adds new commits instead of rewriting history, so it is safe to do on `main`, and the Pages workflow publishes the result the same way as any push.

**The releases of the latest features**, oldest first. Every one was deployed and checked on the live site before it was tagged. `git tag -n1 -l "stable-*"` always shows the up-to-date list.

| Tag | What it holds | Its merge commit | Switched off with | To take it out |
| --- | --- | --- | --- | --- |
| `stable-2026-12-01` | the game before the batch: boost strips and ramps, the dealership, the ON THE TRACK guide | (the point before) | | `git revert --no-commit stable-2026-12-01..HEAD` |
| `stable-safety-net` | the kill switches, the save backup, the build stamp, this guide | `39ad384` | | (keep it: it is what makes the rest safe) |
| `stable-hardcore-damage` | the optional hardcore damage | `6780249` | `?off=hardcore` | `git revert -m 1 6780249` |
| `stable-crates-hazards` | mystery crates, mud and ice | `230f59c` | `?off=mystery`, `?off=hazards` | `git revert -m 1 230f59c` |
| `stable-slots-career` | the three save slots, the career and the trophies | `136d6af` | `?off=slots`, `?off=career` | `git revert -m 1 136d6af` |
| `stable-night-mode` | night mode: racing in the dark by headlights and street lamps | `c183e3a` | `?off=night` | `git revert -m 1 c183e3a` |
| `stable-source-link` | the link to the source code in the credits (a SOURCE CODE button beside BACK) | `d38d713` | | `git revert -m 1 d38d713` |
| `stable-visit-counter` | the visit counter (GoatCounter), which counts nothing until a site code is set (see Counting the visits) | `9425f2c` | `?off=analytics` | `git revert -m 1 9425f2c` |
| `stable-play-events` | races and championships counted as events by the same counter (see Races and championships) | `ee58038` | `?off=analytics` | `git revert -m 1 ee58038` |
| `stable-counter-live` | the counter switched on: the live game reports to the GoatCounter site `pietrorosa77` | `47d1c89` | `?off=analytics` | `git revert -m 1 47d1c89` |
| `stable-phone-support` | playing on a phone: the buttons on the screen, a HUD and a camera for a small screen, menus for a phone on its side and upright, FULLSCREEN in the pause menu (see Playing on a phone) | `27319d8` | `?off=touch` | `git revert -m 1 27319d8` |
| `stable-touch-sensitivity` | a gentler steering bar for phones: TOUCH SENSITIVITY (SETTINGS) and SENSITIVITY (pause menu), five levels with 3 to begin with and 5 the bar as it was; the pause menu packed tighter on the smallest screens | `c9bb94a` | `?off=touch` (all of touch play) | `git revert -m 1 c9bb94a` |
| `stable-track-width` | wider roads: TRACK WIDTH (SETTINGS and the setup of every mode) makes the road WIDE (1.4 times as wide) or EXTRA WIDE (1.8 times), with the width as a digit at the end of the track code; the usual road and every old track code are exactly as they were (see Wider roads) | `23fc3b1` | `?off=width` | `git revert -m 1 23fc3b1` |
| `stable-installable-app` | the game as an installable app: INSTALL APP (SETTINGS) or the browser's own install, full screen with no address bar, starting without a connection; a service worker that asks the network first and keeps one build at a time (see Installing the game as an app) | `341f7d4` | `?off=pwa` (one visit); `PWA_MODE = 'remove'` in `vite.config.ts` (everybody) | `git revert -m 1 341f7d4`, after `PWA_MODE = 'remove'` has cleaned the browsers that have the worker |

None of the features changes a race that does not use it: with its switch off a race is the same, to the last digit, as it was before the batch. None changes the format of a save either, so taking one out never costs anybody a season, and putting it back finds the saved seasons, slots and career where they were.

**Switching a feature off without a new version.** The newest features have kill switches (`src/core/features.ts`). Add `?off=` and the names, with a comma between them, to the address of the game, or `?safe` to turn all of them off; the title screen then says what is off. A feature that is off leaves the game as it was before the feature existed.

| Name | What it switches off |
| --- | --- |
| `hardcore` | the DAMAGE option of a championship (armor that lasts, repairs that cost money) |
| `mystery` | mystery crates on the road |
| `hazards` | mud and ice patches on the road |
| `slots` | the three save slots (the game keeps the one save it always had) |
| `career` | career statistics and trophies |
| `night` | night mode: racing in the dark by headlights and street lamps |
| `touch` | playing by touch: the buttons on the screen, the menus' changes for fingers (no hints for keys, no MULTIPLAYER) and the TOUCH CONTROLS and TOUCH SENSITIVITY settings. The layout of the menus on a small screen is only style, and stays |
| `width` | the TRACK WIDTH option: wider roads (every road is the usual width, the rows are not offered, and a track code made for a wider road brings the usual one) |
| `pwa` | the installable app: the manifest, the INSTALL APP button and the service worker that lets the game start without a connection (the page then asks for no worker, links no manifest, and removes the game's worker and caches that an earlier visit left in that browser) |
| `analytics` | the anonymous counter of visits, races and championships (with it off, nothing of this visit is reported) |

For example `https://pietrorosa77.github.io/turbo-mayhem/?off=hazards` or `...?safe`.

**Your saves.** A championship is saved in two places: the latest save and the one before it (`turbo-mayhem-save` and `turbo-mayhem-save.prev` for the first slot, and the same with `-2` and `-3` for the others). If the latest is ever found damaged, **CONTINUE** uses the one before (a race older) instead of losing the season; a save that was deleted stays deleted. New features only ever add to what is saved (new fields and new keys, never a changed meaning), so an older version of the game still reads a newer save, and going back to a tag does not cost anybody their season (the career and the extra slots are keys an older version never looks at, so they wait for you).

### Counting the visits

The live game counts how many people come, and how many races and championships they play, with [GoatCounter](https://www.goatcounter.com): free for reasonable personal use, open source, and, in its own words, with no cookies and no personal data (on the [consent question](https://www.goatcounter.com/help/gdpr) it says that a notice is *probably* not needed; that is not legal advice). The page asks it for **one small image** when it opens, the way GoatCounter documents its [tracking pixel](https://www.goatcounter.com/help/pixel), so **no code of anybody else runs in the game**, which keeps its saves in your browser. It is all in `src/core/analytics.ts`, with its tests in `tests/analytics.test.ts`.

**What is sent**, in the address of that image: the path of the page (`/turbo-mayhem/`; never the query of the address, which holds switches such as `?night`), its title (`Turbo Mayhem`), the page the visitor came from (without its query and its fragment), the size of the screen, and a random number so that no browser keeps an old answer. Like any web server, GoatCounter also gets the browser's name and the address of the visitor on the network. It never sees who plays, what they pick or how they do: of the game it gets only the five names under *Races and championships* below, one request each time one of them happens, with nothing else attached (no name, no car, no result, no setting, no save).

**Visits and hits.** GoatCounter keeps *visits* apart from *pageviews* ([how](https://www.goatcounter.com/help/sessions)). A **pageview** (a hit) is every time the page loads. A **visit** is the first time somebody loads it: reloading, or coming back within eight hours, is the same visit. It tells one visitor from another without cookies, from the browser and the network address, kept in memory for eight hours and never stored.

**Races and championships.** Besides the visit, the game tells the counter when something is played, as an *event*: a name, and nothing else.

| Event | Sent when |
| --- | --- |
| `championship-started` | a championship is created (NEW CHAMPIONSHIP, or a multiplayer one). CONTINUE is not another championship |
| `championship-finished` | the last race of a season has been run (once: the finale shown again by CONTINUE is not counted) |
| `race-started` | a race begins: a round of a championship, a SINGLE RACE or a DEATH RACE (RACE AGAIN is another one). Not a practice session, and not the pause menu's RESTART, which is the same race again |
| `race-finished` | a race ends and its results are shown (a race that nobody finishes ends by itself after 15 minutes, and counts) |
| `practice-started` | a PRACTICE session begins |

An event is counted **every time** it happens, where a visit counts a person once for a while (the game asks GoatCounter for that with `ns`, its "no session" flag): `race-started` is the number of races, not the number of people who raced. Set `race-started` against `race-finished` to see how many races were left before the end. In the dashboard the events are in the same list as the page, and `is:event` in the filter box shows just them (`is:pageview` just the pages); the big total at the top counts both (see *Reading it*). They are reported in exactly the cases a visit is (see below): nothing without a site code, nothing off the counted hosts, nothing with `?off=analytics` or `?safe`, nothing from a browser that says a program is driving it. The names are in `GAME_EVENTS` in `src/core/analytics.ts`; they are what the dashboard shows, so renaming one splits its numbers in two.

**What is not counted**

- anything, while `COUNTER_CODE` is empty. It is set to the site of the live game (`pietrorosa77`), so **a fork should set a site of its own, or clear it**;
- a page that is not on one of the `COUNTED_HOSTS` (`pietrorosa77.github.io`): a fork, a copy of the game somewhere else, `npm run dev` and a page opened from a file never report to this site;
- a visit with `?off=analytics` (or `?safe`) in the address: the kill switch, and so the way for anybody to opt out (the credits say so, where visits are counted);
- a browser that says a program is driving it (`navigator.webdriver`, which Selenium, Playwright, Puppeteer and the like set); other robots can still be counted when GoatCounter does not recognise them on its side;
- a page that is opened in a tab in the background, until the tab is shown.

**Setting up a counter** (done for the live game, whose site is `pietrorosa77`; a fork does it once for its own)

1. Sign up at https://www.goatcounter.com/signup and choose a site code, for example `turbomayhem`. The dashboard is then at `https://turbomayhem.goatcounter.com`.
2. Put the code in `COUNTER_CODE` in `src/core/analytics.ts` and push to `main`: the Pages workflow runs the tests and the build (which type-checks the code too) and publishes it. Whoever forks the game and wants a counter of their own sets their own code and `COUNTED_HOSTS` (with this game's code left in and their own host added, their visitors would be counted on this game's dashboard).
3. Open the game **in a window with no ad blocker** (see below): the dashboard shows the visit within seconds. Read the visits with the `is:pageview` filter, because the total at the top counts the events too (see *Reading it*). To keep your own visits out of the numbers use `?off=analytics`, or add your address to *Settings, Tracking, Ignore IPs* in the dashboard (see [the options](https://www.goatcounter.com/help/skip-dev); the `#toggle-goatcounter` trick belongs to GoatCounter's script, which the game does not load).

**Reading it.** The dashboard of the live game is at https://pietrorosa77.goatcounter.com (sign in there). It shows the visits and the pageviews by day, where visitors came from, and their countries, browsers, systems and screen sizes, and, in the same list as the page, the events of play (see *Races and championships*). **Mind the total at the top: it counts the events as well** (GoatCounter's own code defines it as the visitors "including events"), so a person who plays a championship adds a good many to it. For the visits alone, type `is:pageview` in the filter box (or tick *Exclude events* on the totals chart); for what was played, type `is:event`. The filter applies to the whole dashboard, and the row of the page itself in the list is always just its visits. **Ad blockers hide visitors:** uBlock Origin, AdGuard, Brave and others block `goatcounter.com` by default (it is on the EasyPrivacy list), and a visitor whose browser refuses the image is not counted at all, nor are the races of that visitor. For an audience of gamers and programmers that can be a large share, so read the numbers as a floor, and try your own visit in a private window with the extensions off.

**Taking it out.** Set `COUNTER_CODE` back to `''` and push, or revert the merge (see the releases above). `?off=analytics` takes it out of a single visit.

## Credits

**Turbo Mayhem** is by **Pietro Rosa**: code, graphics and sound.

With thanks to *Super Cars II*, *Micro Machines* and *All Terrain Racing* for the inspiration.

This is an independent fan project made for fun. Those games belong to their owners and have no connection with this one. The in-game credits roll (title screen, **CREDITS**) lives in `src/ui/credits.ts`, and it links to the source code: https://github.com/pietrorosa77/turbo-mayhem.
