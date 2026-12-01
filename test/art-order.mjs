import { STANCES, fighterPose, fighterPixels } from "../src/anim.js";
const px = fighterPixels(fighterPose(STANCES.hero, { spd: 0, phase: 0, t: 0 }));
const w = px.x1 - px.x0 + 1, h = px.y1 - px.y0 + 1;
const g = Array.from({ length: h }, () => Array(w).fill(" "));
for (let i = 0; i < px.n; i++) g[px.ys[i] - px.y0][px.xs[i] - px.x0] = px.ink[i] ? "#" : "o";
// print bottom-up so the feet are at the bottom, and label the rows
for (let y = h - 1; y >= 0; y--) console.log(String(y + px.y0).padStart(4) + " " + g[y].join("").replace(/\s+$/, ""));
console.log("     " + "-".repeat(w));
console.log("     x from " + px.x0 + " to " + px.x1);
