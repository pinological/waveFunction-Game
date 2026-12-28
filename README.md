# Nepal Towns

**[Play it in your browser](https://pinological.github.io/waveFunction-Game/)**, on a computer or a phone.

A Sherpa village and a Kathmandu hill town, floating above the clouds or standing on the ground, laid out by Wave Function Collapse and drawn with React Three Fiber.

```
npm install
npm run dev     # local site
npm test        # layout rules, parkour physics and random play-throughs
npm run build
```

Press **Play** to run around the town: WASD to move, Shift to sprint, Space to jump, climb and kick off walls, mouse to look, Esc to stop.

- `src/wfc/tiles.ts`: the tiles, their edge sockets and their weights. Change weights here to get more towers, lanes or gardens.
- `src/wfc/terrain.ts`: the island shape, storey heights and mountains.
- `src/wfc/solver.ts`: the solver. `walk.ts` works out where villagers can walk.
- `src/wfc/bridges.ts`: where hanging bridges go.
- `src/game/physics.ts`: running, jumping, climbing and wall runs. Speeds and jump height are constants near the top. `Hero.tsx` draws the player and moves the camera.
- `src/scene/buildVillage.ts`: turns solved tiles into houses. Sherpa colours are at the top.
- `src/scene/kathmandu.ts`: Newari houses, temples, stupa and rooftops, with their colours.
- `src/scene/themes.ts`: the light and sky in each place.
- `src/scene/Villagers.tsx`, `Lake.tsx`, `Atmosphere.tsx`, `Effects.tsx`: villagers and animals, water, sky and post effects.

`three` is held at 0.187 because `postprocessing` doesn't support 0.188 yet.
All models and textures are generated in code.

## Time and weather

Night joins Dawn, Day and Dusk, and time keeps moving while you play: a full day lasts eight minutes (`DAY_LENGTH` in `src/scene/climate.ts`). **T** skips three hours and **R** changes the weather. On *Changing*, fair spells alternate with rain, storms or snow, decided by the seed. Snow settles, rain leaves puddles, and roofs keep both off (`src/scene/shelter.ts`). Lightning flashes are off when your device asks for reduced motion.

**Auto-rotate** in Tune circles the town slowly until you take hold of it.

## Phones

The game runs in a phone browser: left thumb moves (push to the rim to sprint), right thumb looks, and the button jumps, climbs and glides (`src/game/TouchPad.tsx`). Phones start with less grass, rain and shadow detail (`src/scene/quality.ts`), and sharpness drops by itself if the frame rate does.

To try a local copy on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the network address it prints.

## Drawing

**Draw** and **Erase** paint on the grid with the left button (or one finger); drag with the right button to look around. **Brush** sets the width, **Height** how many storeys to grow, and Undo or Ctrl+Z steps back. A stroke marks cells, small rewrite rules grow them into terraces (`src/wfc/markov.ts`), and Wave Function Collapse re-solves only that patch and a thin border (`src/wfc/town.ts`). Edits last until you change the town or reload.

The rewrite rules follow the ideas of [MarkovJunior](https://github.com/mxgmn/MarkovJunior) by Maxim Gumin (MIT). This is a small independent version; no code is copied.

## Playing

W A S D moves, Shift sprints, Space jumps. Push into a wall in the air to run up it and climb; press Space again in the air and hold it to glide. Tap Space for a small hop, hold it for a full jump. V switches between third and first person, F (or the button on the right edge) goes full screen, M mutes, Esc stops. Chaining moves fills **Flow**, which makes you faster.

Your town rebuilds itself around you when you start (`src/scene/LiveParts.tsx`). In the Sky setting the world has no edge: neighbouring towns are solved in a background worker (`src/game/sector.worker.ts`), joined by rope bridges, and assembled as you approach. The same seed always gives the same world (`src/game/endless.ts`). On the Ground there is just your one town.

Each town has bells on rooftops the player can climb to (`src/game/goals.ts`).

## People, grass and clouds

- `src/scene/people.ts` models a jointed person once. Villagers are posed on the GPU, with a simpler body for anyone far away; the player uses the same body with full poses in `src/game/rig.ts`.
- `src/scene/Grass.tsx` draws up to 110,000 blades per town in instanced tiles, thinned with distance, with wind and blades that part around you.
- `src/scene/CloudPass.ts` ray-marches lit volumetric clouds at reduced size. Turning off Effects in Tune goes back to flat painted clouds.
- `src/scene/variants.ts` holds the extra roofs, galleries and colonnades, and `src/scene/facades.ts` the wall treatments and turrets.

## Publishing

Every push to `main` runs the tests, builds the game and puts it on the `gh-pages` branch, which GitHub Pages serves (`.github/workflows/pages.yml`).
