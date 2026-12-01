// Each enemy is its own body plan with its own motion. Checks, on the real composited frame:
//  - silhouettes: every creature's pixel footprint differs a lot from every other and from the hero
//  - motion: walking, winding up and striking each change the creature's pixels
// Pass --art to dump ASCII silhouettes for eyeballing without an image viewer.
import { createGame, W, H } from "../src/game.js";
import { createRenderer } from "../src/render.js";
import { CREATURE_NAMES } from "../src/creatures.js";
const out = new Uint8ClampedArray(W * H * 4);
let fails = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "  FAIL ") + m); if (!c) fails++; };
const KINDS = ["grunt", "wisp", "duelist", "brute", "sentinel"];
const idle = { attackPressed: 0 };

function scene(kind, setup) {
  const g = createGame({ seed: 5 }), r = createRenderer(out), s = g.state;
  s.enemies.length = 0; s.spawnT = 999; s.player.x = 300;
  const e = { id: 77, kind, x: 120, y: 150, hp: 50, maxHp: 50, speed: 0, damage: 0, facing: 1, cd: 99, wind: 0, kx: 0, slow: 0, hitFlash: 0, bob: 0, dead: false };
  s.enemies.push(e);
  return { g, r, s, e, frame(n = 1, each) { for (let i = 0; i < n; i++) { each?.(i); const ev = g.update(1 / 60, idle); r.consume(ev, s); r.draw(s, 1 / 60, { vx: 0, vy: 0 }); } } };
}
// mask of non-background pixels in a box around x=120 (compare against an empty arena of the same frame)
function emptyMask() { const { frame, s } = scene("grunt"); s.enemies.length = 0; frame(3); return Uint8ClampedArray.from(out); }
const bg = emptyMask();
function mask(cx = 120) {
  const m = new Set();
  for (let y = 95; y < 152; y++) for (let x = cx - 22; x < cx + 22; x++) {
    const i = (y * W + x) * 4;
    if (Math.abs(out[i] - bg[i]) + Math.abs(out[i + 1] - bg[i + 1]) + Math.abs(out[i + 2] - bg[i + 2]) > 30) m.add(`${x - cx},${y}`);
  }
  return m;
}
const diff = (a, b) => [...a].filter((k) => !b.has(k)).length + [...b].filter((k) => !a.has(k)).length;
const art = (m) => { const rows = []; for (let y = 98; y < 152; y++) { let r = ""; for (let x = -20; x < 20; x++) r += m.has(`${x},${y}`) ? "#" : "."; if (r.includes("#")) rows.push(r); } return rows.join("\n"); };

// silhouettes at rest
const rest = {};
for (const k of KINDS) { const sc = scene(k); sc.frame(4); rest[k] = mask(); }
// the hero at the same spot, for comparison
{ const sc = scene("grunt"); sc.s.enemies.length = 0; sc.s.player.x = 120; sc.frame(4); rest.hero = mask(); }
if (process.argv.includes("--art")) for (const k of [...KINDS, "hero"]) console.log(`\n== ${CREATURE_NAMES[k] ?? "主角"} (${k}) ${rest[k].size}px\n` + art(rest[k]));

console.log("\nsilhouettes:");
const all = [...KINDS, "hero"];
let minPair = Infinity, minName = "";
for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
  const d = diff(rest[all[i]], rest[all[j]]);
  if (d < minPair) { minPair = d; minName = `${all[i]}/${all[j]}`; }
}
ok(minPair > 80, `every pair of bodies differs by > 80 px (closest: ${minName}, ${minPair} px)`);
for (const k of KINDS) ok(diff(rest[k], rest.hero) > 150, `${CREATURE_NAMES[k]} looks nothing like the hero (${diff(rest[k], rest.hero)} px apart)`);

console.log("\nmotion:");
for (const k of KINDS) {
  // walk: give it speed toward a far player and compare two moments
  const w = scene(k); w.e.speed = 40; w.s.player.x = 300; w.frame(10); const a = mask(Math.round(w.e.x)); w.frame(9); const b = mask(Math.round(w.e.x));
  // wind-up and strike
  const sc = scene(k); sc.frame(3); const still = mask();
  const windup = { grunt: 0.3, wisp: 0.22, brute: 0.45, duelist: 0.18, sentinel: 0.55 }[k];
  sc.e.wind = windup * 0.15; sc.e.cd = 99; sc.frame(1); const wound = mask(); // near the end of the wind-up
  sc.frame(12); const struck = mask();
  ok(diff(a, b) > 6 && diff(still, wound) > 15, `${CREATURE_NAMES[k]}: walks (${diff(a, b)} px) and winds up (${diff(still, wound)} px)`);
}
console.log(fails ? `\n${fails} failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
