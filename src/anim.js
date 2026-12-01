// Animation for the fighters. Everything here produces a *pose* for pixelfx's 3D rig: a handful of numbers saying where
// the hands and feet are and how the body carries itself. The rig solves the joints with IK and shades the pixels, so a
// deeper crouch, a turned chest or a blade lagging behind the wrist all cost nothing extra.
//
// Two layers, mixed each frame:
//   locomotion  procedural walk / run / idle / dash — feet planted on the floor, hips dropping over the planted leg
//   combat      authored key poses (guard, wind-up, cut, follow-through, stagger) on a swing clock
//
// Poses are quantised to what the rig's cache rounds to (1° / 0.25px), so a walk cycle at 60fps lands on ~30 cached
// renders instead of 60 near-duplicates. A cold pose render is ~2.7ms; a cached one is ~0.02ms.

import { posed, STAND } from "../vendor/pixelfx/src/core/rig.js";
import { hex } from "../vendor/pixelfx/src/core/color.js";
import { DUMMY_PAL } from "../vendor/pixelfx/src/core/actor.js";

const TAU = Math.PI * 2;

// ---- quantisation, so the rig's pose cache does the work
const q4 = (v) => Math.round(v * 4) / 4;
const qf = (v) => Math.round(v * 57.3) / 57.3;
const ANGLE = new Set(["sa", "sb", "yaw", "turn", "twist"]);
function quantise(p) {
  const o = {};
  for (const k in p) {
    const v = p[k];
    if (v === undefined) continue;
    o[k] = typeof v === "number" ? (ANGLE.has(k) ? qf(v) : q4(v)) : v;
  }
  return o;
}

const lerp = (a, b, u) => a + (b - a) * u;
/** Blend b into a by weight w; numeric fields interpolate, the rest switch at the halfway mark. */
function blend(a, b, w) {
  if (w <= 0) return { ...a };
  if (w >= 1) return { ...b };
  const o = { ...a };
  for (const k in b) {
    const vb = b[k];
    if (vb === undefined) continue;
    if (typeof vb === "number") o[k] = lerp(typeof a[k] === "number" ? a[k] : (STAND[k] ?? 0), vb, w);
    else if (w >= 0.5) o[k] = vb;
  }
  return o;
}
const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const easeIn = (u) => u * u * u;

// ---- stances. Facing right, three-quarters towards us: near hand forward is fx > 0, far hand forward likewise bx > 0.
// Feet: ffx/fbx are along the ground, ffy/fby are how high the foot is (negative is up, -4 is planted).
const FEET = { ffx: 8, ffy: -4, fbx: -8, fby: -4 };
const stance = (o) => ({ ...STAND, ...FEET, ...o });

export const WEAPONS = {
  arcblade: { id: "arcblade", name: "星弧刃", color: "#7af7ff", core: "#eaffff", length: 28, glow: 0.85 },
  moonblade: { id: "moonblade", name: "月蚀刃", color: "#d39bff", core: "#fff1ff", length: 31, glow: 0.78 },
  sunhammer: { id: "sunhammer", name: "曜金锤", color: "#ffd84a", core: "#fff8c2", length: 22, glow: 0.72, blunt: true },
};

export const AVATARS = {
  nova: { id: "nova", name: "星辉剑士", tone: "hero", weapon: "arcblade", cape: "#5a0f24", aura: "#2bb8ff", hair: "#f2f8ff", visor: "#7af7ff", accent: "#ffd84a", pose: { lean: 0, crouch: 0 } },
  ronin: { id: "ronin", name: "月影浪客", tone: "ronin", weapon: "moonblade", cape: "#24164d", aura: "#a56cff", hair: "#c9b7ff", visor: "#d39bff", accent: "#e6c2ff", pose: { lean: -4, crouch: 2 } },
  aegis: { id: "aegis", name: "曜金守卫", tone: "aegis", weapon: "sunhammer", cape: "#62430b", aura: "#ffb52e", hair: "#ffe8a3", visor: "#ffd84a", accent: "#fff0a0", pose: { lean: 3, crouch: 4 } },
};

export const STANCES = {
  duelist: {
    weapon: "sword",
    options: { armsFront: true },
    guard: stance({ crouch: 3, lean: 8, fx: 14, fy: -22, sa: -0.55, bx: 4, by: -20, bz: 5.5, ffx: 8, fbx: -8, turn: -0.7 }),
    ready: stance({ crouch: 2, lean: 6, fx: 12, fy: -21, sa: -0.65, bx: 5, by: -20, bz: 5.5, ffx: 7, fbx: -7 }),
    windup: stance({ crouch: 5, lean: -8, fx: -10, fy: -29, sa: -2.7, bx: 8, by: -23, bz: 5.5, ffx: 9, fbx: -9, turn: -1.1 }),
    cut: stance({ crouch: 4, lean: 10, fx: 19, fy: -27, sa: -1.0, bx: -5, by: -23, bz: 5.5, ffx: 12, fbx: -10, turn: -0.55 }),
    follow: stance({ crouch: 7, lean: 12, fx: 21, fy: -14, sa: 0.85, bx: -8, by: -21, bz: 5.5, ffx: 14, fbx: -12, turn: -0.45 }),
    recover: stance({ crouch: 4, lean: 6, fx: 15, fy: -21, sa: -0.25, bx: 2, by: -21, bz: 5.5, ffx: 10, fbx: -9, turn: -0.65 }),
    stagger: stance({ crouch: 5, lean: -10, fx: -7, fy: -25, sa: -1.7, bx: -2, by: -21, bz: 5.2, ffx: 6, fbx: -12, turn: -1.4 }),
    dash: stance({ crouch: 7, lean: 18, fx: 12, fy: -19, sa: 0.45, bx: 6, by: -18, bz: 5.2, ffx: 12, fbx: -13, turn: -1.0 }),
  },
  sentinel: {
    weapon: "greatsword", two: true,
    guard: stance({ crouch: 8, lean: 1, fx: 10, fy: -20, sa: 0.15, bx: 1, by: -22, bz: 3, ffx: 10, fbx: -10, turn: -0.8 }),
    ready: stance({ crouch: 7, lean: 0, fx: 8, fy: -20, sa: 0.1, bx: 3, by: -22, bz: 3, ffx: 8, fbx: -8 }),
    windup: stance({ crouch: 5, lean: -6, fx: 1, fy: -35, sa: -2.1, bx: 7, by: -29, bz: 3, ffx: 8, fbx: -10, turn: -1.05 }),
    cut: stance({ crouch: 8, lean: 6, fx: 14, fy: -24, sa: -0.9, bx: -4, by: -24, bz: 3, ffx: 12, fbx: -12, turn: -0.6 }),
    follow: stance({ crouch: 11, lean: 8, fx: 18, fy: -12, sa: 0.8, bx: -8, by: -22, bz: 3, ffx: 15, fbx: -13, turn: -0.5 }),
    recover: stance({ crouch: 8, lean: 2, fx: 13, fy: -20, sa: 0.15, bx: 0, by: -23, bz: 3, ffx: 12, fbx: -11, turn: -0.75 }),
    stagger: stance({ crouch: 8, lean: -4, fx: -3, fy: -24, sa: -1.2, bx: -5, by: -19, bz: 2.2, ffx: 7, fbx: -13, turn: -1.35 }),
    dash: stance({ crouch: 10, lean: 10, fx: 11, fy: -18, sa: 0.4, bx: 6, by: -18, bz: 3, ffx: 13, fbx: -14, turn: -1.0 }),
  },
  hero: {
    weapon: "sword",
    options: { armsFront: true },
    guard: stance({ crouch: 4, lean: 3, fx: 12, fy: -23, sa: -0.25, bx: 4, by: -21, bz: 5.8, ffx: 9, fbx: -9, turn: -0.95 }),
    ready: stance({ crouch: 3, lean: 2, fx: 9, fy: -22, sa: -0.35, bx: 6, by: -21, bz: 5.8, ffx: 7, fbx: -7 }),
    windup: stance({ crouch: 6, lean: -5, fx: -8, fy: -31, sa: -2.5, bx: 9, by: -25, bz: 5.8, ffx: 9, fbx: -9, turn: -1.25, twist: 3 }),
    cut: stance({ crouch: 5, lean: 6, fx: 16, fy: -29, sa: -1.35, bx: -6, by: -24, bz: 5.8, ffx: 12, fbx: -11, turn: -0.75 }),
    follow: stance({ crouch: 8, lean: 8, fx: 18, fy: -15, sa: 0.7, bx: -9, by: -23, bz: 5.8, ffx: 14, fbx: -12, turn: -0.7, toeB: true }),
    recover: stance({ crouch: 5, lean: 3, fx: 14, fy: -22, sa: -0.1, bx: 2, by: -22, bz: 5.8, ffx: 11, fbx: -10, turn: -0.85 }),
    stagger: stance({ crouch: 5, lean: -7, fx: -5, fy: -26, sa: -1.6, bx: -2, by: -21, bz: 5.2, ffx: 6, fbx: -12, turn: -1.5, hy: 1 }),
    dash: stance({ crouch: 8, lean: 14, fx: 11, fy: -20, sa: 0.5, bx: 7, by: -19, bz: 5.5, ffx: 12, fbx: -13, turn: -1.15 }),
  },
  brute: {
    weapon: "greatsword",
    two: true,
    guard: stance({ crouch: 6, lean: 5, fx: 13, fy: -21, sa: 0.35, bx: 2, by: -23, bz: 3.5, ffx: 10, fbx: -10, turn: -0.9 }),
    ready: stance({ crouch: 4, lean: 3, fx: 10, fy: -21, sa: 0.25, bx: 5, by: -22, bz: 3, ffx: 8, fbx: -8 }),
    windup: stance({ crouch: 3, lean: -9, fx: 2, fy: -37, sa: -2.3, bx: 8, by: -29, bz: 3, ffx: 8, fbx: -10, toeB: true, turn: -1.2, twist: 2 }),
    cut: stance({ crouch: 6, lean: 9, fx: 15, fy: -25, sa: -1.1, bx: -4, by: -25, bz: 3.5, ffx: 12, fbx: -12, turn: -0.7 }),
    follow: stance({ crouch: 10, lean: 11, fx: 19, fy: -13, sa: 0.85, bx: -8, by: -23, bz: 3, ffx: 15, fbx: -13, turn: -0.6, toeB: true }),
    recover: stance({ crouch: 7, lean: 5, fx: 15, fy: -20, sa: 0.3, bx: 0, by: -23, bz: 3.2, ffx: 12, fbx: -11, turn: -0.8 }),
    stagger: stance({ crouch: 6, lean: -5, fx: -4, fy: -25, sa: -1.4, bx: -6, by: -19, bz: 2.2, ffx: 7, fbx: -13, turn: -1.5, hy: 1 }),
    dash: stance({ crouch: 9, lean: 15, fx: 12, fy: -19, sa: 0.5, bx: 6, by: -18, bz: 3, ffx: 13, fbx: -14, turn: -1.15 }),
  },
};

/**
 * Walk / idle / dash, all procedural.
 *   s.spd    ground speed, px per second
 *   s.phase  stride phase in radians, accumulated by the game from distance travelled
 *   s.dash   seconds of dash left
 */
function locomotion(S, s) {
  const spd = s.spd ?? 0;
  const run = Math.min(1, spd / 94);
  if ((s.dash ?? 0) > 0) {
    const d = Math.min(1, (s.dash ?? 0) / 0.14);
    return { ...S.dash, crouch: S.dash.crouch + d * 1.5, lean: S.dash.lean + (1 - d) * 4, toeF: true };
  }
  if ((s.land ?? 0) > 0) {
    const u = Math.max(0, Math.min(1, (s.land ?? 0) / 0.16));
    return {
      ...S.guard,
      crouch: S.guard.crouch + (1 - u) * 7,
      lean: S.guard.lean + (1 - u) * 4,
      fx: S.guard.fx + (1 - u) * 2,
      fy: S.guard.fy + (1 - u) * 3,
      ffy: -4 + (1 - u) * 2,
      fby: -4 + (1 - u) * 2,
      toeF: true,
      toeB: true,
    };
  }
  if ((s.jump ?? 0) > 0) {
    const vz = s.vz ?? 0;
    const rising = Math.max(-1, Math.min(1, vz / 158));
    return {
      ...S.guard,
      crouch: S.guard.crouch + 3.5 + Math.max(0, rising) * 2,
      lean: S.guard.lean + 5 - rising * 4,
      fx: S.guard.fx + 2 - rising * 2,
      fy: S.guard.fy - 2 - rising * 3,
      bx: S.guard.bx - 2,
      by: S.guard.by - 3,
      ffx: S.guard.ffx - 1,
      ffy: -8 - Math.max(0, rising) * 4,
      fbx: S.guard.fbx + 1,
      fby: -9 - Math.max(0, rising) * 3,
      toeF: true,
      toeB: true,
      hy: -rising * 0.7,
    };
  }
  const ph = s.phase ?? 0;
  // one full cycle covers two steps; the stride widens with speed so the feet keep up with the body
  const stride = 3.2 + run * 3.4;
  const lift = 3.5 + run * 3;
  const swN = Math.sin(ph), swF = Math.sin(ph + Math.PI);
  const dip = Math.abs(Math.sin(ph)) * 1.5 * run;
  const bob = Math.sin(ph * 2) * 1.1 * run;
  const base = S.guard;
  const p = {
    ...base,
    crouch: base.crouch + dip - bob * 0.4,
    lean: base.lean - run * 3.5,
    fx: base.fx - run * 1.5,
    fy: base.fy - run * 1.4,
    sa: base.sa - run * 0.1,
    bx: base.bx + swF * (1.6 + run * 3.4),
    by: base.by + Math.abs(swF) * (0.6 + run * 2.2),
    ffx: base.ffx + swN * stride,
    fbx: base.fbx + swF * stride,
    ffy: -4 - Math.max(0, Math.cos(ph)) * lift * run,
    fby: -4 - Math.max(0, Math.cos(ph + Math.PI)) * lift * run,
  };
  if (run > 0.35) {
    if (Math.max(0, Math.cos(ph)) > 0.55) p.toeF = true;
    if (Math.max(0, Math.cos(ph + Math.PI)) > 0.55) p.toeB = true;
  }
  // standing: breathe. Chest lifts, blade tip drifts, weight shifts from foot to foot.
  if (run < 0.06) {
    const t = s.t ?? 0, br = Math.sin(t * 1.9);
    p.crouch = base.crouch + br * 0.5;
    p.fy = base.fy + br * 0.4;
    p.by = base.by + br * 0.3;
    p.sa = base.sa + Math.sin(t * 0.85) * 0.045;
    p.lean = base.lean + Math.sin(t * 0.6) * 0.5;
    p.ffx = base.ffx + Math.sin(t * 0.7) * 0.6;
    p.fbx = base.fbx + Math.sin(t * 0.7) * 0.4;
  }
  return p;
}

/**
 * The combat layer, on a swing clock w = 0..1: ready, wind up, cut, follow through, recover, back to ready.
 * `lead` lets the blade get ahead of the body by a couple of degrees, which is what makes a swing read as weight.
 */
function combat(S, w, hurt, variant = "slash") {
  let p;
  // Hero-only variants reuse the authored sword poses with distinct attack silhouettes.
  if (variant === "sweep") {
    // Low spinning sweep: drop into a deep crouch, blade skims the floor behind then in front.
    const u = Math.max(0, Math.min(1, w));
    const A = { ...S.windup, crouch: 12, lean: 6, fx: -12, fy: -12, sa: 2.9, ffx: 14, fbx: -14 };
    p = u < 0.3 ? blend(S.ready, A, easeOut(u / 0.3)) : blend(A, { ...S.follow, crouch: 13, lean: 10, fx: 20, fy: -9, sa: 0.15, ffx: 15, fbx: -15, toeB: true }, easeOut((u - 0.3) / 0.7));
  } else if (variant === "charged") {
    // Charged cleave: blade overhead, then a full-body chop that drives the hips through.
    const u = Math.max(0, Math.min(1, w));
    const A = { ...S.windup, crouch: 2, lean: -14, fx: -2, fy: -40, sa: -1.7, bx: 2, by: -36, toeF: true };
    p = u < 0.32 ? blend(S.ready, A, easeOut(u / 0.32)) : blend(A, { ...S.follow, crouch: 12, lean: 26, fx: 22, fy: -8, sa: 1.25, ffx: 16, fbx: -14, toeB: true }, easeIn((u - 0.32) / 0.68));
  } else if (variant === "airslash") {
    // Aerial horizontal cut, knees tucked.
    const u = Math.max(0, Math.min(1, w));
    p = blend({ ...S.windup, crouch: 6, fx: -6, fy: -30, sa: -2.2, ffy: -10, fby: -12, ffx: 4, fbx: -4 }, { ...S.cut, crouch: 6, fx: 20, fy: -24, sa: -0.2, lean: 10, ffy: -10, fby: -12, ffx: 6, fbx: -6 }, easeOut(u));
  } else if (variant === "aircross") {
    // Aerial spinning cut: the whole body turns a full circle, blade sweeping round with it.
    const u = Math.max(0, Math.min(1, w));
    p = blend({ ...S.cut, crouch: 7, fx: 14, fy: -28, sa: -1.4, ffy: -11, fby: -11 }, { ...S.follow, crouch: 7, fx: 18, fy: -16, sa: 1.6, lean: 14, ffy: -11, fby: -11 }, easeInOut(u));
    p.yaw = easeInOut(u) * Math.PI * 2;
  } else if (variant === "thrust") {
    // Straight lunge: body low and blade level, then a long recovery pull-back.
    const u = Math.max(0, Math.min(1, w));
    p = u < 0.34 ? blend(S.ready, { ...S.windup, crouch: S.windup.crouch + 2, fx: S.windup.fx - 10, fy: S.windup.fy + 2, sa: -0.05, lean: -14 }, easeOut(u / 0.34)) : blend({ ...S.windup, fx: S.windup.fx - 10, sa: -0.05 }, { ...S.follow, fx: S.follow.fx + 18, fy: S.follow.fy - 3, sa: -0.18, lean: 30, crouch: S.follow.crouch - 3 }, easeOut((u - 0.34) / 0.66));
  } else if (variant === "uppercut") {
    const u = Math.max(0, Math.min(1, w));
    p = u < 0.42 ? blend(S.ready, { ...S.windup, crouch: S.windup.crouch + 3, fy: S.windup.fy + 4, sa: -2.9 }, easeOut(u / 0.42)) : blend({ ...S.windup, crouch: S.windup.crouch + 3 }, { ...S.cut, fy: S.cut.fy - 7, sa: -0.35, lean: S.cut.lean + 5 }, easeOut((u - 0.42) / 0.58));
  } else if (variant === "downstrike") {
    const u = Math.max(0, Math.min(1, w));
    p = u < 0.38 ? blend(S.ready, { ...S.windup, fy: S.windup.fy - 6, sa: -1.8, lean: -12 }, easeOut(u / 0.38)) : blend({ ...S.windup, fy: S.windup.fy - 6 }, { ...S.follow, fy: S.follow.fy + 5, sa: 1.35, lean: 16, toeF: true }, easeOut((u - 0.38) / 0.62));
  } else if (variant === "finisher") {
    // Full-body overhead finisher: deep squat, high blade, explosive follow-through.
    const u = Math.max(0, Math.min(1, w));
    p = u < 0.5 ? blend(S.ready, { ...S.windup, crouch: S.windup.crouch + 7, fy: S.windup.fy - 11, sa: -2.2, lean: -18, toeB: true }, easeOut(u / 0.5)) : blend({ ...S.windup, crouch: S.windup.crouch + 7, fy: S.windup.fy - 11 }, { ...S.follow, crouch: S.follow.crouch + 3, fy: S.follow.fy + 8, sa: 1.5, lean: 24, toeF: true }, easeOut((u - 0.5) / 0.5));
  } else if (variant === "dashcut") {
    // Horizontal dash-cut: forward lean and extended arm distinguish it from the chain swings.
    const u = Math.max(0, Math.min(1, w));
    p = u < 0.28 ? blend(S.ready, { ...S.dash, fx: S.dash.fx + 8, fy: S.dash.fy - 2, sa: -0.55, lean: 28 }, easeOut(u / 0.28)) : blend({ ...S.dash, fx: S.dash.fx + 8 }, { ...S.cut, fx: S.cut.fx + 6, sa: 0.65, lean: 18 }, easeOut((u - 0.28) / 0.72));
  }
  // steps are fractions of the *action*, not the whole swing, so the blade can be in flight while the swing clock is
  // still low; the renderer maps action time onto this clock
  if (p) {}
  else if (w < 0.3) p = blend(S.ready, S.windup, easeOut(w / 0.3));
  else if (w < 0.62) p = blend(S.windup, S.cut, easeIn((w - 0.3) / 0.32));
  else if (w < 0.7) p = blend(S.cut, S.follow, easeIn((w - 0.62) / 0.08));
  else if (w < 0.86) p = blend(S.follow, S.recover, easeInOut((w - 0.7) / 0.16));
  else p = blend(S.recover, S.ready, easeInOut((w - 0.86) / 0.14));
  p.turn = (p.turn ?? 0) + Math.sin(w * TAU) * 0.05;
  if (hurt > 0) p = blend(p, { ...S.stagger, lean: S.stagger.lean - Math.sin(Math.min(1, hurt) * Math.PI) * 2.5 }, Math.min(1, hurt));
  return p;
}

/**
 * One frame of a fighter, as a quantised pose ready for rig.js.
 *   S   STANCES.hero / STANCES.brute
 *   s   { spd, phase, dash, jump, land, vz, t, swing, attacking, hurt }
 */
export function fighterPose(S, s) {
  const loco = locomotion(S, s);
  const action = combat(S, s.swing ?? 0, s.hurt ?? 0, s.attackVariant ?? "slash");
  const pose = s.attacking ? blend(loco, action, 0.9) : loco;
  if (s.attacking && !["airslash", "aircross", "sweep", "charged"].includes(s.attackVariant)) {
    // Keep the feet and root carried by locomotion: the upper body can wind up without popping the planted legs.
    pose.ffx = loco.ffx;
    pose.fbx = loco.fbx;
    pose.ffy = loco.ffy;
    pose.fby = loco.fby;
  }
  // what he's holding belongs to the stance, not to a pose: it rides every frame
  pose.weapon = S.weapon;
  // the blade fills in: it is in its owner's hand for the whole swing, at the stance's base angle
  if (pose.sa === undefined) pose.sa = S.guard.sa;
  if (S.two) pose.two = true;
  if (S.options) Object.assign(pose, S.options);
  // the authored strike poses carry their own x, a lunge; the renderer adds it
  if (s.attacking) pose.x = (pose.x ?? 0) * 1;
  return quantise(pose);
}

/** Where the blade tip is, in the pose's own space: the fist plus the blade's angle times its length. */
export function bladeTip(pose, len = 26) {
  const sa = pose.sa ?? 0, hx = pose.fx ?? 0, hy = pose.fy ?? -20;
  return [hx + Math.cos(sa) * len, hy + Math.sin(sa) * len];
}

/** The pixels of a pose: { n, xs, ys, color, src, ink, x0, y0, x1, y1 }, feet at the origin, y down. */
export function fighterPixels(pose) {
  return posed(pose);
}

// ---- palettes. The rig shades in DUMMY_PAL's greys; each fighter gets its own table for the same tone keys.
export const TONES = {
  hero: { k: "#05060c", J: "#0e1630", A: "#bfe6ff", B: "#5f8fd6", C: "#34539a", D: "#1f3166", E: "#ffd35a", F: "#c48a28", G: "#7a5418", m: "#7af7ff" },
  ronin: { k: "#090611", J: "#1c1238", A: "#e8dcff", B: "#ad8ce6", C: "#704bb0", D: "#422a76", E: "#d39bff", F: "#8050bd", G: "#4a2a76", m: "#d39bff" },
  aegis: { k: "#100b05", J: "#30200b", A: "#fff0b0", B: "#d6a83e", C: "#926b1c", D: "#59400f", E: "#ffd84a", F: "#c1861e", G: "#754d0e", m: "#ffd84a" },
  grunt: { k: "#0f0e12", J: "#24242a", A: "#d9dccc", B: "#a9ad9a", C: "#7d8270", D: "#565b4c", E: "#6b5a44", F: "#4e412f", G: "#352d20", m: "#ff5a50" },
  brute: { k: "#120c0a", J: "#33201c", A: "#e8c8a6", B: "#bc9070", C: "#8c6a52", D: "#5e4838", E: "#7a4a2a", F: "#5a341c", G: "#3c2212", m: "#ffb03a" },
  // Duelists read as quick, rust-red raiders rather than falling back to the hero palette.
  duelist: { k: "#160b0b", J: "#3a1718", A: "#f0c0ad", B: "#c98270", C: "#9a5548", D: "#6d3833", E: "#8b4a2f", F: "#663323", G: "#431f1b", m: "#ff7657" },
  // Sentinels are heavy dark iron; the cool edge highlight keeps their silhouette readable.
  sentinel: { k: "#080b10", J: "#1b222b", A: "#cbd3dc", B: "#8f9aa8", C: "#66717f", D: "#454e5a", E: "#58616b", F: "#343c45", G: "#20262d", m: "#9bb7d1" },
  wisp: { k: "#120a1e", J: "#2a2140", A: "#e2d4ff", B: "#b0a0e0", C: "#8070b0", D: "#584880", E: "#4a3a70", F: "#342a52", G: "#221a38", m: "#7ad6ff" },
};

/** Color lookup for one fighter's tones, keyed by the rig's own tone colours. */
export function toneMap(name) {
  const t = TONES[name] ?? TONES.hero, m = new Map();
  for (const k in DUMMY_PAL) m.set(hex(DUMMY_PAL[k]), hex(t[k] ?? DUMMY_PAL[k]));
  return m;
}
