// Enemy creatures. The hero is the only humanoid on the field, solved by the pixelfx 3D rig. Every enemy here
// is a different body plan drawn straight in pixels, with its own walk, wind-up, strike, hit reaction and launch
// tumble — so no enemy ever moves like the hero.
//
// draw(p, e, ctx): p is the pixelfx painter (screen space), e the game's enemy, ctx gives
//   x, y      screen position of the creature's feet (already lifted when it's been launched)
//   face      +1 right / -1 left
//   t         time, s
//   walk      distance-driven gait phase
//   wind      0..1, how far into its attack wind-up (1 = about to strike), 0 when not winding up
//   strike    0..1, a short burst right after the wind-up finishes
//   hurt      0..1 flash/recoil
//   air       true while launched
//   tint      0 or a colour to flood the body with (hit flash / frozen)
//   dim       0..1 darkening toward ink
//   mix, hex  colour helpers

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function make(ctx) {
  const { p, x, y, face, tint, dim, mix, hex } = ctx;
  const INK = hex("#0b0a10");
  const col = (c) => {
    let v = typeof c === "number" ? c : hex(c);
    if (tint) return mix(v, tint, 0.7);
    if (dim) v = mix(v, INK, dim);
    return v;
  };
  // local coordinates: lx forward (toward facing), ly up is negative
  const X = (lx) => Math.round(x + face * lx);
  const Y = (ly) => Math.round(y + ly);
  return {
    col,
    X, Y,
    rect(lx, ly, w, h, c) { p.rect(face > 0 ? X(lx) : X(lx + w) + 1, Y(ly), w, h, col(c)); },
    line(ax, ay, bx, by, c) { p.line(X(ax), Y(ay), X(bx), Y(by), col(c)); },
    thick(ax, ay, bx, by, r, c) {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
      for (let i = 0; i <= n; i++) { const u = i / n; p.circle(X(ax + (bx - ax) * u), Y(ay + (by - ay) * u), r, col(c)); }
    },
    disc(lx, ly, r, c) { p.circle(X(lx), Y(ly), r, col(c)); },
    oval(lx, ly, rx, ry, c) { p.ellipse(X(lx), Y(ly), rx, ry, col(c)); },
    poly(pts, c) { p.poly(pts.map(([a, b]) => [X(a), Y(b)]), col(c)); },
    dot(lx, ly, c) { p.dot(X(lx), Y(ly), col(c)); },
    glow(lx, ly, r, c, k) { p.glow(X(lx), Y(ly), r, hex(c), k); },
    light(lx, ly, c, k) { p.add(X(lx), Y(ly), hex(c), k); },
  };
}

// ---- 骷髅兵 Skeleton: hunched, jerky bone gait, rusty club raised high then smashed down
function skeleton(ctx) {
  const d = make(ctx), { walk, wind, strike, hurt, air, t } = ctx;
  const step = Math.floor(walk * 2) % 2; // jerky two-frame gait
  const bob = step ? -1 : 0, lean = 3 - hurt * 6;
  const BONE = "#9c9580", BONE2 = "#6e6858", DARK = "#2e2a24";
  const hipY = -13 + bob, chestY = -24 + bob;
  // legs: bare bones, alternating stiffly
  const lf = step ? 4 : -2, lb = step ? -3 : 3;
  d.line(0, hipY, lf, -1, BONE2); d.line(lf, -1, lf + 2, 0, BONE2);
  d.line(0, hipY, lb, -1, BONE); d.line(lb, -1, lb + 2, 0, BONE);
  // pelvis + spine (a stack of vertebrae), ribs as short bars
  d.rect(-3, hipY - 1, 6, 2, BONE);
  for (let i = 0; i < 5; i++) d.dot(lean * (i / 5), hipY - 2 - i * 2, BONE);
  for (let i = 0; i < 3; i++) d.rect(lean * 0.6 - 3, chestY + 3 + i * 2, 7, 1, i % 2 ? BONE2 : BONE);
  // skull, jaw hanging open when winding up, red eye sockets
  const hx = lean + 2, hy = chestY - 4;
  d.rect(hx - 3, hy - 4, 7, 5, BONE);
  d.rect(hx - 2, hy + 1, 5, 1 + Math.round(wind * 2), BONE2);
  d.dot(hx + 1, hy - 2, "#ff3b2f"); d.dot(hx + 3, hy - 2, "#ff3b2f");
  d.light(hx + 2, hy - 2, "#ff3b2f", 0.6);
  // club arm: hangs low, rises behind the head during the wind-up, slams forward on the strike
  const a = air ? -1.2 : wind > 0 ? -2.6 * wind : strike > 0 ? 0.9 : 0.5 + Math.sin(t * 3) * 0.1;
  const sx = lean + 1, sy = chestY + 2, hx2 = sx + Math.cos(a) * 7, hy2 = sy + Math.sin(a) * 7;
  d.line(sx, sy, hx2, hy2, BONE);
  const cx = hx2 + Math.cos(a) * 8, cy = hy2 + Math.sin(a) * 8;
  d.thick(hx2, hy2, cx, cy, 1, DARK);
  d.disc(cx, cy, 2, "#6b4a2a");
}

// ---- 魂火 Soul flame: a hovering ghost fire with a face; no legs at all. It drifts and flickers, swells
// before it bites and lunges as a fireball.
function soulfire(ctx) {
  const d = make(ctx), { t, wind, strike, hurt, air } = ctx;
  // the flame's base sits on the floor (it burns on the ground, it does not float); only the tongues flicker
  const hover = -1 + Math.sin(t * 4) * 0.6;
  const swell = 1 + wind * 0.5 + strike * 0.3;
  const lunge = strike * 8 - hurt * 5;
  const cx = lunge, cy = hover - 8;
  d.glow(cx, cy, 14 * swell, "#8a5cff", 0.35);
  // tongues of flame licking upward, flickering
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI - Math.PI, fl = Math.sin(t * 13 + i * 2.1) * 2;
    const tx = cx + Math.cos(a) * 3 * swell, ty = cy - 7 * swell - Math.abs(Math.sin(a)) * 3 + fl;
    d.thick(cx + Math.cos(a) * 2, cy - 2, tx, ty, 1, i % 2 ? "#b07cff" : "#7a3cf0");
  }
  d.oval(cx, cy, Math.round(5 * swell), Math.round(6 * swell), "#5a22c8");
  d.oval(cx, cy + 1, Math.round(3 * swell), Math.round(4 * swell), "#c9a6ff");
  // wispy tail trailing behind
  for (let i = 1; i <= 5; i++) d.disc(cx - i * 2.2, cy + 4 + Math.sin(t * 6 + i) * 1.5, Math.max(0, 3 - i * 0.5), "#4a1aa0");
  // face: two white eyes and a mouth that opens on the wind-up
  d.dot(cx + 1, cy - 1, "#ffffff"); d.dot(cx + 3, cy - 1, "#ffffff");
  d.rect(cx + 1, cy + 2, 3, 1 + Math.round(wind * 2), "#1a0838");
  d.light(cx + 2, cy, "#d9c2ff", 0.5);
}

// ---- 影刃狼 Shadow wolf: four legs, long body, low to the ground. Trots, crouches back, then pounces.
function wolf(ctx) {
  const d = make(ctx), { walk, wind, strike, hurt, air, t } = ctx;
  const ph = walk * Math.PI * 2;
  const crouch = wind * 3, pounce = strike;
  const bodyY = -10 + crouch - pounce * 3 + Math.abs(Math.sin(ph)) * -1;
  const reach = pounce * 6 - hurt * 4;
  const FUR = "#3a1820", FUR2 = "#6d2c33", BELLY = "#24101a";
  // legs: diagonal pairs swing together
  const leg = (bx, phase, c) => {
    const sw = air ? 2 : Math.sin(ph + phase) * 3 * (1 - wind);
    d.line(bx + reach * 0.5, bodyY + 2, bx + sw + reach * 0.5, -1, c);
    d.dot(bx + sw + reach * 0.5 + 1, 0, c);
  };
  leg(-6, 0, BELLY); leg(5, Math.PI, BELLY);
  // body: long oval, hackles bristle when it winds up
  d.oval(reach * 0.5, bodyY, 9, 4, FUR);
  d.rect(reach * 0.5 - 7, bodyY - 1, 14, 1, FUR2);
  for (let i = 0; i < 5; i++) d.line(-4 + i * 2 + reach * 0.5, bodyY - 3, -5 + i * 2 + reach * 0.5, bodyY - 5 - Math.round(wind * 2), FUR2);
  leg(-5, Math.PI, FUR); leg(6, 0, FUR);
  // tail swishes
  const tw = Math.sin(t * 7) * 3;
  d.line(reach * 0.5 - 9, bodyY - 1, reach * 0.5 - 14, bodyY - 4 + tw, FUR2);
  // head: pointed snout, ears, glowing amber eye, jaws open on the pounce
  const hx = reach + 10, hy = bodyY - 3 - crouch * 0.3;
  d.poly([[hx - 3, hy - 3], [hx + 6, hy], [hx - 3, hy + 3]], FUR);
  d.poly([[hx - 3, hy - 3], [hx - 1, hy - 7], [hx, hy - 3]], FUR2);
  d.dot(hx, hy - 1, "#ffb03a");
  d.light(hx, hy - 1, "#ffb03a", 0.7);
  if (pounce > 0.1 || wind > 0.6) { d.line(hx + 2, hy + 1, hx + 6, hy + 3, "#ffffff"); d.line(hx + 2, hy - 1, hx + 6, hy - 1, "#ffffff"); }
}

// ---- 石魔 Stone golem: twice the bulk, tiny head sunk into huge shoulders, arms that drag on the ground.
// Raises both fists overhead, then pounds the floor.
function golem(ctx) {
  const d = make(ctx), { walk, wind, strike, hurt, t } = ctx;
  const sway = Math.sin(walk * Math.PI * 2) * 1.5;
  const STONE = "#6e5a4a", STONE2 = "#9a826a", CRACK = "#2a1e18", LAVA = "#ff7a2a";
  const bodyY = -18 + Math.abs(sway) * 0.5 + strike * 3;
  // stumpy legs
  d.rect(-7 + sway, -6, 5, 6, STONE); d.rect(3 - sway, -6, 5, 6, STONE);
  // torso: a big boulder with glowing cracks
  d.oval(sway * 0.5 - hurt * 3, bodyY, 11, 11, STONE);
  d.oval(sway * 0.5 - 3 - hurt * 3, bodyY - 3, 6, 5, STONE2);
  d.line(-3, bodyY - 4, 1, bodyY + 3, CRACK); d.line(1, bodyY + 3, 4, bodyY + 1, CRACK);
  d.light(0, bodyY, LAVA, 0.35 + wind * 0.5);
  d.dot(-1, bodyY, LAVA); d.dot(2, bodyY + 2, LAVA);
  // head: small, sunk between shoulders, two ember eyes
  d.rect(2, bodyY - 14, 7, 5, STONE2);
  d.dot(5, bodyY - 12, LAVA); d.dot(7, bodyY - 12, LAVA);
  // arms: from drag (fists on floor) → raised overhead → slammed down in front
  const raise = wind, slam = strike;
  const fx = 12 - raise * 8 + slam * 4, fy = -3 - raise * 30 + slam * 2;
  d.thick(7, bodyY - 6, fx, fy, 2, STONE);
  d.disc(fx, fy, 4, STONE2);
  d.thick(-6, bodyY - 6, fx - 9, fy + raise * 4, 2, STONE);
  d.disc(fx - 9, fy + raise * 4, 3, STONE);
  if (slam > 0.2) for (let i = 0; i < 4; i++) d.light(fx + i * 4 - 6, -1, LAVA, 0.8 * slam);
}

// ---- 铁甲傀儡 Iron sentinel: a tall boxy automaton behind a tower shield, rocks side to side on one wheel-
// like foot, single cyclops eye. Draws the shield aside and rams it forward.
function sentinel(ctx) {
  const d = make(ctx), { t, wind, strike, hurt, walk } = ctx;
  const rock = Math.sin(walk * Math.PI * 2) * 1.2;
  const IRON = "#4a5562", IRON2 = "#7d8a9a", RIVET = "#c0cad6", EYE = "#ffd23a";
  const bodyX = rock - hurt * 3;
  // wheel foot
  d.disc(bodyX, -3, 3, "#2a3038"); d.dot(bodyX + Math.round(Math.cos(t * 6) * 2), -3 + Math.round(Math.sin(t * 6) * 2), RIVET);
  // tall box body with rivets and a vent
  d.rect(bodyX - 6, -30, 12, 25, IRON);
  d.rect(bodyX - 6, -30, 12, 2, IRON2);
  for (let i = 0; i < 4; i++) d.dot(bodyX - 5 + (i % 2) * 10, -27 + Math.floor(i / 2) * 18, RIVET);
  for (let i = 0; i < 3; i++) d.rect(bodyX - 3, -16 + i * 2, 6, 1, "#20262d");
  // head dome with a single cyclops eye that brightens on the wind-up
  d.oval(bodyX, -33, 5, 4, IRON2);
  d.disc(bodyX + 2, -33, 1, EYE);
  d.light(bodyX + 2, -33, EYE, 0.5 + wind * 0.8);
  // tower shield in front: swings aside on the wind-up, rams forward on the strike
  const sx = bodyX + 8 - wind * 6 + strike * 7, tilt = wind * 3;
  d.poly([[sx, -32 + tilt], [sx + 4, -31 + tilt], [sx + 4, -4], [sx, -3]], IRON2);
  d.line(sx + 1, -30 + tilt, sx + 1, -6, RIVET);
  d.dot(sx + 2, -18, EYE);
}

// ---- 狂战士 (brute kind keeps its name in code) is the stone golem; grunt the skeleton; wisp the soul flame;
// duelist the shadow wolf; sentinel the iron sentinel.
export const CREATURES = { grunt: skeleton, wisp: soulfire, duelist: wolf, brute: golem, sentinel };

export const CREATURE_NAMES = { grunt: "骷髅兵", wisp: "魂火", duelist: "影刃狼", brute: "石魔", sentinel: "铁甲傀儡" };

/** Height above the feet where the creature's health bar and wind-up warning should sit. */
export const CREATURE_TOP = { grunt: 38, wisp: 26, duelist: 24, brute: 40, sentinel: 42 };

export function drawCreature(kind, ctx) {
  (CREATURES[kind] ?? skeleton)(ctx);
}

export { clamp01 };
