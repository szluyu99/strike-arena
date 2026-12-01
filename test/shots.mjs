// Renders the demo headless and dumps PNGs, so the look can be checked without a browser.
//   node test/shots.mjs
// Same code path the page uses: game.js -> render.js -> composite. Writes shots/*.png at 3x.

import { writeFileSync, mkdirSync } from "node:fs";
import { createGame, W, H } from "../src/game.js";
import { createRenderer } from "../src/render.js";
import { encodePNG } from "./lib/png.mjs";
import { bot } from "./lib/bot.mjs";

const K = 3;
mkdirSync(new URL("../shots/", import.meta.url), { recursive: true });

function upscale(rgba, w, h, k) {
  const out = new Uint8ClampedArray(w * k * h * k * 4);
  for (let y = 0; y < h * k; y++) {
    const sy = (y / k) | 0;
    for (let x = 0; x < w * k; x++) {
      const sx = (x / k) | 0;
      const si = (sy * w + sx) * 4, di = (y * w * k + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = 255;
    }
  }
  return out;
}

const out = new Uint8ClampedArray(W * H * 4);
function save(name) {
  writeFileSync(new URL(`../shots/${name}.png`, import.meta.url), encodePNG(W * K, H * K, upscale(out, W, H, K)));
  console.log("wrote shots/" + name + ".png");
}

const dt = 1 / 60;
const game = createGame({ seed: 1337 });
const r = createRenderer(out);
const s = game.state;

const taken = new Set();
let pending = null;

// each moment is shot a few frames after its trigger, so the effect is actually visible
const SHOTS = [
  ["02-slash", "slash", 4],
  ["03-hit", "hit", 3],
  ["04-nova", "nova", 10],
  ["05-kill", "kill", 8],
];

for (let i = 0; i < 60 * 60; i++) {
  const ev = game.update(dt, bot(s));
  r.consume(ev, s);
  r.draw(s, s.hitStop > 0 ? 0 : dt);

  if (!taken.has("01-arena") && i === 60 * 7) {
    save("01-arena");
    taken.add("01-arena");
  }
  if (!pending)
    for (const [name, type, delay] of SHOTS) {
      if (taken.has(name)) continue;
      if (ev.some((e) => e.type === type)) {
        pending = { name, at: i + delay };
        break;
      }
    }
  if (pending && i >= pending.at) {
    save(pending.name);
    taken.add(pending.name);
    pending = null;
  }
  if (taken.size === 5) break;
}

// the death screen: drop the player and let the overlay come up
s.player.hp = 0;
s.over = true;
for (let i = 0; i < 40; i++) r.draw(s, dt);
save("06-dead");
