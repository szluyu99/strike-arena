// Browser shell: canvas, input, the frame loop. Nothing game-specific lives here.

import { createSideScrollerEngine } from "../engine/src/index.js";
import { ARENA_CONTENT } from "./content.js";
import { W, H, HERO_SKINS, WEAPONS } from "./content.js";
import { createRenderer } from "./render.js";

const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d", { alpha: false });
canvas.width = W;
canvas.height = H;
const image = ctx.createImageData(W, H);
const out = image.data;

const runtime = createSideScrollerEngine({ seed: 1337, content: ARENA_CONTENT });
const game = runtime.game;
let loadoutReadout = "星辉剑士 · 星弧刃";
const renderer = createRenderer(out);

const combatReadout = document.getElementById('combat-readout');
const pauseBanner = document.getElementById('pause-banner');
let paused = false;
const moveNames = {slash:'横斩',thrust:'突刺',uppercut:'上挑·挑空',finisher:'终结斩',dashcut:'冲刺突袭',downstrike:'空中下劈',sweep:'扫堂斩',charged:'蓄力重斩',airslash:'空斩 1',aircross:'回旋空斩 2'};
const keys = new Set();
let attackPresses = 0, dashPress = false;
const input = { left: false, right: false, up: false, down: false, attack: false, attackPressed: 0, dash: false, nova: false, jump: false, jumpPressed: false };
let debug = false;
let started = performance.now();

const MAP = {
  KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right",
  KeyW: "jump", ArrowUp: "jump",
  KeyS: "down", ArrowDown: "down",
  KeyJ: "attack",
  KeyK: "dash", ShiftLeft: "dash", ShiftRight: "dash",
  KeyI: "nova", Digit1: "nova",
  KeyX: "jump", Numpad0: "jump", Space: "jump",
};

addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (MAP[e.code]) {
    keys.add(MAP[e.code]);
    if (MAP[e.code] === "attack") attackPresses++;
    if (MAP[e.code] === "dash") dashPress = true;
    if (MAP[e.code] === "jump") input.jumpPressed = true;
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  }
  if (e.code === "KeyP" || e.code === "Escape") {
    paused = !paused;
    resetInput();
    pauseBanner.hidden = !paused;
    return;
  }
  if (e.code === "Digit0" || e.code === "Digit2" || e.code === "Digit7" || e.code === "Digit3") {
    const skinId = e.code === "Digit0" ? "nova" : e.code === "Digit2" ? "ronin" : e.code === "Digit3" ? "aegis" : "wuxia";
    game.setLoadout({ skinId });
    combatReadout.textContent = `${HERO_SKINS[skinId].name} · ${WEAPONS[game.state.player.weaponId].name}`;
    loadoutReadout = combatReadout.textContent;
    renderer.fx.length = 0;
    return;
  }
  if (e.code === "Digit4" || e.code === "Digit5" || e.code === "Digit6") {
    const weaponId = ({ Digit4: "arcblade", Digit5: "moonblade", Digit6: "sunhammer" })[e.code];
    game.setLoadout({ weaponId });
    combatReadout.textContent = `${HERO_SKINS[game.state.player.skinId].name} · ${WEAPONS[weaponId].name}`;
    loadoutReadout = combatReadout.textContent;
    renderer.fx.length = 0;
    return;
  }
  if (e.code === "KeyR") {
    resetInput();
    paused = false;
    pauseBanner.hidden = true;
    game.restart();
    combatReadout.textContent = '等待出招';
    renderer.fx.length = 0;
    started = performance.now();
  }
  if (e.code === "KeyF") debug = !debug;
});
addEventListener("keyup", (e) => {
  if (MAP[e.code]) keys.delete(MAP[e.code]);
});
function resetInput() {
  keys.clear(); attackPresses = 0; dashPress = false; input.jumpPressed = false;
}
addEventListener("blur", resetInput);

function syncInput() {
  for (const k of Object.keys(input)) if (k !== "jumpPressed" && k !== "attackPressed") input[k] = keys.has(k);
}

// Integer scaling only: a pixel either is a square or the whole look falls apart.
let scale = 1;
function resize() {
  scale = Math.max(1, Math.floor(Math.min(innerWidth / W, (innerHeight - 66) / H)));
  canvas.style.width = W * scale + "px";
  canvas.style.height = H * scale + "px";
}
addEventListener("resize", resize);
resize();

let last = performance.now();
let lastX = null, lastY = null;
let acc = 0;
let fps = 60;
let ms = 0;
let slow = 0; // slow-motion on death, presentation only

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 1 / 20) dt = 1 / 20; // never let a tab switch explode the simulation
  acc += dt;

  // death slow-mo: the world eases to a crawl, then the overlay comes up
  const target = game.state.over ? 0.28 : 1;
  slow += (target - slow) * Math.min(1, dt * 6);
  const gdt = dt * slow;

  syncInput();
  if (paused) {
    input.attackPressed = 0;
    input.dash = false;
    renderer.draw(game.state, 0, { vx: 0, vy: 0 });
    ctx.putImageData(image, 0, 0);
    requestAnimationFrame(frame);
    return;
  }
  input.attackPressed = attackPresses;
  input.dash ||= dashPress;
  attackPresses = 0; dashPress = false;
  const t0 = performance.now();
  const events = runtime.step(gdt, input);
  input.jumpPressed = false;
  for (const e of events) {
    if (e.type === 'slash') {
      const n = ['slash','thrust','uppercut','finisher'].indexOf(e.variant) + 1;
      combatReadout.textContent = (n ? `${n} / 4　` : '') + moveNames[e.variant];
    } else if (e.type === 'plungeImpact') combatReadout.textContent = '下劈 · 落地冲击';
  }
  renderer.consume(events, game.state);

  // hit-stop: freeze the effects too, that is the whole point of the freeze
  const fdt = game.state.hitStop > 0 ? 0 : gdt;
  // velocity for the animation layer: the logic moves the body, the render only needs to know how fast
  const pl = game.state.player;
  if (lastX === null) { lastX = pl.x; lastY = pl.y; }
  const vx = (pl.x - lastX) / Math.max(gdt, 1e-3), vy = (pl.y - lastY) / Math.max(gdt, 1e-3);
  pl.moving = Math.abs(vx) > 1 || Math.abs(vy) > 1;
  lastX = pl.x;
  lastY = pl.y;
  renderer.draw(game.state, fdt, { vx, vy });
  ctx.putImageData(image, 0, 0);

  // screen shake in whole art pixels, scaled with the canvas
  const sh = game.state.shake;
  if (sh > 0.2) {
    const ox = Math.round((Math.random() * 2 - 1) * sh);
    const oy = Math.round((Math.random() * 2 - 1) * sh * 0.6);
    canvas.style.transform = `translate(${ox * scale}px, ${oy * scale}px)`;
  } else if (canvas.style.transform) {
    canvas.style.transform = "";
  }

  ms += (performance.now() - t0 - ms) * 0.1;
  fps += (1 / Math.max(dt, 1e-4) - fps) * 0.08;

  if (debug) {
    ctx.fillStyle = "rgba(0,0,0,.65)";
    ctx.fillRect(2, 2, 96, 30);
    ctx.fillStyle = "#9bdcff";
    ctx.font = "9px monospace";
    ctx.fillText(`${fps.toFixed(0)} fps  ${ms.toFixed(2)}ms`, 5, 12);
    ctx.fillText(`fx ${renderer.effectCount}  enemies ${game.state.enemies.length}`, 5, 23);
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// expose for the console / headless poking
globalThis.__arena = { game, renderer, canvas, HERO_SKINS, WEAPONS, setSkin: (skinId) => game.setLoadout({ skinId }), setWeapon: (weaponId) => game.setLoadout({ weaponId }) };
