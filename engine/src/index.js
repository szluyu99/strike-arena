/**
 * Strike Engine — small, dependency-free 2D side-scroller foundation.
 *
 * The engine owns deterministic simulation, input-friendly timing, jump buffering,
 * coyote time, hit-stop, combat events, loadouts and restartable state. A game
 * supplies content (moves, skins, weapons, enemies) and a renderer consumes the
 * emitted events.
 */
import { createGame } from "./game.js";
export { createGame, W, H, FLOOR } from "./game.js";
export { createLevel, createCamera, cameraX } from "./level.js";
export { stepPlatform } from "./platform.js";

export function createSideScrollerEngine(options = {}) {
  const game = createGame(options);
  return {
    game,
    step(dt, input = {}) { return game.update(dt, input); },
    update(dt, input = {}) { return game.update(dt, input); },
    restart() { return game.restart(); },
    setLoadout(loadout) { return game.setLoadout(loadout); },
    get state() { return game.state; },
  };
}
