import assert from "node:assert/strict";
import { createSideScrollerEngine } from "../engine/src/index.js";

const content = {
  moves: { slash: { dur: 0.1, hit: 0.01, dmg: 1, move: 0, reach: 10, up: 10, name: "test" } },
  enemies: { grunt: { hp: 2, speed: 0, damage: 1, reach: 1, cd: 1, windup: 1, pal: "test" }, wisp: { hp: 2, speed: 0, damage: 1, reach: 1, cd: 1, windup: 1, pal: "test" } },
  skins: { test: { id: "test", weapon: "test" } },
  weapons: { test: { id: "test", reach: 1, damage: 1 } },
  world: { width: 100, height: 80, floor: 70 },
  spawning: { maxAlive: 1, interval: 5 },
};
const runtime = createSideScrollerEngine({ content, seed: 7 });
assert.equal(runtime.game.W, 100);
assert.equal(runtime.game.H, 80);
assert.equal(runtime.game.FLOOR, 70);
assert.equal(runtime.state.player.x, 50);
assert.equal(runtime.step(1 / 60, {}).length >= 0, true);
assert.equal(runtime.update(1 / 60, {}).length >= 0, true);
for (let i = 0; i < 360; i++) runtime.update(1 / 60, {});
assert.ok(runtime.state.enemies.every((enemy) => ["grunt", "wisp"].includes(enemy.kind)));
console.log("engine contract ok");
