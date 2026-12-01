// Dumps poses as ASCII so a model that can't see images can still check the silhouette.
//   node test/probe-pose.mjs
import { STANCES, fighterPose, fighterPixels } from "../src/anim.js";
import { DUMMY_PAL } from "../vendor/pixelfx/src/core/actor.js";
import { hex } from "../vendor/pixelfx/src/core/color.js";

const G = new Map(Object.entries(DUMMY_PAL).map(([k, v]) => [hex(v) >>> 0, k]));

function ascii(pose) {
  const r = fighterPixels(pose);
  const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1;
  const grid = Array.from({ length: h }, () => Array(w).fill(" "));
  for (let i = 0; i < r.n; i++) {
    const x = r.xs[i] - r.x0, y = r.ys[i] - r.y0;
    const ch = r.ink[i] ? "#" : ({ A: "@", B: "+", C: "o", D: ".", E: "=", F: "-", G: ",", k: "#", J: "#", m: "*" }[G.get(r.color[i] >>> 0)] ?? "W");
    grid[y][x] = ch;
  }
  return grid.map((row) => row.join("").replace(/\s+$/, ""));
}

function sideBySide(items) {
  const cols = items.map(([, p]) => ascii(p).map((l) => l.padEnd(40)));
  const h = Math.max(...cols.map((c) => c.length));
  const out = [];
  for (let y = 0; y < h; y++) out.push(cols.map((c) => (c[y] ?? "").padEnd(42)).join("|"));
  return out;
}

const S = { spd: 0, phase: 0, dash: 0, t: 0, swing: 0, attacking: false, hurt: 0 };
const walk = (phase) => ({ ...S, spd: 94, phase });
const atk = (swing) => ({ ...S, spd: 0, attacking: true, swing });

const sets = {
  "idle | walk 0 | walk pi/2": [["idle", fighterPose(STANCES.hero, S)], ["walk0", fighterPose(STANCES.hero, walk(0))], ["walk90", fighterPose(STANCES.hero, walk(Math.PI / 2))]],
  "windup .35 | cut .42 | follow .55": [["windup", fighterPose(STANCES.hero, atk(0.35))], ["cut", fighterPose(STANCES.hero, atk(0.42))], ["follow", fighterPose(STANCES.hero, atk(0.55))]],
};

for (const [title, items] of Object.entries(sets)) {
  console.log("\n=== " + title);
  for (const line of sideBySide(items)) console.log(line);
}
