import { STANCES, fighterPose, fighterPixels } from "../src/anim.js";
const S = { spd: 0, phase: 0, dash: 0, t: 0, swing: 0, attacking: false, hurt: 0 };
const r = fighterPixels(fighterPose(STANCES.hero, S));
for (let y = r.y0; y <= r.y1; y++) {
  let row = "";
  for (let x = r.x0; x <= r.x1; x++) row += " ";
  console.log("");
}
// horizontal position histogram per row band to spot the weapon strip
const band = {};
for (let i = 0; i < r.n; i++) { const y = r.ys[i]; band[y] = (band[y] || 0) + 1; }
console.log("row widths:", Object.entries(band).map(([y, n]) => y + ":" + n).join(" "));
console.log("bbox", r.x0, r.y0, r.x1, r.y1, "n", r.n);
