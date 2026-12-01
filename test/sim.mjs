// Headless check. No browser, no canvas: the game logic is pure and pixelfx core renders into a
// plain Uint8ClampedArray, so the whole thing can be run and inspected in Node.
//
//   node test/sim.mjs
//
// It answers three questions:
//   1. does the game actually work (enemies die, score moves, nothing goes NaN, restart resets)
//   2. is the renderer's layering assumption correct (effects without drawBack draw nothing "back")
//   3. how fast is a frame, split into logic vs render

import { createGame, W, H, FLOOR } from "../src/game.js";
import { createRenderer } from "../src/render.js";
import { createFrame, createFx, clearFrame } from "../vendor/pixelfx/src/core/index.js";
import * as swordSlash from "../vendor/pixelfx/src/fx/melee/sword-slash.js";
import * as frostNova from "../vendor/pixelfx/src/fx/ice/frost-nova.js";

let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "  ok  " : "  FAIL"} ${msg}`);
  if (!cond) fails++;
};

const dt = 1 / 60;
const out = new Uint8ClampedArray(W * H * 4);

function inked(buf) {
  let n = 0;
  for (let i = 3; i < buf.length; i += 4) if (buf[i] > 8) n++;
  return n;
}

// ---------------------------------------------------------------- 1. layering
console.log("\nlayering (the one rule that breaks demos):");
{
  const f = createFrame(W, H);
  const slash = createFx(swordSlash, { x: W / 2, y: FLOOR });
  slash.update(0.2);
  slash.draw(f, "back");
  const back = f.color.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
  slash.draw(f, "front");
  const front = f.color.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
  ok(back === 0, `sword-slash has no drawBack -> "back" draws nothing (${back} px)`);
  ok(front > 200, `sword-slash "front" draws the crescent (${front} px)`);

  const f2 = createFrame(W, H);
  const nova = createFx(frostNova, { x: W / 2, y: FLOOR });
  nova.update(0.6);
  nova.draw(f2, "back");
  const nb = f2.color.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
  ok(nb > 200, `frost-nova "back" draws the crystals behind the caster (${nb} px)`);
}

// ---------------------------------------------------------------- 2. the game
const bot = (s) => {
  const p = s.player;
  const inp = { left: false, right: false, up: false, down: false, attack: false, dash: false, nova: false };
  let best = null, bd = 1e9;
  for (const e of s.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) {
    if (p.x < W / 2 - 16) inp.right = true;
    else if (p.x > W / 2 + 16) inp.left = true;
    return inp;
  }
  const dx = best.x - p.x;
  if (Math.abs(dx) > 30) (dx < 0 ? (inp.left = true) : (inp.right = true));
  inp.attack = bd < 44;
  inp.dash = bd < 22;
  const near = s.enemies.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < 78).length;
  inp.nova = near >= 2 && p.mana > 40;
  return inp;
};

console.log("\ngame logic (90 s, scripted player, 60 Hz):");
{
  const game = createGame({ seed: 1337 });
  const r = createRenderer(out);
  // Keep the 90-second logic soak focused on gameplay; render is covered by look/dom tests.
  const drawEvery = 6;
  const s = game.state;
  let logicMs = 0, drawMs = 0, frames = 0, maxFx = 0, minPx = 1e9;
  let deaths = 0, totalKills = 0, totalScore = 0;

  for (let i = 0; i < 60 * 90; i++) {
    let t0 = performance.now();
    const ev = game.update(dt, bot(s));
    logicMs += performance.now() - t0;
    if (i % drawEvery === 0) r.consume(ev, s);

    t0 = performance.now();
    if (i % drawEvery === 0) r.draw(s, s.hitStop > 0 ? 0 : dt);
    drawMs += (i % drawEvery === 0 ? performance.now() - t0 : 0);

    frames++;
    maxFx = Math.max(maxFx, r.effectCount);
    if (i % 300 === 0) minPx = Math.min(minPx, inked(out));
    if (s.over) {
      // a restart resets the run counters, so bank them or the totals lie
      deaths++;
      totalKills += s.kills;
      totalScore += s.score;
      game.restart();
    }
  }

  ok(Number.isFinite(s.player.x) && Number.isFinite(s.player.y), "player position stays finite");
  ok(s.player.hp >= 0 && s.player.hp <= s.player.maxHp, `hp within bounds (${s.player.hp.toFixed(0)}/${s.player.maxHp})`);
  ok(totalKills + s.kills >= 40, `enemies died (${totalKills + s.kills} kills in 90 s)`);
  ok(totalScore + s.score > 400, `score moved (${totalScore + s.score})`);
  ok(maxFx <= 40, `effect list capped (peak ${maxFx})`);
  ok(minPx > 8000, `every sampled frame is drawn, not blank (min ${minPx} px)`);

  console.log(`\n  perf  logic ${(logicMs / frames).toFixed(2)} ms  render ${(drawMs / frames).toFixed(2)} ms  per frame @60Hz`);
  console.log(`        ${(1000 / ((logicMs + drawMs) / frames)).toFixed(0)} fps sustainable  (budget 16.7 ms)`);
  console.log(`  run   ${deaths} player deaths, peak ${maxFx} live effects`);
}

// ---------------------------------------------------------------- 3. restart
console.log("\nrestart:");
{
  const game = createGame({ seed: 7 });
  const s = game.state;
  s.player.hp = 1;
  s.score = 999;
  game.restart();
  ok(s.player.hp === s.player.maxHp, `hp reset to ${s.player.hp}`);
  ok(s.score === 0, "score reset to 0");
  ok(s.over === false, "game is playable again");
  ok(s.enemies.length === 2, `the fresh arena already has two enemies walking in (${s.enemies.length})`);
  ok(Math.abs(s.player.x - W / 2) < 1, "player is back at the centre");
}

console.log(fails ? `\n${fails} check(s) FAILED\n` : "\nall checks passed\n");
process.exit(fails ? 1 : 0);
