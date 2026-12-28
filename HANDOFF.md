# Handoff: Nepal Towns (2026-12-28)

A browser game: Wave Function Collapse builds Sherpa and Kathmandu towns, and you draw on them or run, climb and glide through them. React 19, React Three Fiber, three 0.187, react-postprocessing, Vite, TypeScript. Start with `README.md` for controls and the main files; this file covers where things stand and what isn't obvious from the code.

## Status

**Done**
- Two themes (Sherpa, Kathmandu) and two settings (Sky, Ground), three sizes, seeds
- Draw, Erase and Undo, re-solving only the edited patch
- Playable character: run, jump, wall run, climb, vault, roll, glide, Flow, rooftop bells
- Endless Sky world: neighbouring towns solved in a worker and joined by rope bridges
- Day and night, clear, rain, storm and snow, puddles and settling snow, thunder and lightning
- Volumetric clouds, instanced grass, villagers and animals
- Touch controls and lighter graphics on phones, auto-rotate, cloth scarf
- Hand lantern at night, carried by the player and lighting the way ahead
- More building kinds: `variants.ts` has 18 special roofs, `facades.ts` has 8 wall treatments and three top-floor shapes (stepped back, jutting out, eight-sided turret)
- Full screen button on the right edge, and the F key (`src/Fullscreen.tsx`)
- Workflow that tests, builds and pushes `dist` to `gh-pages` on every push to `main`

**In progress**
- **Public link.** The build is on `gh-pages`, but GitHub Pages was still off when last checked on 2026-12-28 (`has_pages: false`, link returns 404). See Next action.
- **Name.** The owner wants something like "Wave Function Collabs". Suggested: *Wave Function Collabs: Nepal*. Not chosen yet, so the game still says "Nepal Towns".

**Not started** (ideas offered to the owner, none agreed)
- Phone tuning from real feedback
- Timed bell runs with best times
- Villagers and animals you can bump into; today the player walks through them
- A licence file

## Next action

1. The owner opens Settings > Pages, sets Source to "Deploy from a branch", Branch to `gh-pages` and folder `/ (root)`, then presses Save.
2. Check it: `curl -s https://api.github.com/repos/pinological/waveFunction-Game | grep has_pages` should say `true`, and https://pinological.github.io/waveFunction-Game/ should load.
3. On that link press Play and cross the bridge ahead of the start. "Towns 2" in the bar shows that the worker runs there.

When a name is chosen, change `<title>` in `index.html`, the heading in `README.md` and `name` in `package.json` (still `sherpa-village-wfc`).

## Running it

```
npm install
npm run dev                 # local site
npm run dev -- --host       # also reachable from a phone on the same network
npm test                    # every test
npm run build && npx vite preview --host   # the built version
```

Vite refuses to start a second dev server for the same project. Stop the first one, or use `vite preview` alongside it.

## How it fits together

- `src/wfc/town.ts` makes and edits a town: terrain, markov rules, solver, massing, bridges, walkways.
- `src/scene/buildVillage.ts` turns a town into instanced batches and collision boxes. `src/App.tsx` shows it; `src/game/World.tsx` takes over while playing.
- `src/scene/materials.ts` holds values shared by many shaders each frame: `clock`, `windowGlow`, `ground` (wet, snow) and `focus` (player position).
- `src/scene/climate.ts` is the only source of hour and weather. It is plain numbers; `Atmosphere.tsx` turns them into light, sky and fog.
- `src/scene/shelter.ts` keeps a small map of the highest surface near the player, so roofs keep off rain and snow.
- `src/game/physics.ts` runs in fixed steps, and `between()` smooths what is drawn.
- `src/scene/quality.ts` picks lighter settings for phones. `PerformanceMonitor` in `App.tsx` lowers sharpness, then drops the costliest effects.

## Decisions

- **Everything is generated in code.** No downloaded models, textures or sounds, and no outside requests while playing.
- **`three` stays at 0.187.** `postprocessing` doesn't support 0.188 yet.
- **MarkovJunior is credited, not copied.** The rewrite rules here are a small independent version.
- **`gh-pages` holds only the build.** `main` holds source and won't run if Pages serves it. `base: './'` in `vite.config.ts` lets the build work under any path.
- **Lightning is one soft swell, never a strobe,** and is off for reduced motion.
- **Endless travel is Sky only.** Ground is a single town.

## Keeping it fast

Draw calls and crowds are what cost most, not houses. As you travel the game should stay near 1 million triangles and under about 250 draw calls a frame.
- **Crowds:** each person is about 17,000 triangles at the player's quality, so villagers use a lighter body up close and a very simple one past 11 units. Anyone off screen or past 52 units is skipped (`Villagers.tsx`, checked by `people.test.ts`).
- **Far towns:** once finished and 26 units away, a town swaps to a stand-in with only its larger pieces (`outline` in `LiveParts.tsx`). Its people, bells and grass go to sleep (`Town` in `World.tsx`).
- **Mountains and grass** are cut into tiles, so three.js skips what is out of view.
- `Warmup.tsx` hides its specks after a few frames. If they stay visible they cost about 35 draw calls.

## Things that will catch you out

- The player's material takes only 14% of the lantern's light (`rig.ts`). At full strength it burns out the scarf and turns red trim pink.

- Rain and snow are drawn inside `CloudPass`, after the clouds, or the clouds paint over them. That render must keep `autoClear` off.
- Island meshes have no normals on purpose; they are flat shaded.
- `Warmup.tsx` compiles materials early. Add new outdoor materials there or the game hitches when they first appear.
- While playing, shadows update every other frame, and `autoUpdate` must be restored afterwards.
- The full screen button hides itself where the browser doesn't allow it, such as on iPhones and inside some embedded pages. On a computer the mouse is captured while playing, so use F there. Esc leaves full screen and also stops playing.
- Bell code is in `goals.ts` because `bells.ts` clashed with `Bells.tsx` on Windows.
- `Precipitation.tsx`, `Effects.tsx` and `Grass.tsx` read `quality` once at load, so switching device type needs a reload.

## Verification

Checked on 2026-12-28 on Windows with an RTX 3060, in headless Chrome:
- All tests passed locally and in the first GitHub run
- The production build played, including crossing to a second town, at about 60 fps
- That bridge run had no frame over 34 ms (64 before the speed work), and the longest was 23 ms
- Travelling through nine towns stayed between 0.7 and 1.4 million triangles; it used to climb to 4.5 million
- Starting and stopping four times left memory and object counts unchanged
- Touch controls worked with simulated touches, upright and sideways
- Full screen went on and off by click, touch and F, and stayed on while playing

**Not verified**
- Speed and feel on a real phone. The owner confirmed that it opens and runs on theirs; the model and any problems are not recorded.
- iPhone and Safari, Firefox, and slower graphics cards
- How the rain and thunder sound
- The GitHub Pages link
- A short hitch when pressing Play was about 250 ms when last measured
