import { posed, STAND } from "/Users/luzhenyu/Documents/deepseek-harness/github-workspace/strike-arena/vendor/pixelfx/src/core/rig.js";

let t = performance.now();
const stand = posed({ weapon: "sword", sa: -0.6 });
console.log("STAND+sword:", (performance.now() - t).toFixed(2), "ms | px", stand.n, "bbox", stand.x0, stand.y0, stand.x1, stand.y1);
t = performance.now();
posed({ weapon: "sword", sa: -0.6 });
console.log("cached:", (performance.now() - t).toFixed(3), "ms");

// how many distinct poses a 1s walk cycle at 60fps produces, and what they cost
let fresh = 0, ms = 0;
for (let i = 0; i < 60; i++) {
  const u = i / 60, a = u * Math.PI * 2;
  const p = { weapon: "sword", sa: -0.5, lean: 1.2, crouch: 0.4,
    ffx: 3.4 * Math.sin(a), ffy: -4 - 5 * Math.max(0, Math.cos(a)),
    fbx: 3.4 * Math.sin(a + Math.PI), fby: -4 - 5 * Math.max(0, Math.cos(a + Math.PI)),
    fx: -3 - 2.2 * Math.sin(a + Math.PI), fy: -14.5, bx: 5 + 2 * Math.sin(a), by: -14.5 };
  const k0 = performance.now();
  const r = posed(p);
  const dt = performance.now() - k0;
  if (dt > 0.4) { fresh++; ms += dt; }
  if (i === 15) console.log("walk frame px:", r.n, "bbox", r.x0, r.y0, r.x1, r.y1);
}

// count unique keys actually used (cache misses)
import { posed as posed2 } from "/Users/luzhenyu/Documents/deepseek-harness/github-workspace/strike-arena/vendor/pixelfx/src/core/rig.js";
let misses = 0;
const keys = new Set();
for (let i = 0; i < 60; i++) {
  const u = i / 60, a = u * Math.PI * 2;
  const p = { weapon: "sword", sa: -0.5, lean: 1.2, crouch: 0.4,
    ffx: 3.4 * Math.sin(a), ffy: -4 - 5 * Math.max(0, Math.cos(a)),
    fbx: 3.4 * Math.sin(a + Math.PI), fby: -4 - 5 * Math.max(0, Math.cos(a + Math.PI)),
    fx: -3 - 2.2 * Math.sin(a + Math.PI), fy: -14.5, bx: 5 + 2 * Math.sin(a), by: -14.5 };
  const k = Object.entries(p).sort().map(([a,b]) => a + (typeof b === "number" ? Math.round(b) : b)).join(",");
  if (!keys.has(k)) { keys.add(k); misses++; }
}
console.log("unique walk poses over 1s @60fps:", keys.size, "| timed fresh renders:", fresh, "avg", (ms / Math.max(1, fresh)).toFixed(2), "ms");
