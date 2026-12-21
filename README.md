# Aurora Isles Air Courier

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/uzytry/best-flight-game-20261220-entry/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/uzytry/best-flight-game-20261220-entry/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A complete island flight game that runs offline in a desktop browser from
plain static files — no engine, no assets, no network. You are the dawn
courier pilot of Aurora Isle in the little Kestrel K-2: take off from
runway 36, thread eight glowing courier rings over the west ridge, the
snowy summit, the north lighthouse, the east cliffs and the harbour town,
then land back on the strip before the fuel runs dry. Every pixel — the
heightfield island, sea shallows, pine forest, harbour town, boats, clouds,
runway markings and the aircraft itself — is computed by a small software
3D renderer on a 2D canvas.

![Banked toward the summit ring over the snowy spine of Aurora Isle](screenshots/1-cover.jpg)
![Climbing off runway 36 past the tower and hangars](screenshots/2-runway.jpg)
![Cockpit final approach to runway 36, PAPI lights in view](screenshots/3-cockpit.jpg)
![The harbour gate over the town and bay](screenshots/4-harbour.jpg)

## How to play

Open `game/index.html` through any static server (`node serve.ts`, then
http://localhost:8080) and press **1** for the Island Courier Run or **2**
for Free Flight.

| Control | Action |
| --- | --- |
| Shift / Ctrl | throttle up / down (mouse wheel works too) |
| ↑ / ↓ (W/S) | pitch — pull to climb and rotate at 58 kt |
| ← / → (A/D) | bank — the Kestrel turns with bank, like a real wing |
| Q / E | rudder and nosewheel steering on the roll |
| G / F | landing gear / flaps (flaps lower the stall speed) |
| Space | wheel brakes |
| C | camera: chase → cockpit → far chase |
| Mouse hold + drag | steer like a yoke |
| P / R / M | pause / restart sortie / mute |

## The sortie

- **Take off** from runway 36 — rotate too early and she mushes; the
  climb-out gate waits over the fields.
- **Eight rings** tour the island's landmarks in order. The next ring burns
  amber with a beacon column and chevrons; later rings glow teal. Centre
  hits pay a bonus, and the mission card, guidance arrow and moving map
  always point the way.
- **Fly the aeroplane**: throttle against drag and gravity, a real stall
  with nose-drop and warning horn, banked turns, wind and gusts, fuel that
  burns faster at full power, and a hull that remembers heavy arrivals.
- **Land her home** on runway 36: gear down, on glidepath by the PAPI
  lights, gentle sink for the greaser bonus — or belly-flop, catch a
  wingtip, ditch in the bay and lose the parcels. Score rewards rings,
  centre hits, fuel saved, time under par and landing quality; your best
  sortie is remembered.

## Instruments

A glass-cockpit HUD in every camera: compass ribbon with digital heading,
airspeed and altitude tapes (kt / ft) with stall band, vertical-speed
readout, bank pointer, attitude ball, throttle/fuel/hull/IAS gauges,
gear and flap lamps, mission card with ring pips, score and clock, and a
moving-map inset of the island with the route, runway and your position.
The cockpit camera adds the windshield frame over the Kestrel's nose and
spinning prop.

## Sound

Procedural WebAudio, no files: piston engine that follows throttle and
airspeed, slipstream wind, ring chimes, touchdown thumps, a stall horn and
a landing fanfare. Press M to mute.

## Source layout

- `game/src/world.js` — the island height function, forest, town, harbour,
  lighthouse, boats and clouds (one deterministic seed)
- `game/src/flight.js` — flight model, stall, ground roll, touchdown
  grading, fuel/hull, ring scoring
- `game/src/render3d.js` — painter-sorted polygon renderer: terrain mesh,
  sea, runway markings and lights, rings, the lofted Kestrel
- `game/src/hud.js` — instruments, moving map, briefing and debrief
- `game/src/input.js`, `game/src/audio.js`, `game/src/shots.js`,
  `game/src/config.js`, `game/src/random.js`, `game/src/main.js`

`main.ts` hands the game in: it copies `game/` and `screenshots/` to
`/output` and writes `dossier.json` with the vendored make.fun library.
Screenshot scenes are reproducible at `?shot=cover|runway|cockpit|harbour`.

MIT licensed — see `LICENSE`.
