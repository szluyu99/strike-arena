// The hero must read as the hero: brighter, more saturated, and lit (cyan light + gold accents) in a way
// no enemy is. Measures the composited pixels in a box around each fighter on the same frame.
import { createGame, W, H } from "../src/game.js";
import { createRenderer } from "../src/render.js";
const out = new Uint8ClampedArray(W * H * 4);
const g = createGame({ seed: 7 }), r = createRenderer(out), s = g.state;
const idle = { left:false,right:false,attack:false,dash:false,nova:false,jump:false,jumpPressed:false,attackPressed:0 };
for (let i = 0; i < 40; i++) { const ev = g.update(1/60, idle); r.consume(ev, s); r.draw(s, 1/60, { vx: 0, vy: 0 }); }
// place one of each enemy kind beside the hero, frozen, so the comparison is fair
s.enemies.length = 0; s.spawnT = 99;
const kinds = ["grunt", "duelist", "brute", "sentinel"];
kinds.forEach((k, i) => s.enemies.push({ id: 100 + i, kind: k, x: 40 + i * 70 + (i >= 2 ? 40 : 0), y: 150, hp: 50, maxHp: 50, speed: 0, damage: 0, facing: -1, cd: 99, wind: 0, kx: 0, slow: 0, hitFlash: 0, bob: 0, dead: false }));
s.player.x = 160;
for (let i = 0; i < 6; i++) { const ev = g.update(1/60, idle); r.consume(ev, s); r.draw(s, 1/60, { vx: 0, vy: 0 }); }
const box = (cx) => { let lum = 0, sat = 0, cyan = 0, gold = 0, n = 0;
  for (let y = 108; y < 151; y++) for (let x = cx - 14; x < cx + 14; x++) {
    if (x < 0 || x >= W) continue; const i = (y * W + x) * 4, R = out[i], G = out[i+1], B = out[i+2];
    const mx = Math.max(R,G,B), mn = Math.min(R,G,B); if (mx < 40) continue; n++;
    lum += 0.3*R + 0.59*G + 0.11*B; sat += (mx - mn) / mx;
    if (B > 180 && G > 150 && R < 170) cyan++; if (R > 200 && G > 150 && B < 110) gold++; }
  return { lum: lum / Math.max(1, n), sat: sat / Math.max(1, n), cyan, gold, n }; };
const hero = box(160), foes = s.enemies.map((e) => ({ kind: e.kind, ...box(Math.round(e.x)) }));
const f = (o) => `lum ${o.lum.toFixed(0)} sat ${o.sat.toFixed(2)} cyan ${o.cyan} gold ${o.gold} px ${o.n}`;
console.log("hero     ", f(hero)); for (const e of foes) console.log(e.kind.padEnd(9), f(e));
let fails = 0; const ok = (c, m) => { console.log((c ? "  ok  " : "  FAIL ") + m); if (!c) fails++; };
ok(foes.every((e) => hero.lum > e.lum * 1.15), "hero is clearly brighter than every enemy");
ok(foes.every((e) => hero.cyan > e.cyan * 3 + 10), "only the hero carries the cyan light");
ok(hero.gold >= 3, "hero has gold accents");
// the golem and the iron sentinel are meant to be bigger bodies; the hero must still out-size the common foot soldiers
ok(foes.filter((e) => e.kind === "grunt" || e.kind === "duelist").every((e) => hero.n > e.n * 1.5), "hero silhouette (cape) dwarfs the common enemies");
process.exit(fails ? 1 : 0);
