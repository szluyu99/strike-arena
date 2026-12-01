// A scripted player, shared by the screenshot and look tests so both see the same run.

import { W } from "../../src/game.js";

export const bot = (s) => {
  const p = s.player;
  const inp = { left: false, right: false, up: false, down: false, attack: false, dash: false, nova: false, jump: false, jumpPressed: false };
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
  inp.nova = s.enemies.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < 78).length >= 2 && p.mana > 40;
  return inp;
};
