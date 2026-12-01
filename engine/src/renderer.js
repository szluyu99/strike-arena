// Rendering. This is the integration layer: it owns one pixelfx frame, feeds it the game state,
// and lets effects draw themselves in the right layer around the characters.
//
// The one rule that matters: `createFx(...).draw(frame, "back")` only draws effects that HAVE a back
// part. Anything without drawBack must be drawn as "front", or it disappears.

import {
  createFrame,
  painterFor,
  createFx,
  composite,
  backdrop,
  Rng,
  hex,
  mix,
  PAL,
} from "../../vendor/pixelfx/src/core/index.js";

import * as swordSlash from "../../vendor/pixelfx/src/fx/melee/sword-slash.js";
import * as hitSpark from "../../vendor/pixelfx/src/fx/impacts/hit-spark.js";
import * as plungeImpact from "../../vendor/pixelfx/src/fx/impacts/ground-slam.js";
import * as bladeArc from "../../vendor/pixelfx/src/fx/melee/double-slash.js";
import * as thrustFx from "../../vendor/pixelfx/src/fx/melee/thrust.js";
import * as uppercutFx from "../../vendor/pixelfx/src/fx/melee/uppercut.js";
import * as spinFx from "../../vendor/pixelfx/src/fx/melee/spin-slash.js";
import * as cleaveFx from "../../vendor/pixelfx/src/fx/melee/heavy-cleave.js";
import * as frostNova from "../../vendor/pixelfx/src/fx/ice/frost-nova.js";
import * as explosion from "../../vendor/pixelfx/src/fx/explosions/small-explosion.js";
import * as critNumber from "../../vendor/pixelfx/src/fx/ui/crit-number.js";
import * as brazier from "../../vendor/pixelfx/src/fx/fire/brazier.js";

import { W, H, FLOOR, HERO_SKINS, WEAPONS } from "./game.js";
import { skeleton } from "../../vendor/pixelfx/src/core/rig.js";
import { drawCreature, CREATURE_TOP } from "./creatures.js";
import { STANCES, fighterPose, fighterPixels, bladeTip, toneMap } from "./animation.js";

const C = {
  ink: hex("#0b0a10"),
  panel: hex("#14111f"),
  edge: hex("#332b52"),
  hp: hex("#d42a30"),
  hpTop: hex("#ff5a50"),
  mp: hex("#3f8cff"),
  mpTop: hex("#7cc8ff"),
  gold: hex("#f0b424"),
  text: hex("#e4e6ec"),
  dim: hex("#868995"),
  hot: hex("#fff3a6"),
};

// Each fighter shades the rig's tones through its own table. Same skeleton, three readable factions.
const TONES = { player: toneMap("hero"), grunt: toneMap("grunt"), brute: toneMap("brute"), wisp: toneMap("wisp"), duelist: toneMap("duelist"), sentinel: toneMap("sentinel") };
const FROZEN = toneMap("wisp");
// ribbon colours for the blade smear: every fighter's swing is skin_colour -> white, so the arc reads as theirs
const RIBBON = {
  player: ["#0e2748", "#1c4a78", "#4d9fd0", "#a8e4ff", "#f2fbff"],
  grunt: ["#221e17", "#4a4232", "#8f8568", "#d8d3bd", "#ffffff"],
  brute: ["#3a120c", "#7a2418", "#c8512c", "#ffb066", "#fff2d0"],
  duelist: ["#351016", "#7d1e2d", "#d94f3d", "#ff9b55", "#fff0c2"],
  sentinel: ["#101b2a", "#29415c", "#527998", "#9fd4df", "#ecffff"],
};

// Per-entity animation memory that the game state doesn't need to carry. Keyed by id; entries age out.
const anim = new Map();
function animOf(id, seed) {
  let a = anim.get(id);
  if (!a) anim.set(id, (a = { phase: seed * 3.7, swing: 0, playing: false, spd: 0 }));
  return a;
}

/** The arena floor comes straight from pixelfx's own "ground" backdrop, the one the effects were tuned against. */
function buildBackdrop() {
  const f = createFrame(W, H);
  f.color.set(backdrop("ground", W, H, FLOOR));
  const p = painterFor(f);
  const r = new Rng(9);

  // two columns framing the arena
  for (const cx of [26, 282]) {
    p.rect(cx - 9, 34, 18, FLOOR - 34, hex("#241f33"));
    p.rect(cx - 9, 34, 2, FLOOR - 34, hex("#37304b"));
    p.rect(cx + 6, 34, 3, FLOOR - 34, hex("#191526"));
    p.rect(cx - 10, 32, 20, 3, hex("#3d3556"));
    p.rect(cx - 10, FLOOR - 4, 20, 4, hex("#1d1929"));
    // mortar lines
    for (let y = 40; y < FLOOR - 6; y += 9) p.rect(cx - 9, y, 18, 1, hex("#1d1829"));
  }

  // a ledge where the floor starts, so characters read as standing on something
  p.rect(0, FLOOR - 2, W, 2, hex("#4a4263"));
  p.rect(0, FLOOR, W, 1, hex("#2b2639"));

  // scattered floor cracks
  for (let i = 0; i < 14; i++) {
    let x = 20 + r.next() * (W - 40);
    let y = FLOOR + 4 + r.next() * 26;
    const len = 3 + (r.next() * 5) | 0;
    for (let j = 0; j < len; j++) {
      p.px(x, y, hex("#1a1626"));
      x += r.next() > 0.5 ? 1 : 0;
      y += r.next() > 0.6 ? 1 : 0;
    }
  }

  // vignette: pull the corners down so the eye stays on the middle
  const out = f.color;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2);
      const dy = (y - H / 2) / (H / 2);
      const d = Math.min(1, Math.hypot(dx, dy * 0.85));
      const k = 1 - Math.pow(d, 2.0) * 0.62;
      const i = y * W + x;
      out[i] = mix(out[i], C.ink, 1 - k);
    }
  return out.slice();
}

export function createRenderer(out) {
  const frame = createFrame(W, H);
  const bg = buildBackdrop();
  const fx = [];
  const floaters = [];
  let waveBannerT = 0;
  let lastWave = 1;
  let hudT = 0;
  let ambient = null;

  // two looping braziers at the edges: this is what meta.loop is for, and they feed the light buffer
  function bootAmbient() {
    ambient = [
      createFx(brazier, { x: -26, y: FLOOR + 30, seed: 3, light: 0.9 }),
      createFx(brazier, { x: W + 26, y: FLOOR + 30, seed: 11, light: 0.9 }),
    ];
  }

  function resetPen(p) {
    p.place(0, 0, false, 0);
    p.fade = 1;
    p.lightK = 1;
    p.layer = "front";
  }

  function spawnFx(mod, o) {
    const inst = createFx(mod, o);
    fx.push({ inst, back: !!mod.drawBack });
    if (fx.length > 38) fx.splice(0, fx.length - 38);
  }

  /** Handles the events the logic emitted this step. */
  function consume(events, state) {
    for (const e of events) {
      switch (e.type) {
        case "slash": {
          // each move has its own blade shape: a crescent, a straight lunge, a rising arc, a full ring, a crashing cleave.
          // Note: these fx carry a stock-character option, but createFx never draws the character itself.
          const pal = state.combo >= 12 ? PAL.gold : state.combo >= 6 ? PAL.fire : undefined;
          const FX = { slash: swordSlash, thrust: thrustFx, uppercut: uppercutFx, finisher: bladeArc, dashcut: thrustFx,
            sweep: spinFx, charged: cleaveFx, airslash: swordSlash, aircross: spinFx, downstrike: null };
          const COLOR = { thrust: PAL.gold, uppercut: PAL.fire, finisher: PAL.neon, dashcut: PAL.electric, sweep: PAL.ice,
            charged: PAL.fire, aircross: PAL.arcane, airslash: PAL.ice };
          const mod = FX[e.variant] ?? swordSlash;
          if (mod) spawnFx(mod, { x: e.x, y: e.y - (e.z ?? 0), flip: e.dir < 0, seed: 2 + (e.step ?? 0),
            ...((pal ?? COLOR[e.variant]) ? { palette: pal ?? COLOR[e.variant] } : {}) });
          if (e.variant === "finisher") spawnFx(swordSlash, { x: e.x, y: e.y, flip: e.dir < 0, seed: 9, palette: PAL.gold });
          break;
        }
        case "hit":
          spawnFx(hitSpark, { x: e.x, y: e.y, flip: e.dir < 0, aiming: e.dir, seed: 4 });
          if (e.crit) spawnFx(critNumber, { x: e.x, y: e.y - 14, text: String(e.dmg), label: "CRIT", seed: 3 });
          else floaters.push({ x: e.x + (Math.random() * 6 - 3), y: e.y - 8, t: 0, life: 0.55, txt: String(e.dmg), crit: false });
          break;
        case "plungeImpact":
          // Keep the landing cue lightweight: the full frost nova is reserved for I.
          spawnFx(plungeImpact, { x: e.x, y: e.y, seed: 5, reach: 60 });
          break;
        case "kill":
          spawnFx(explosion, { x: e.x, y: e.y, seed: (Math.random() * 999) | 0 });
          break;
        case "nova":
          spawnFx(frostNova, { x: e.x, y: e.y, seed: 5 });
          break;
        case "playerHit":
          spawnFx(hitSpark, { x: e.x, y: e.y, seed: 8, palette: PAL.ice });
          break;
        case "gameover":
          for (let i = 0; i < 3; i++) spawnFx(explosion, { x: e.x + (i - 1) * 16, y: e.y, seed: 20 + i });
          break;
      }
    }
  }

  function shadow(p, x, y, r, a) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const n = (dx * dx) / (r * r) + (dy * dy) / 1.6;
        if (n > 1) continue;
        p.dot(x + dx, y + dy, C.ink, a * (1 - n * 0.6));
      }
  }

  function bar(p, x, y, w, h, frac, col, top) {
    p.rect(x - 1, y - 1, w + 2, h + 2, C.ink, 0.85);
    p.rect(x, y, w, h, C.panel);
    const fw = Math.round(w * Math.max(0, Math.min(1, frac)));
    if (fw > 0) {
      p.rect(x, y, fw, h, col);
      p.rect(x, y, fw, 1, top);
    }
  }

  /**
   * Draw a rig figure. `pose` is solved to pixels by the rig (about 2.7ms cold, 0.02ms cached), then the pixels go
   * down in draw order: far limbs, torso, near limbs, weapon. The blade smear sits between the body and the sword,
   * so the arc sweeps around behind the wrist and over the chest instead of pasting on top of the fighter.
   */
  function drawFighter(p, r, x, y, flip, tones, tint = 0, trail = null, dim = 0) {
    const body = [];
    for (let i = 0; i < r.n; i++) {
      let c = tones.get(r.color[i] >>> 0) ?? r.color[i];
      if (tint) c = mix(c, tint, 0.72);
      else if (dim) c = mix(c, C.ink, dim);
      body.push({ x: x + (flip ? -r.xs[i] - 1 : r.xs[i]), y: y + r.ys[i], c });
    }
    const front = (px, py, c) => {
      let x0 = Math.max(0, Math.min(W - 1, px)), y0 = Math.max(0, Math.min(H - 1, py));
      frame.color[y0 * W + x0] = c;
    };
    for (const b of body) if (b.y > r.y0 + 12) front(b.x, b.y, b.c);
    for (const b of body) if (b.y >= r.y0 + 4 && b.y <= r.y0 + 12) front(b.x, b.y, b.c);
    for (const b of body) if (b.y < r.y0 + 4) front(b.x, b.y, b.c);
    // two-handed grip: the far hand wraps onto the near wrist, so the grip reads at 24px tall without an arm line
    if (r.handN && r.handF) {
      const [hx, hy] = r.handN, [gx, gy] = r.handF;
      if (Math.hypot(hx - gx, hy - gy) < 9) {
        for (let i = 0; i < 4; i++) {
          const px = Math.round(x + (flip ? -(gx + i) - 1 : gx + i)), py = Math.round(y + gy + (i === 0 || i === 3 ? -1 : 0));
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          frame.color[py * W + px] = 0xff3a3b44;
        }
      }
    }
    // the blade smear: brightest at the leading edge, cooling along the path, thinning towards the tail
    if (trail) {
      const n = trail.pts.length;
      for (let i = 0; i < n; i++) {
        const q = trail.pts[i], t = (i + 1) / n;
        const c = hex(RIBBON[trail.skin][Math.min(4, Math.round(t * 4.2))]);
        for (let k = -1; k <= 1; k++) {
          const px = Math.round(x + (flip ? -q[0] - 1 : q[0])), py = Math.round(y + q[1] + k * (t > 0.6 ? 1 : 0));
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          frame.color[py * W + px] = c;
        }
      }
    }
  }

  /** Advance one fighter's animation layer from what the game says it's doing. */
  function stepAnim(a, s, info, dt, t) {
    // stride phase comes from distance travelled, so the feet never skate against the floor
    const spd = Math.hypot(info.vx ?? 0, info.vy ?? 0);
    a.spd = spd;
    a.phase = (a.phase ?? 0) + spd * dt * 0.115;
    // Edge-trigger the action clock. The game flag is a duration, not a new attack every frame.
    if (info.attacking && !a.playing) {
      a.playing = true;
      a.swing = 0;
      a.rate = info.rate ?? 4.2;
    }
    if (a.playing) {
      a.swing += dt * (a.rate ?? 4.2);
      if (a.swing >= 1) {
        a.swing = 1;
        a.playing = false;
      }
    }
    return fighterPose(info.stance, {
      spd,
      phase: a.phase,
      dash: info.dash ?? 0,
      jump: info.jump ?? 0,
      land: info.land ?? 0,
      vz: info.vz ?? 0,
      t,
      swing: a.swing,
      attacking: a.playing,
      attackVariant: info.attackVariant,
      hurt: info.hurt ?? 0,
    });
  }

  function drawPlayer(p, s, dt, pm) {
    const pl = s.player;
    if (pl.dead) return;
    const skin = HERO_SKINS[pl.skinId] ?? HERO_SKINS.nova;
    const weapon = WEAPONS[pl.weaponId] ?? WEAPONS.arcblade;
    const skinTone = toneMap(skin.tone);
    const heroStance = { ...STANCES[skin.stance], weapon: weapon.blunt ? "hammer" : "sword", two: weapon.blunt };
    const a = animOf("player", 1);
    // the dash drops after-images: light, not paint, so they brighten the floor instead of muddying it
    for (const tr of s.trails) {
      const k = (tr.t / 0.18) * 0.45;
      if (k <= 0.02) continue;
      const q = fighterPixels(fighterPose(heroStance, { spd: 0, phase: 0, dash: 1, t: 0 }));
      for (let i = 0; i < q.n; i++) {
        const px = Math.round(tr.x) + (tr.facing < 0 ? -q.xs[i] - 1 : q.xs[i]), py = Math.round(tr.y) + q.ys[i];
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const j = py * W + px, d = frame.light[j];
        frame.light[j] = (255 << 24) | (Math.min(255, ((d >>> 16) & 255) + 90 * k) << 16) | (Math.min(255, ((d >>> 8) & 255) + 200 * k) << 8) | Math.min(255, (d & 255) + 255 * k);
      }
    }
    const pose = stepAnim(a, s, {
      stance: heroStance,
      vx: pm?.vx ?? 0,
      vy: pm?.vy ?? 0,
      // an attack is 0.22s of action; the swing clock is 1.0 over its action, mapped to the authored key poses
      attacking: pl.attackT > 0,
      attackVariant: pl.attackVariant,
      rate: 1 / 0.22,
      dash: pl.dashT > 0 ? pl.dashT : 0,
      jump: pl.z > 0 ? pl.z : 0,
      land: pl.landT ?? 0,
      vz: pl.vz ?? 0,
      hurt: pl.hurtT > 0 ? pl.hurtT / 0.7 : 0,
      move: pl.moving,
      facing: pl.facing,
    }, dt, s.t);
    const r = fighterPixels(pose);
    const lift = pl.z ?? 0;
    // blade trail: only while the blade is moving fast; it fades by dropping the tail when the swing ends
    const fast = a.playing && a.swing > 0.25 && a.swing < 0.8;
    if (fast) {
      (a.trail ??= []).push(bladeTip(pose));
      if (a.trail.length > 7) a.trail.shift();
    } else if (a.trail?.length) {
      a.trail.shift();
    }
    const trail = a.trail && a.trail.length > 2 ? { pts: a.trail, skin: "player" } : null;
    shadow(p, Math.round(pl.x), pl.y + 1, pl.dashT > 0 ? 12 : 9, 0.5);
    const hurt = pl.hurtT > 0 && Math.floor(pl.hurtT * 30) % 2 === 0;
    // Anchor both layers to the solved pose; the scarf stays on the neck even during a deep lunge.
    const j = skeleton(pose).joints, face = pl.facing < 0 ? -1 : 1;
    const at = (joint, dx, dy, w, h, c) => p.rect(Math.round(pl.x + face * (j[joint][0] + dx) - (face < 0 ? w : 0)), Math.round(pl.y - lift + j[joint][1] + dy), w, h, c);
    const speed = Math.min(1, a.spd / 80 + (pl.dashT > 0 ? 1 : 0));
    const SX = (lx) => Math.round(pl.x + face * lx), SY = (ly) => Math.round(pl.y - lift + ly);
    // ---- the cape: a long crimson cloak from the shoulders, trailing behind with speed and fluttering.
    // It is drawn before the body, so the body always sits in front of it.
    {
      const top = j.neck, L = skin.id === "aegis" ? 12 : 25, back = 3 + speed * 13 + Math.max(0, pl.vz / 30), rise = speed * 6 + Math.max(0, -pl.vz / 40);
      const left = [], right = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10, wave = Math.sin(s.t * 7 - u * 5) * 1.6 * u * (0.5 + speed);
        const cx = top[0] - 2 - back * Math.pow(u, 1.25), cy = top[1] + 1 + (L - rise) * u + wave;
        const w = 2.5 + 5 * u;
        left.push([SX(cx - w * 0.3), SY(cy - w * 0.15)]);
        right.push([SX(cx + w * 0.7), SY(cy + w * 0.45)]);
      }
      const poly = left.concat(right.reverse());
      p.poly(poly, hex(skin.cape ?? '#5a0f24'));
      // lit inner fold and a gold hem along the bottom edge
      for (let i = 1; i < 10; i++) p.line(left[i][0], left[i][1], left[i + 1][0], left[i + 1][1], hex('#a3203f'));
      p.line(left[10][0], left[10][1], right[0][0], right[0][1], hex('#ffc94a'));
      p.line(left[9][0], left[9][1], left[10][0], left[10][1], hex('#ffc94a'));
    }
    // ---- a soft cyan aura behind him that breathes
    p.glow(SX(j.chest[0]), SY(j.chest[1]), 22, hex(skin.aura ?? '#2bb8ff'), 0.2 + 0.06 * Math.sin(s.t * 3));
    // charging: a pulsing ring of light at the blade grows until the heavy cleave is ready, then flashes gold
    if (pl.chargeT > 0.08) {
      const ready = pl.chargeT >= 0.45, k = Math.min(1, pl.chargeT / 0.45);
      const tip = bladeTip(pose), cx = Math.round(pl.x + face * tip[0]), cy = Math.round(pl.y - lift + tip[1]);
      const rr = ready ? 5 + Math.sin(s.t * 30) * 1.5 : 2 + k * 3;
      p.glow(cx, cy, rr + 4, ready ? hex('#ffd84a') : hex('#7ad6ff'), ready ? 0.9 : 0.5 * k);
      p.ring(cx, cy, rr, 1, ready ? hex('#fff6c4') : hex('#b8e8ff'), ready ? 1 : k);
    }
    drawFighter(p, r, Math.round(pl.x), Math.round(pl.y - lift), face < 0, skinTone, hurt ? hex("#ff9a8a") : 0, trail);
    // ---- rim light: every outline pixel of the hero glows cyan, so he reads as lit while enemies stay flat and dark
    for (let i = 0; i < r.n; i++) {
      if (!r.ink[i]) continue;
      const px = Math.round(pl.x) + (face < 0 ? -r.xs[i] - 1 : r.xs[i]), py = Math.round(pl.y - lift) + r.ys[i];
      if (px >= 0 && py >= 0 && px < W && py < H) p.add(px, py, hex('#3fd8ff'), 0.9);
    }
    // ---- energy blade: a white-hot core along the sword with cyan light around it
    {
      const h = j.handN, sa = pose.sa ?? 0, dx = Math.cos(sa), dy = Math.sin(sa);
      const x0 = SX(h[0] + dx * 4), y0 = SY(h[1] + dy * 4), x1 = SX(h[0] + dx * weapon.length), y1 = SY(h[1] + dy * weapon.length);
      p.glowLine(x0, y0, x1, y1, weapon.blunt ? 6 : 5, hex(weapon.color), a.playing ? 0.8 : 0.5);
      p.line(x0, y0, x1, y1, hex(weapon.core));
      p.dot(x1, y1, hex(weapon.core));
    }
    // ---- spiky white hair swept back, a glowing visor, and a gold clasp holding the cape
    const hairFlow = speed * 2 + Math.sin(s.t * 6) * 0.5;
    at('crown', -3, -2, 4, 2, hex(skin.hair ?? '#f2f8ff'));
    at('crown', -6 - hairFlow, -1, 4, 2, hex('#e4efff'));
    at('crown', -9 - hairFlow, 0, 3, 1, hex('#c6d8f5'));
    at('crown', -7 - hairFlow, 2, 3, 1, hex('#c6d8f5'));
    at('crown', 0, -3, 2, 1, hex('#ffffff'));
    at('head', 0, -1, 4, 1, hex(skin.visor ?? '#7af7ff'));
    p.glow(SX(j.head[0] + 2), SY(j.head[1] - 1), 4, hex(skin.visor ?? '#7af7ff'), 0.45);
    at('neck', -2, 0, 3, 2, hex(skin.accent ?? '#ffd84a'));
    // gold pauldron on the near shoulder and a belt buckle: the hero's signature metal, nothing else wears gold
    at('shoulderN', -2, -2, 5, 2, hex('#ffd84a'));
    at('shoulderN', -2, 0, 5, 1, hex('#c48a28'));
    at('pelvis', -1, -2, 3, 2, hex('#ffd84a'));
    // ---- motes of light drifting up around him
    for (let i = 0; i < 4; i++) {
      const u = (s.t * 0.6 + i * 0.25) % 1, mx = SX(Math.sin(i * 2.4 + s.t) * 10), my = SY(-4 - u * 34);
      p.add(mx, my, hex('#7ae0ff'), 0.6 * Math.sin(u * Math.PI));
    }
    // Costume silhouettes are anchored to bones, not to a particular hand or weapon.
    const piece = (joint, points, color) => p.poly(points.map(([x,y]) => [SX(j[joint][0]+x), SY(j[joint][1]+y)]), hex(color));
    if (skin.id === 'wuxia') {
      // wuxia silhouette: tied topknot, long scholar sleeves and a jade waist sash
      piece('crown', [[-4,-3],[-2,-12],[2,-15],[5,-10],[4,-3]], '#172026');
      piece('chest', [[-8,-8],[8,-8],[11,8],[4,12],[-8,8]], '#24483f');
      at('neck', -7, 1, 14, 2, hex('#d9b66f'));
      at('pelvis', -6, -1, 12, 3, hex('#7cc9b0'));
    } else if (skin.id === 'ronin') {
      piece('crown', [[-16,2],[-2,-8],[3,-7],[14,1],[5,3],[-12,4]], '#685070');
      piece('crown', [[-16,2],[14,0],[12,2],[-13,4]], '#e4c4ae');
      at('head', -3, 0, 8, 3, hex('#33263e'));
      piece('pelvis', [[-5,-4],[4,-3],[9,9],[2,8],[-3,12],[-10,8]], '#775889');
    } else if (skin.id === 'aegis') {
      piece('head', [[-6,-6],[-10,-13],[-9,-4],[-5,1],[4,3],[6,-3],[8,-12],[3,-7]], '#ae792a');
      at('head', -3,-2,8,2,hex('#fff1a9'));
      for(const joint of ['shoulderN','shoulderF']) piece(joint,[[-7,-3],[-4,-7],[4,-6],[8,-2],[6,3],[-7,2]], '#c39141');
    }
    if (lift > 2) {
      const ring = Math.max(3, Math.round(9 - lift * 0.018));
      p.ellipse(Math.round(pl.x), Math.round(pl.y + 1), ring, 1, hex("#536a8c"), 0.28);
    } else if (pl.landT > 0) {
      const u = 1 - pl.landT / 0.16;
      p.ellipse(Math.round(pl.x), Math.round(pl.y + 1), Math.round(8 + u * 12), 1, hex("#b8e8ff"), 0.42 * (1 - u));
    } else if (pl.grounded && pl.jumpT < 0.12) {
      p.ellipse(Math.round(pl.x), Math.round(pl.y + 1), 11, 1, hex("#9bdcff"), Math.max(0, 0.35 - pl.jumpT * 2.5));
    }
  }

  function drawEnemies(p, s, dt) {
    for (const e of s.enemies) {
      const a = animOf("e" + e.id, e.bob);
      // gait advances with how far the creature actually moved; strike is a short burst after the wind-up ends
      a.lastX ??= e.x;
      a.walk = (a.walk ?? e.bob) + Math.abs(e.x - a.lastX) * 0.06;
      a.lastX = e.x;
      const windup = { grunt: 0.3, wisp: 0.22, brute: 0.45, duelist: 0.18, sentinel: 0.55 }[e.kind] ?? 0.3;
      if (a.prevWind > 0 && e.wind <= 0) a.strikeT = 0.18;
      a.prevWind = e.wind;
      a.strikeT = Math.max(0, (a.strikeT ?? 0) - dt);
      const x = Math.round(e.x), y = Math.round(e.y - (e.lift ?? 0));
      shadow(p, x, e.y + 1, e.kind === "brute" ? 12 : e.kind === "duelist" ? 11 : 8, 0.45);
      resetPen(p);
      drawCreature(e.kind, {
        p, x, y, face: e.facing < 0 ? -1 : 1, t: s.t + e.bob, walk: a.walk,
        wind: e.wind > 0 ? 1 - e.wind / windup : 0,
        strike: a.strikeT / 0.18,
        hurt: e.hitFlash > 0 ? e.hitFlash / 0.09 : (e.stun > 0 ? 0.5 : 0),
        air: (e.lift ?? 0) > 0,
        tint: e.hitFlash > 0 ? hex("#ffffff") : e.slow > 0 ? hex("#9bdcff") : 0,
        dim: 0.12, mix, hex,
      });
      const top = CREATURE_TOP[e.kind] ?? 38;
      if (e.hp < e.maxHp) {
        const w = e.kind === "brute" ? 22 : 16;
        bar(p, x - w / 2, y - top - 6, w, 2, e.hp / e.maxHp, C.hp, C.hpTop);
      }
      if (e.wind > 0) p.text("!", x, y - top - 16, hex("#ff5a50"), { font: "big", align: "center", outline: C.ink });
    }
  }

  function drawHud(p, s) {
    const pl = s.player;
    bar(p, 8, 8, 92, 6, pl.hp / pl.maxHp, C.hp, C.hpTop);
    bar(p, 8, 18, 92, 4, pl.mana / pl.maxMana, C.mp, C.mpTop);
    p.text("HP", 104, 9, C.dim);
    p.text("MP", 104, 18, C.dim);

    p.text(String(s.score).padStart(5, "0"), W - 8, 8, C.text, { font: "big", align: "right", shadow: C.ink });
    p.text("WAVE " + s.wave, W - 8, 19, C.dim, { align: "right" });

    if (s.combo > 1) {
      const bump = 1 + Math.min(0.6, s.comboT * 0.12);
      p.text("x" + s.combo, W - 8, 30, s.combo >= 12 ? C.gold : C.hot, { font: "big", scale: bump > 1.2 ? 2 : 1, align: "right", outline: C.ink });
    }

    // cooldown pips
    const cds = [
      { k: "J", t: pl.attackCd, max: 0.34, c: C.text },
      { k: "K", t: pl.dashCd, max: 0.75, c: hex("#7cc8ff") },
      { k: "I", t: pl.novaCd, max: 2.2, c: hex("#9bdcff") },
    ];
    cds.forEach((cd, i) => {
      const x = 8 + i * 18;
      const ready = cd.t <= 0.001;
      p.rect(x, H - 12, 14, 7, C.ink, 0.7);
      p.rect(x, H - 12, Math.round(14 * (1 - cd.t / cd.max)), 7, ready ? cd.c : C.edge, ready ? 0.9 : 0.6);
      p.text(cd.k, x + 7, H - 11, ready ? C.ink : C.dim, { align: "center" });
    });

    if (hudT < 9) {
      p.text("A/D MOVE   W / UP JUMP   J SLASH   K DASH   I NOVA   R RESTART", W / 2, H - 24, C.dim, {
        align: "center",
        a: Math.min(1, (9 - hudT) / 2),
        outline: C.ink,
      });
    }

    if (waveBannerT > 0) {
      const a = Math.min(1, waveBannerT / 0.5);
      p.text("WAVE " + s.wave, W / 2, 40, C.gold, { font: "big", scale: 2, align: "center", outline: C.ink, a });
    }

    if (s.over) {
      p.rect(0, 0, W, H, C.ink, 0.55);
      p.text("GAME OVER", W / 2, 54, C.hp, { font: "big", scale: 3, align: "center", outline: C.ink, shadow: hex("#3a0a14") });
      p.text("SCORE " + s.score, W / 2, 84, C.text, { font: "big", scale: 2, align: "center", outline: C.ink });
      p.text("KILLS " + s.kills + "   WAVE " + s.wave, W / 2, 100, C.dim, { align: "center", outline: C.ink });
      p.text("PRESS R", W / 2, 118, Math.floor(performanceNow() * 2) % 2 ? C.hot : C.dim, { font: "big", align: "center", outline: C.ink });
    }
  }

  const performanceNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  /**
   * One frame: logic already ran, we draw state and advance every live effect.
   * dt here is already hit-stopped by the caller, so a freeze frame really freezes.
   */
  function draw(s, dt, pm) {
    hudT += dt;
    // Prevent pathological effect buildup during long scripted sessions.
    if (fx.length > 24) fx.splice(0, fx.length - 24);
    if (s.wave !== lastWave) {
      lastWave = s.wave;
      waveBannerT = 1.4;
    }
    if (waveBannerT > 0) waveBannerT -= dt;

    frame.color.set(bg);
    frame.light.fill(0);
    const p = painterFor(frame);

    if (!ambient) bootAmbient();
    for (const a of ambient) a.update(dt);

    // 1. whatever lives behind the characters
    for (const a of ambient) a.draw(frame, "back");
    for (const f of fx) if (f.back) {
      resetPen(p);
      f.inst.draw(frame, "back");
    }

    // 2. characters
    resetPen(p);
    drawEnemies(p, s, dt);
    drawPlayer(p, s, dt, pm);

    // 3. whatever lives in front
    resetPen(p);
    for (const a of ambient) a.draw(frame, "front");
    for (const f of fx) {
      resetPen(p);
      f.inst.draw(frame, "front");
    }

    // 4. hud + floats
    resetPen(p);
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.t += dt;
      if (f.t > f.life) {
        floaters.splice(i, 1);
        continue;
      }
      const k = f.t / f.life;
      const y = f.y - k * 12;
      p.text(f.txt, Math.round(f.x), Math.round(y), k > 0.7 ? C.dim : C.hot, { align: "center", outline: C.ink, a: 1 - k * 0.5 });
    }
    drawHud(p, s);

    // 5. advance / reap effects (this happens last so a 0-length frame still shows t=0)
    for (let i = fx.length - 1; i >= 0; i--) {
      fx[i].inst.update(dt);
      if (fx[i].inst.done()) fx.splice(i, 1);
    }

    // 6. flatten to RGBA
    composite(frame, out, null);
    const fl = s.flash;
    if (fl > 0.01) {
      const k = Math.min(0.75, fl * 0.7);
      for (let i = 0; i < out.length; i += 4) {
        out[i] += (255 - out[i]) * k;
        out[i + 1] += (255 - out[i + 1]) * k;
        out[i + 2] += (255 - out[i + 2]) * k;
        out[i + 3] = 255;
      }
    }
    return fx.length + ambient.length;
  }

  return { frame, draw, consume, fx, backdropPixels: bg, get effectCount() { return fx.length + (ambient ? ambient.length : 0); } };
}
