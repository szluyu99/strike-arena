// Checks the composited pixels, not just that the code ran. This is what catches "everything is
// black", "the character is off screen" or "the HUD bar never draws" without a pair of eyes.
//   node test/look.mjs

import { createGame, W, H, FLOOR } from "../src/game.js";
import { createRenderer } from "../src/render.js";
import { bot } from "./lib/bot.mjs";

let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "  ok  " : "  FAIL"} ${msg}`);
  if (!cond) fails++;
};

const K = 3; // the shots are 3x, checks run on the 1x buffer
const out = new Uint8ClampedArray(W * H * 4);

const rgb = (i) => [out[i], out[i + 1], out[i + 2]];
function near(i, hex, tol = 26) {
  const [r, g, b] = rgb(i);
  const R = parseInt(hex.slice(1, 3), 16), G = parseInt(hex.slice(3, 5), 16), B = parseInt(hex.slice(5, 7), 16);
  return Math.abs(r - R) <= tol && Math.abs(g - G) <= tol && Math.abs(b - B) <= tol;
}
const lum = (i) => 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];

function countIn(x0, y0, x1, y1, pred) {
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) if (pred((y * W + x) * 4)) n++;
  return n;
}
const countNear = (x0, y0, x1, y1, hex, tol) => countIn(x0, y0, x1, y1, (i) => near(i, hex, tol));
const avgLum = (x0, y0, x1, y1) => {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += lum((y * W + x) * 4); n++; }
  return s / n;
};
const opaque = () => countIn(0, 0, W, H, (i) => out[i + 3] > 250);

const dt = 1 / 60;
const game = createGame({ seed: 1337 });
const r = createRenderer(out);
const s = game.state;

// --- run until the arena is populated, then check the static frame
for (let i = 0; i < 60 * 7; i++) {
  const ev = game.update(dt, bot(s));
  r.consume(ev, s);
  r.draw(s, dt);
}

console.log("\nstatic frame (wave " + s.wave + ", " + s.enemies.length + " enemies, " + r.effectCount + " fx):");
ok(opaque() === W * H, `frame is fully opaque (${opaque()}/${W * H})`);
ok(avgLum(0, 0, W, 30) < 60, `back wall is dark (mean luma ${avgLum(0, 0, W, 30).toFixed(1)})`);
ok(avgLum(0, FLOOR + 4, W, H) < 70, `floor is dark stone (mean luma ${avgLum(0, FLOOR + 4, W, H).toFixed(1)})`);
ok(avgLum(0, 0, W, H) > 6, `not a black screen (mean luma ${avgLum(0, 0, W, H).toFixed(1)})`);

// the vignette should darken the far sides of the same wall band
// measure the vignette on the static backdrop only: fighters and blade light walking through either sample
// window make this check depend on where the scripted fight happens to be on this frame
const bgOnly = r.backdropPixels;
const bgLum = (x0, y0, x1, y1) => { let t = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const c = bgOnly[y * W + x]; t += 0.299 * (c & 255) + 0.587 * ((c >>> 8) & 255) + 0.114 * ((c >>> 16) & 255); n++; } return t / n; };
const wallMid = bgLum(W / 2 - 30, 46, W / 2 + 30, 74);
const wallEdge = bgLum(44, 46, 64, 74);
ok(wallMid > wallEdge * 1.1, `vignette keeps the eye centred (wall mid ${wallMid.toFixed(1)} vs edge ${wallEdge.toFixed(1)})`);

// HUD: the hp bar fill and the panel it sits in
ok(countNear(8, 8, 100, 15, "#d42a30", 30) > 40, `hp bar is drawn (${countNear(8, 8, 100, 15, "#d42a30", 30)} px)`);
ok(countNear(8, 18, 100, 23, "#3f8cff", 34) > 20, `mana bar is drawn (${countNear(8, 18, 100, 23, "#3f8cff", 34)} px)`);
ok(countNear(210, 6, 318, 16, "#e4e6ec", 40) > 15, "score digits are drawn top right");

// the character: the dummy's lightest tone should sit around the player
const px = Math.round(s.player.x), py = Math.round(s.player.y);
const body = countNear(px - 12, py - 38, px + 12, py, "#e4e6ec", 30) + countNear(px - 12, py - 38, px + 12, py, "#b6b9c3", 30);
ok(body > 25, `player sprite is where the logic says (${body} body px at ${px},${py})`);

// enemies: each kind has its own palette, so a coloured body must exist somewhere
// creature signature colours: bone (skeleton), violet (soul flame), dark red fur (wolf), stone (golem), iron (sentinel)
const enemyPx = ["#9c9580", "#7a3cf0", "#3a1820", "#6e5a4a", "#4a5562"].reduce((n, c) => n + countNear(0, 60, W, FLOOR + 2, c, 34), 0);
ok(enemyPx > 15, `enemies are drawn in their own colours (${enemyPx} px)`);

// --- run into a big hit and check the effect actually lands on screen
let hitShot = null, slashShot = null;
for (let i = 0; i < 60 * 60; i++) {
  const ev = game.update(dt, bot(s));
  r.consume(ev, s);
  r.draw(s, s.hitStop > 0 ? 0 : dt);
  const has = (t) => ev.some((e) => e.type === t);
  if (has("slash")) slashShot = i;
  if (has("hit")) hitShot = i;
  if (slashShot !== null && i > slashShot + 4 && hitShot !== null && i > hitShot + 3) break;
}

console.log("\ncombat frames:");
// a slash is white-hot at the blade: look for very bright pixels around where the player is NOW
const cx = Math.round(s.player.x), cy = Math.round(s.player.y);
const white = countIn(Math.max(0, cx - 70), Math.max(0, cy - 80), Math.min(W, cx + 70), Math.min(H, cy + 6), (i) => lum(i) > 232);
ok(white > 40, `slash renders a bright crescent near the player (${white} hot px around ${cx},${cy})`);
ok(countIn(0, 0, W, H, (i) => lum(i) > 240) > 30, `the frame has specular hits somewhere (${countIn(0, 0, W, H, (i) => lum(i) > 240)} px)`);

const hot = countNear(0, 0, W, H, "#fff3a6", 30) + countNear(0, 0, W, H, "#ffe26b", 30);
ok(hot > 20, `hit sparks / damage numbers are on screen (${hot} px)`);

// --- frost nova: a ring of ice colour around the caster
s.player.novaCd = 0;
s.player.mana = 100;
for (let i = 0; i < 40; i++) {
  const ev = game.update(dt, i === 0 ? { ...bot(s), nova: true } : bot(s));
  r.consume(ev, s);
  r.draw(s, dt);
  if (i === 12) break;
}
const ice = countNear(0, 0, W, H, "#9bdcff", 40) + countNear(0, 0, W, H, "#2f7fcc", 40);
ok(ice > 120, `frost nova paints ice on the ground (${ice} px)`);

// --- game over overlay
s.player.hp = 0;
s.over = true;
for (let i = 0; i < 30; i++) r.draw(s, dt);
const overlayLum = avgLum(0, 0, W, H);
const redText = countNear(W / 2 - 110, 50, W / 2 + 110, 78, "#d42a30", 40);
ok(overlayLum < 45, `death overlay dims the arena (mean luma ${overlayLum.toFixed(1)})`);
ok(redText > 40, `GAME OVER is drawn (${redText} px)`);

console.log(fails ? `\n${fails} check(s) FAILED\n` : "\nall checks passed\n");
process.exit(fails ? 1 : 0);
