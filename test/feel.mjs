// Control-feel regressions: commitment while swinging, no back-hits, jump height vs enemy height,
// sliding hurt knockback with a short stun.
import assert from "node:assert/strict";
import { createGame } from "../src/game.js";
const dt = 1 / 60;
const fresh = () => { const G = createGame({ seed: 1 }); G.state.enemies.length = 0; G.state.spawnT = 999; return G; };
const dummy = (x, extra = {}) => ({ id: Math.random(), kind: "grunt", x, y: 150, hp: 999, maxHp: 999, speed: 0, damage: 7, facing: -1, cd: 99, wind: 0, kx: 0, slow: 0, hitFlash: 0, bob: 0, dead: false, ...extra });
const out = [];
{ // 1. a slash roots you: holding right during a slash moves only the slash's own step
  const G = fresh(), p = G.state.player, x0 = p.x;
  G.update(dt, { attackPressed: 1, right: true });
  for (let i = 0; i < 10; i++) G.update(dt, { right: true, attackPressed: 0 });
  const moved = p.x - x0; out.push(`slash + hold right: ${moved.toFixed(1)}px`);
  assert.ok(moved <= 11, `slash should root the player (moved ${moved.toFixed(1)})`);
}
{ // 2. turning before the blade connects does not swing the hit behind you
  const G = fresh(), p = G.state.player, s = G.state; p.facing = 1;
  const front = dummy(p.x + 25), back = dummy(p.x - 25); s.enemies.push(front, back);
  G.update(dt, { attackPressed: 1 }); G.update(dt, { left: true, attackPressed: 0 });
  for (let i = 0; i < 12; i++) G.update(dt, { left: true, attackPressed: 0 });
  out.push(`turn mid-slash: front hp ${front.hp}, back hp ${back.hp}`);
  assert.ok(front.hp < 999 && back.hp === 999, "the slash hits the side it started facing");
  assert.equal(p.facing, -1, "but you may turn once the hit has landed");
}
{ // 3. a full jump clears the tallest enemy (iron sentinel, ~42px); a tap is a short hop
  for (const hold of [2, 90]) {
    const G = fresh(), p = G.state.player; let apex = 0, f = 0;
    G.update(dt, { jump: true, jumpPressed: true, attackPressed: 0 });
    while (!p.grounded && f < 300) { G.update(dt, { jump: f < hold, attackPressed: 0 }); apex = Math.max(apex, p.z); f++; }
    out.push(`jump hold ${hold}f: apex ${apex.toFixed(1)}px, airtime ${(f / 60).toFixed(2)}s`);
    if (hold > 10) assert.ok(apex >= 42, `full jump should clear 42px (got ${apex.toFixed(1)})`);
    else assert.ok(apex < 30, `a tap should be a short hop (got ${apex.toFixed(1)})`);
  }
}
{ // 4. getting hit slides you back over several frames and briefly takes control away
  const G = fresh(), p = G.state.player, s = G.state;
  // an enemy right in front, mid wind-up, with its cooldown done: the hit lands when the wind-up ends
  s.enemies.push(dummy(p.x + 12, { cd: 0, wind: 0.05 }));
  let x0 = null, pushed = 0, stunned = false, maxStep = 0, last = p.x;
  for (let i = 0; i < 40; i++) {
    // keep pushing toward the attacker: during the stun that input must do nothing
    G.update(dt, { right: true, attackPressed: 0 });
    if (p.stunT > 0) { if (x0 === null) x0 = last + 0; stunned = true; pushed = Math.max(pushed, x0 - p.x); maxStep = Math.max(maxStep, Math.abs(p.x - last)); }
    last = p.x;
  }
  out.push(`hurt: slid ${pushed.toFixed(1)}px during stun, biggest single-frame step ${maxStep.toFixed(1)}px, stunned ${stunned}`);
  assert.ok(stunned, "being hit stuns briefly");
  assert.ok(pushed > 8, `knockback pushes away from the attacker (${pushed.toFixed(1)}px during stun)`);
  assert.ok(maxStep < 6, `knockback slides, no teleport (biggest step ${maxStep.toFixed(1)}px)`);
}
console.log(out.join("\n") + "\nfeel: all passed");
