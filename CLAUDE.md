# CLAUDE.md — Erick Siller · Event Horizon

## Project Overview
A playable portfolio. The visitor pilots a ship around a black hole; every chapter of Erick's
career is a world in orbit. Scan the worlds, dock at the education station, collect skill
fragments, then cross the event horizon for the finale (stats + contact). The CV is also readable
without playing through the HUD panels. Side content: a time trial through 15 gates, a hidden
slingshot course around the singularity, fuel cells that grant boost overdrive, achievements and a
photo mode. Built with Vite + three.js, no framework.

## Stack
- **three.js** `^0.171` — scene, custom shaders, EffectComposer post-processing
- **Vite** `^5.4` — dev server / bundler
- **Node test runner** — behavioural tests for the pure game logic (`npm test`)
- GSAP is still a dependency but no longer imported.

## Commands
```bash
npm run dev      # dev server (Vite picks 5173 or the next free port; opens the browser)
npm run build    # production build → dist/
npm run preview  # serve dist/
npm test         # node --test tests/*.test.js
node scripts/models/build.mjs [name ...]   # rebuild static/models/*.glb.gz (all of them: about a minute)
```

## Architecture
```
sources/
  index.html, style.css          # title screen, HUD, CV panels, dialog, pause, finale, touch UI
  javascript/
    main.js                      # the only module-level side effect: new Experience()
    Experience.js                # composition root / singleton (window.experience in the browser)
    Input.js                     # keyboard + pointer-drag + touch → yaw / pitch / thrust / boost / pulse
    Camera.js                    # title shot behind the parked ship, and lagging chase camera (FOV kick, shake)
    Renderer.js                  # world image → ship image over the lensed world → bloom → cinematic → output
    Render/
      shaders.js, LayerRenderPass.js  # LensShader (gravitational lensing + shadow), CinematicShader, one pass per layer
      FrameRateGuard.js          # pure: says when a slow machine should get a simpler picture
      HullFinish.js              # materials of everything built by people: plates, wear, grime, glowing parts
      spaceEnvironment.js        # what polished surfaces reflect (disk on one side, starlit clouds on the other)
      spherePainter.js           # paints seamless sphere maps on the GPU from a GLSL recipe (worlds, clouds, sky)
    data/profile.js              # ALL content: profile, experience, education, projects, skills, world LAYOUT, OBJECTIVES
    Game/
      physics.js                 # pure helpers: gravity, time dilation, scanner progress, disk heat
      GameState.js               # pure rules: objectives, fragments, clocks, score, persistence (localStorage)
      Boost.js                   # pure boost reserve: drain, release-to-recharge, lock at empty, overdrive
      Race.js                    # pure time-trial rules: countdown, ordered gates, clock, per-course leaderboard
      Range.js                   # pure target-range rules: timer, combo scoring, accuracy, score board
      Cannons.js                 # pure firing cycle: turns, fire rate, and recoil / flash / heat (0..1) per barrel
      Achievements.js            # pure persisted unlockables (12 definitions)
      Scanner.js                 # proximity scan / docking / race-beacon progress (8 s cooldown per target)
      Game.js                    # glue: world + ship + rules + audio + effects; emits UI events
    World/
      World.js                   # assembles everything, spawn/rim points, fragment placement
      BlackHole.js               # accretion disk shader, disk light, gravity + heat queries
      Planets.js                 # career planets: surface, clouds, atmosphere, rings
      PlanetSurface.js           # painted worlds by terrain (ocean, gas, molten, cratered, ice), also used for rocks
      Station.js                 # TEC STATION (education)
      Asteroids.js, boulder.js   # instanced debris belt with analytic collision; the shape of its rocks
      Fragments.js               # instanced skill crystals + hidden ones
      RaceCourse.js              # race beacons (scannables of kind 'race') and gate rings per course
      Beacon.js                  # shared pylon builder for race/range beacons
      Targets.js, Blaster.js     # range targets with hit testing; shots in flight and their impacts
      FuelCells.js               # magnetised boost pickups that respawn after 45 s
      Ship.js                    # quaternion flight model, BoostReserve, Cannons, hull, collisions (0.6 s debris grace), horizon crossing
      ShipModel.js               # everything visible about the ship: model, engine and cannon places, its own sun and lamps
      CannonMount.js             # draws one cannon's shot: recoil, coils, muzzle flash, shock ring, hot barrel
      EnginePlume.js, EngineTrail.js  # exhaust flames; ribbons of light left behind
      models.js                  # loads static/models; `createModel('ship/cannon', finish)` fills in when it arrives
      crystal.js, glow.js        # shared look of crystals (fragments, markers) and of halos and light shafts
      Burst.js                   # `spawn` for sparks, `explode` for things that blow up (flash, shock ring, sparks)
      Starfield.js, Nebula.js (painted sky dome), SpaceDust.js (motes that streak with speed)
    Audio/AudioEngine.js         # ambient track + procedural Web Audio SFX (engine, boost, alarms, pickups)
    UI/
      Intro.js (title), HUD.js (telemetry, race clock, countdown), Radar.js, Panels.js (CV), Dialog.js (log entry),
      RaceResults.js (leaderboard card), Finale.js, PauseMenu.js (courses + achievements), TouchControls.js
static/audio/ambient.mp3
static/models/                   # baked models, written by scripts/models (never edit by hand)
scripts/models/                  # one module per model, plus the shape kit and the shading baker (see below)
tests/                           # behaviour tests: game rules, frame-rate guard, model baker, boulder shape (node --test)
```

## Key Decisions
- **Mouse look and menus.** `UI/MouseLook.js` owns the pointer lock: it captures on launch/restart/
  free flight, on a click on the view, and whenever the last overlay closes; `Game.setOverlay(true)`
  and the finale release it, and every tick enforces "captured only while the ship is flyable". Losing the lock mid-flight (Esc, alt-tab) opens the pause menu, and a trailing Esc
  keydown is ignored for 400 ms so the menu does not close again. `#lock-hint` shows while the ship
  is flyable but the mouse is free. Headless Chromium and embedded browser panes reject
  `requestPointerLock` (WrongDocumentError: the view has no OS focus); verify with headed Chrome via
  playwright-core plus `page.bringToFront()`. Synthetic clicks cannot restore focus after an Esc
  unlock there, native clicks can, so emulate lock state with a `pointerLockElement` getter override
  and `pointerlockchange` events in headless runs.
- **Dialog focus.** Log cards headline what a recruiter scans for: the degree for education, the
  company for jobs, then the role in bright type, then dates (`Dialog.js`, `.log-role`). ABOUT
  opens with `PROFILE.pitch`.
- **Content lives in one place.** Edit `data/profile.js` to update the CV; the panels, scan
  dialogs, fragments and objectives are all generated from it.
- **Two render layers.** Layer 0 = world (gets lensed and can fall into the shadow). Layer 1 =
  ship, plumes, trails, muzzle flashes and sparks. Each layer is drawn into an image of its own, and the
  first thing in the ship's image is a sheet that shows the lensed world (`lensedBackdrop`), so the ship is
  never bent or hidden. A light only reaches the layers it is on: the hemisphere and rim lights are on all
  of them, the disk's point light is on the world layer only, and the ship carries its own sun
  (`ShipModel._createSun`), which casts the only shadows.
- **Smooth edges only where shapes are drawn.** The two layer images are multisampled and nothing after
  them is: smoothing every step took a frame from 8 to 13.5 ms (1600×900, M3 Pro). `PICTURES` in
  `Renderer.js` lists the pictures from best to simplest, and `FrameRateGuard` moves down that list after
  three bad seconds in a row, or back up for good if a simpler picture was no faster (a battery saver,
  for example).
- **Never hide a light.** Showing or hiding one (or its parent) changes how many lights there are, and
  three.js then recompiles every lit shader, which stalls the game. Set its `intensity` to 0 instead.
  `Renderer.warmUp()` draws everything once after the models arrive (`modelsReady`), so nothing else
  compiles or uploads mid-flight.
- **Clamp every `pow()` base in shaders.** Edges are multisampled, and there varyings overshoot their
  range. A negative base gives NaN, which bloom would spread into black blocks (`tameBloom` in
  `Renderer.js` is the safety net, and also stops single blinding pixels from glowing as squares).
- **The shadow is painted in screen space.** No black sphere is rendered; `LensShader` bends the
  frame with the thin-lens equation and paints the shadow + photon ring. `uShadow` is the shadow
  radius in units of screen height.
- **Models are baked offline.** `scripts/models/<name>.mjs` says what a model is made of (shapes from
  `kit.mjs`; the ship's hull comes from CAD as STL files in `scripts/models/ship/`). `shade.mjs` then
  measures with rays how sheltered, worn, seam-like and lamp-lit every spot is, stores that per vertex
  and drops the triangles nobody would miss; `glb.mjs` packs it. Parts are named after their material
  group (`armor`, `metal`, `glow_cyan`…), and `Render/HullFinish.js` gives each group its look, so a new
  model needs no textures. A piece that moves on its own is `piece/group`. Vite and some hosts unpack
  `.gz` themselves, so `models.js` checks the first byte.
- **The ship's design file** is the 3D Builds artifact "Event Horizon ship" (nose along −y, 50 mm per
  game unit). It has no cannons: those are small, solid game props in `scripts/models/cannon.mjs`. To
  change the hull, export one STL per material group, gzip them into `scripts/models/ship/` and rebuild
  `ship`. Engine and cannon places in `ShipModel.js` must match the hull.
- **A shot** starts in `Game/Cannons.js` (whose turn, how fast, and how recoil, flash and heat settle).
  `Ship.fireCannon` applies it, `CannonMount` draws it, and `Blaster` flies the bolt, which leaves the
  muzzle and converges 95 units ahead.
- **Worlds and sky are painted on the GPU at load** (`spherePainter.js`), so they cost no download. A
  world's look is `terrain` + `palette` in `data/profile.js`. Worlds get the same daylight at any
  distance from the disk, and rocks use the same material.
- **Pure game logic.** `Game/physics.js` and `Game/GameState.js` never import three or touch the
  DOM so they run under `node --test`. Keep rules there; keep rendering out of them.
- **Cursor.** `UI/Cursor.js` replaces the native pointer on desktop with a black-hole cursor
  (`#cursor`, `body.mouse`) that is only visible while the mouse is free (title, menus, dialogs)
  and swells over clickable UI. Touch devices skip it.
- **Flight school.** `Game/Tutorial.js` (pure, tested) runs three stars placed in the spawn frame
  by `World/TutorialStars.js`; it auto-starts once per browser (`event-horizon:tutorial-done`),
  can be skipped from its banner, and replays from the pause menu. While it runs, `body.onboarding`
  hides the mission log, radar, nav and next-chapter diamond, the scanner is off, touch buttons
  get coach marks and the desktop banner shows animated keycaps.
- **Spawn** is `LAYOUT.spawn`: empty space on the rim, aimed just above the singularity so the black
  hole sits low in the first frame and the tutorial stars read against dark sky.
- **Orbiters are shared.** `World/Orbiters.js` builds moons, satellites and trophies for both
  `Planets.js` and `Station.js`; `planetVisuals.js` draws the air and the rings around a world.
  Tec Station hosts the master's moon (chapter 6) and the HackMTY trophy (an Easter egg labelled
  "?" until scanned; `scannable.reveal()`).
- **The story is ordered.** Required objectives complete only in `OBJECTIVES` order
  (`GameState.isObjectiveAvailable`); the scanner reports out-of-order chapters as `locked`, the
  HUD says which one comes first, and `World/NextMarker.js` floats a numbered diamond above the
  next chapter. Optional objectives (satellite, races, range, fragments) are always available.
- **Overlays pause the run.** Panels, the log dialog and the pause menu call `game.setOverlay()`;
  the world keeps animating but clocks, input and hazards freeze.
- **`main.js` is the entry.** Never put `new Experience()` back in `Experience.js`: with the
  import cycle (every module imports Experience) Vite's HMR evaluates the module twice.

## Controls
| Key | Action |
|-----|--------|
| W / S | Thrust / brake |
| Mouse | FPS look: the pointer is locked while flying and mouse travel rotates the ship (`mouseLook` in `Input.js`, applied directly in `Ship._fly`). Menus and dialogs release it (`Game.setOverlay` → `UI/MouseLook.js`), closing them recaptures it, clicking the view recaptures it. Toggle and a 0.2–3× sensitivity slider in the pause menu (`event-horizon:mouselook`, `event-horizon:sensitivity`). Falls back to cursor-offset steering (`cursorSteer`) if pointer lock is unavailable |
| A / D (or ← →) | Yaw with keys |
| ↑ / ↓ (or Q / E) | Pitch with keys |
| Shift / Space | Boost. 6 s reserve, recharges only while released, locks at empty until 25% |
| F / left click | Fire the blaster (touch: hold FIRE; a quick tap pulses instead) |
| R | Scanner pulse (lights up nearby fragments) |
| H | Photo mode (hides the HUD) |
| [ / ] | Master volume down / up (also sliders on the title screen, the ♪ button, and the pause menu) |
| Esc / P | Pause menu: restart, flight school, start time trial or target range, abort, reload, sound, achievements · M mute · G fullscreen · Enter launch/continue |
| Touch | Drag left half to steer · THRUST / BOOST / BRAKE hold · PULSE tap · CRUISE toggle |

## Side Content and How to Reach It
- **Time trial**: the amber checkered beacon near ORIGIN (`LAYOUT.race.courses.trial`). Hold
  position next to it to accept; 13 wide gates: one big lap around the outside of the system, then
  a spiral in to a finish near the singularity above the disk. The next gate carries a light beam.
  Results card with a local top-5 leaderboard (`event-horizon:races`); also startable from the
  pause menu. `tests/course.test.js` guards gate spacing and clearance from planets.
- **Slingshot** (hidden): a second beacon at `polar(140°, 96)` on the far side of the singularity.
  Six gates hugging the photon sphere above and below the disk. Own leaderboard.
- **Target range**: the red beacon at `LAYOUT.range.beacon` (also from the pause menu). A 60 s
  session: debris (100), drones (250, two hits) and cores (500) spawn ahead of the ship; a combo
  up to ×4 grows with each kill and fades after 2 s. Rules in `Game/Range.js` (tested), targets
  in `World/Targets.js`, bolts in `World/Blaster.js`. Score board under `event-horizon:range`.
  The blaster works anywhere: belt rocks shatter and come back after 25 s.
- **Fuel cells**: 14 cyan capsules (`LAYOUT.fuelCells`). Contact refills boost and grants 15 s of
  overdrive; they respawn after 45 s.
- **Achievements**: `Game/Achievements.js` (15), listed in the pause menu, toasted on unlock, persisted
  under `event-horizon:achievements`. Triggers live in `Game.js`.
- **Orbiters**: each world can carry `satellites` (kind `satellite` for side projects, `trophy`
  for awards). The Matchpoint satellite orbits Softtek; the HackMTY 2022 trophy orbits ORIGIN and
  links to the Conecta article. Both are optional objectives and add fragment rings.
- **Hidden fragments**: four, positions in `HIDDEN_FRAGMENTS` / `World._hiddenFragments`.
- **Photo mode**: H toggles `body.photo`, which hides the HUD and touch UI.

## Mobile / Touch
- Touch mode is decided by `utils/device.js` (`pointer: coarse` or multi-touch); `?touch=1` / `?touch=0`
  force it for testing on a desktop browser. It adds `body.touch`, which switches the title hints,
  pause hints and the whole HUD layout (`body.touch …` rules in `style.css`, safe-area aware).
- `UI/TouchControls.js`: floating stick on the left 55% of the screen (`#touch-steer`), hold
  buttons THRUST / BOOST / BRAKE, tap PULSE, and a CRUISE toggle (auto-thrust). Thrust resolution
  is the pure `touchThrust()` in `Input.js` (tested).
- The six CV buttons collapse into a `CV ▾` menu on touch; the mission list, clocks and role line
  hide on phones (`max-height: 520px` or `max-width: 600px`); a rotate hint shows in portrait.
- Touch devices get fewer edge samples, smaller painted maps, simpler rocks and no shadows. They start at
  pixel ratio 1.5 like everyone else, and `FrameRateGuard` lowers it if the phone cannot keep up.
- Portrait on a touch device shows `#rotate-overlay` ("turn your phone sideways") via
  `UI/OrientationGuard.js`, which also pauses a running game until the device is rotated;
  "continue in portrait" dismisses it for the session (`sessionStorage`).
- Rotation robustness: the canvas is sized by CSS (`width/height: 100%`) and the renderer only
  sets the drawing buffer (`setSize(w, h, false)`); `Sizes` re-measures after `resize`,
  `orientationchange` and `visualViewport` resize with delays, plus a 500 ms watchdog, so a
  rotated phone never needs a reload. The pause menu still offers `[ RELOAD ]` as a safety net.
- iPhone Safari has no fullscreen API, so the ⛶ button hides itself when unsupported.

## Tuning Knobs
- Flight feel: constants at the top of `World/Ship.js` (speeds, yaw/pitch rates); boost seconds,
  recharge and relock threshold in the `BoostReserve` constructed there.
- Audio levels: `AudioEngine.setFlight` (engine hum sits at ~10% of its original level). User
  volumes (master / music / effects, default master 55%) are pure math in `Audio/mix.js`,
  persisted under `event-horizon:volume`, and rendered by `UI/VolumeControl.js`.
- Gravity: `BlackHole.gravity` (`mu`, `cap`) and `LAYOUT.blackHole.rs`.
- Look: bloom in `Renderer._setupPostProcessing`, disk intensity in `BlackHole._createDisk`,
  photon ring in `Render/shaders.js`, exposure in `Renderer._setup`, materials and glow colours in the
  tables at the top of `Render/HullFinish.js`.
- Cannons: fire rate, recoil, flash and heat in the `Cannons` constructor; bolt speed, length and meeting
  distance at the top of `World/Blaster.js`; flash size and hot-metal colour in `World/CannonMount.js`.
- Title shot: `TITLE` in `Camera.js` (field of view, distance and height behind the ship, aim).
- Model detail: `detail` in each `scripts/models/<name>.mjs` (`tolerance` and `maxEdge` trade triangles
  for file size). The ship is about 65,000 triangles and 600 KB.
- Time dilation: `Game/physics.js` (`DILATION_CAP`).
- World placement: `LAYOUT` in `data/profile.js` (polar coordinates around the singularity).

- Mouse look: `LOOK_SENSITIVITY` 0.0015 rad/px times the player's slider scale, `LOOK_FRAME_CAP` 0.35 rad per frame (`Input.js`).

## Icons
`node scripts/make-icons.mjs` regenerates `static/favicon.svg`, `favicon-32.png`, `favicon.ico` and
`apple-touch-icon.png` from a 16×16 pixel-art grid (black hole + "E S"). Edit the grid or palette in
that script, never the files by hand.

## Deployment
Static hosting. `npm run build` then deploy `dist/`. `og-image.png` is referenced but not yet created.

## Backlog
- [ ] Add `static/og-image.png` for link previews (the icon script's grid could seed it)
- [ ] Ghost replay of the best time-trial lap
- [ ] Mobile: joystick tuning and a landscape prompt
- [ ] Optional: settings for invert-pitch and reduced motion
- [ ] Optional: a replay/ghost of the best run
