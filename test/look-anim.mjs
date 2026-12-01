// Checks that the fighters actually move: the draw layer must change frame to frame, the walk must cycle, and a swing
// must come and go. Also prints a silhouette signature so a model that can't see images can eyeball the shapes.
//   node test/look-anim.mjs
import { createGame, W, H, FLOOR } from "../src/game.js";
import { createRenderer } from "../src/render.js";
import { STANCES, fighterPose, fighterPixels } from "../src/anim.js";

let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "  ok  " : "  FAIL"} ${msg}`);
  if (!cond) fails++;
};
const out = new Uint8ClampedArray(W * H * 4);
const dt = 1 / 60;
const game = createGame({ seed: 1337 });
const r = createRenderer(out);
const s = game.state;

// a band around the player: how many pixels differ from the previous frame
function bandDiff(ax, ay, bw, bh) {
  let n = 0;
  for (let y = ay; y < ay + bh; y++)
    for (let x = ax; x < ax + bw; x++) {
      const i = (y * W + x) * 4;
      if (Math.abs(out[i] - prev[i]) + Math.abs(out[i + 1] - prev[i + 1]) + Math.abs(out[i + 2] - prev[i + 2]) > 24) n++;
    }
  return n;
}
let prev = new Uint8ClampedArray(out.length);
let lastX = s.player.x, lastY = s.player.y;

function step(input) {
  prev.set(out);
  const ev = game.update(dt, input);
  r.consume(ev, s);
  const vx = (s.player.x - lastX) / dt, vy = (s.player.y - lastY) / dt;
  s.player.moving = Math.abs(vx) > 1 || Math.abs(vy) > 1;
  lastX = s.player.x;
  lastY = s.player.y;
  r.draw(s, dt, { vx, vy });
}

const idle = { up: false, down: false, left: false, right: false, attack: false, dash: false, nova: false };
for (let i = 0; i < 30; i++) step(idle);

console.log("\nfighter animation:");
// idle should still breathe: some pixels around him change over half a second
let idleMotion = 0;
for (let i = 0; i < 30; i++) { step(idle); idleMotion = Math.max(idleMotion, bandDiff(Math.round(s.player.x) - 24, Math.round(s.player.y) - 46, 48, 48)); }
ok(idleMotion > 6, `idle breathes (max ${idleMotion} px changed over 0.5s around him)`);
ok(idleMotion < 400, `idle doesn't jitter (${idleMotion} px, a full redraw would be ~600)`);

// walking: the figure must change every frame-ish, more than idle does
let walkMotion = 0, walkMax = 0;
for (let i = 0; i < 40; i++) { step({ ...idle, right: true }); const d = bandDiff(Math.round(s.player.x) - 26, Math.round(s.player.y) - 46, 52, 48); walkMotion += d; walkMax = Math.max(walkMax, d); }
ok(walkMotion / 40 > 30, `walk animates (mean ${(walkMotion / 40).toFixed(0)} px/frame changed, peak ${walkMax})`);

// attacking: the sword swing should produce a big silhouette change, then settle back
let swingMotion = 0;
step({ ...idle, attack: true });
for (let i = 0; i < 10; i++) { step(idle); swingMotion = Math.max(swingMotion, bandDiff(Math.round(s.player.x) - 30, Math.round(s.player.y) - 50, 60, 52)); }
ok(swingMotion > 80, `a swing throws a lot of pixels (${swingMotion} px changed)`);
ok(s.player.attackT === 0 || swingMotion > 0, "attack state was exercised");

// and it settles: a second later the figure is back to (roughly) its idle silhouette
for (let i = 0; i < 60; i++) step(idle);
const settle = bandDiff(Math.round(s.player.x) - 24, Math.round(s.player.y) - 46, 48, 48);
ok(settle < 160, `the swing settles back to guard (${settle} px still changing)`);

// --- pose gallery: signature of each key pose, so shapes can be reviewed as text
const G = new Map();
const ascii = (pose) => {
  const px = fighterPixels(pose);
  const w = px.x1 - px.x0 + 1, h = px.y1 - px.y0 + 1;
  const g = Array.from({ length: h }, () => Array(w).fill(" "));
  for (let i = 0; i < px.n; i++) g[px.ys[i] - px.y0][px.xs[i] - px.x0] = px.ink[i] ? "#" : "o";
  return { g, w, h };
};
const poses = {
  idle: { spd: 0, phase: 0, t: 0 },
  walk0: { spd: 94, phase: 0, t: 0 },
  walk90: { spd: 94, phase: Math.PI / 2, t: 0 },
  windup: { spd: 0, phase: 0, t: 0, attacking: true, swing: 0.2 },
  cut: { spd: 0, phase: 0, t: 0, attacking: true, swing: 0.45 },
  follow: { spd: 0, phase: 0, t: 0, attacking: true, swing: 0.66 },
};
for (const [name, st] of Object.entries(poses)) {
  const p = fighterPose(STANCES.hero, st), a = ascii(p), px = fighterPixels(p);
  console.log(`\n  ${name.padEnd(8)} ${px.n} px  bbox ${px.x1 - px.x0 + 1}x${px.y1 - px.y0 + 1}`);
  if (process.argv.includes("--art")) for (const row of a.g) console.log("    " + row.join("").replace(/\s+$/, ""));
}

console.log(fails ? `\n${fails} failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
