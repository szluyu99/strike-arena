# Strike Engine

A small, dependency-free runtime for 2D side-scrolling action games. The current `Strike Arena` is the first content demo built on top of it.

## What belongs in the engine

- Fixed-resolution simulation constants and deterministic seeded RNG
- Horizontal movement, facing, jump buffering, coyote time, short/full jump arcs
- Dash timing, invulnerability, hit-stop, hit flash, knockback and stun
- Event-driven combat (`slash`, `hit`, `land`, `playerHit`, `kill`, `gameover`)
- Data-driven moves, hero skins and replaceable weapons
- Restartable state and a renderer/effects integration boundary

## Minimal API

```js
import { createSideScrollerEngine } from "./src/index.js";
const runtime = createSideScrollerEngine({ seed: 42 });
const events = runtime.step(1 / 60, { right: true, attackPressed: 1 });
```

The engine does not know about DOM or keyboard codes. A game maps its input device to the plain input object and decides how to render the events.

## Content layer

`Strike Arena` remains the content layer: its avatars, weapons, creatures, move names and presentation are data/code that can be replaced without changing the simulation contract. Copy the demo and replace `HERO_SKINS`, `WEAPONS`, enemy kinds and renderer content to start another game.
