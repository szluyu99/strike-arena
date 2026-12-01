// Runs the browser shell (src/main.js) against a fake DOM, so the page's own wiring is tested:
// canvas sizing, the frame loop, key mapping, putImageData. No browser needed.
//   node test/dom.mjs

import { W, H } from "../src/game.js";

let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "  ok  " : "  FAIL"} ${msg}`);
  if (!cond) fails++;
};

let puts = 0;
let lastImage = null;
const ctx = {
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData(img) {
    puts++;
    lastImage = img;
  },
  fillRect() {},
  fillText() {},
  fillStyle: "",
  font: "",
};

const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx };
const handlers = {};
const combatReadout = { textContent: '' };
const pauseBanner = { hidden: true };
globalThis.document = { getElementById: id => id === 'screen' ? canvas : id === 'pause-banner' ? pauseBanner : combatReadout };
globalThis.innerWidth = 1280;
globalThis.innerHeight = 800;
globalThis.addEventListener = (type, fn) => (handlers[type] = fn);

let raf = null;
globalThis.requestAnimationFrame = (cb) => {
  raf = cb;
  return 1;
};

const t0 = performance.now();
let now = t0;
const step = () => {
  const cb = raf;
  raf = null;
  now += 1000 / 60;
  cb(now);
};

const key = (type, code) => handlers[type]?.({ code, repeat: false, preventDefault() {} });

await import("../src/main.js");

console.log("\nbrowser shell (fake DOM):");
ok(canvas.width === W && canvas.height === H, `canvas backing store is native res (${canvas.width}x${canvas.height})`);
ok(canvas.style.width === `${W * Math.floor(Math.min(1280 / W, 792 / H))}px`, `canvas is integer-scaled for the window (${canvas.style.width})`);

for (let i = 0; i < 120; i++) step();
ok(puts === 120, `frame loop blits every frame (${puts} putImageData calls)`);
ok(lastImage && lastImage.data.length === W * H * 4, "the blitted buffer is a full RGBA frame");
const painted = lastImage.data.reduce((n, v, i) => n + (i % 4 === 3 && v > 250 ? 1 : 0), 0);
ok(painted === W * H, `the blitted frame is fully opaque (${painted}/${W * H})`);

// input: hold D and the player should walk right
const arena = globalThis.__arena;
const x0 = arena.game.state.player.x;
key("keydown", "KeyD");
for (let i = 0; i < 30; i++) step();
key("keyup", "KeyD");
ok(arena.game.state.player.x > x0 + 20, `holding D walks the player right (${x0.toFixed(0)} -> ${arena.game.state.player.x.toFixed(0)})`);
ok(arena.game.state.player.facing === 1, "and the sprite faces that way");
const enemyHeights = new Map(arena.game.state.enemies.map((e) => [e.kind, e.y]));
for (let i = 0; i < 30; i++) step();
ok(arena.game.state.enemies.every((e) => e.y === 150), "all baseline enemies spawn and remain on the platform");

// X jump: a short tap should launch a buffered jump and produce real vertical height
const z0 = arena.game.state.player.z;
key("keydown", "KeyX");
step();
key("keyup", "KeyX");
for (let i = 0; i < 8; i++) step();
ok(arena.game.state.player.z > z0 + 8, `X launches a jump (${z0.toFixed(1)} -> ${arena.game.state.player.z.toFixed(1)} height)`);
for (let i = 0; i < 30; i++) step();
ok(arena.game.state.player.grounded && arena.game.state.player.z === 0, "jump descends and lands back on the floor");

// restart before combat input so the long movement/jump check cannot leave the player dead
key("keydown", "KeyR");
// attack key spawns effects
const fx0 = arena.renderer.fx.length;
key("keydown", "KeyJ");
for (let i = 0; i < 3; i++) step();
key("keyup", "KeyJ");
ok(arena.renderer.fx.length > fx0, `J spawns a slash (${fx0} -> ${arena.renderer.fx.length} live effects)`);

// Four discrete key presses including taps released between animation frames.
key('keydown', 'KeyR');
const taps = [], p = arena.game.state.player;
let seq = p.attackSeq;
for (let i = 0; i < 105; i++) {
  if ([0, 9, 18, 29].includes(i)) { key('keydown', 'KeyJ'); key('keyup', 'KeyJ'); }
  step();
  if (seq !== p.attackSeq) { seq = p.attackSeq; taps.push(p.attackVariant); }
}
ok(taps.join(',') === 'slash,thrust,uppercut,finisher', `four short J taps: ${taps.join(' → ')}`);
ok(combatReadout.textContent.includes('4 / 4') && combatReadout.textContent.includes('终结斩'), 'the finisher is named in the visible move readout');
key('keydown', 'KeyP'); step(); ok(pauseBanner.hidden === false, 'P pauses with a visible pause banner'); key('keydown', 'KeyP'); step(); ok(pauseBanner.hidden === true, 'P resumes and hides the pause banner');
key('keydown', 'KeyR');
key('keydown', 'KeyW'); for (let i=0; i<10; i++) step(); key('keyup', 'KeyW');
key('keydown', 'KeyS'); key('keydown', 'KeyJ'); key('keyup', 'KeyJ'); step(); key('keyup', 'KeyS');
const diver = arena.game.state.player;
ok(diver.attackVariant === 'downstrike' && diver.vz < 0, 'mid-rise J reverses velocity for plunge');
for (let i=0; i<60; i++) step();
ok(diver.grounded && diver.z === 0, 'plunge ends on platform');
key('keydown','KeyR'); key('keydown','KeyK'); key('keyup','KeyK'); step();
key('keydown','KeyJ'); key('keyup','KeyJ'); step();
ok(arena.game.state.player.attackVariant === 'dashcut', 'K tap into J starts dashcut');

// The browser demo uses the full injected roster, not just the engine test pack.
for (const [code, id] of [['Digit2','ronin'],['Digit3','aegis'],['Digit7','wuxia'],['Digit0','nova']]) {
  key('keydown', code); step(); ok(arena.game.state.player.skinId === id, `demo equips ${id}`);
}

// R restarts
arena.game.state.score = 500;
key("keydown", "KeyR");
ok(arena.game.state.score === 0, "R restarts the run");

console.log(fails ? `\n${fails} check(s) FAILED\n` : "\nall checks passed\n");
process.exit(fails ? 1 : 0);
