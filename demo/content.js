// Content for the Strike Arena sample.
const MOVES = {
  slash:    { dur: 0.18, hit: 0.06, dmg: 16, move: 8,  reach: 42, up: 30, name: "横斩" },
  thrust:   { dur: 0.16, hit: 0.05, dmg: 20, move: 16, reach: 54, up: 22, name: "突刺" },
  uppercut: { dur: 0.22, hit: 0.07, dmg: 25, move: 8,  reach: 40, up: 44, name: "上挑", launch: 150 },
  finisher: { dur: 0.36, hit: 0.14, dmg: 38, move: 18, reach: 50, up: 34, name: "终结斩", stop: 0.08, shake: 4.5 },
  sweep:    { dur: 0.24, hit: 0.08, dmg: 18, move: 4,  reach: 46, up: 18, name: "扫堂斩", back: true, trip: 0.9 },
  charged:  { dur: 0.42, hit: 0.12, dmg: 55, move: 26, reach: 70, up: 40, name: "蓄力重斩", stop: 0.1, shake: 6 },
  dashcut:  { dur: 0.16, hit: 0.04, dmg: 22, move: 16, reach: 48, up: 30, name: "冲刺突袭" },
  airslash: { dur: 0.2,  hit: 0.06, dmg: 18, move: 4,  reach: 42, up: 46, name: "空斩", air: true },
  aircross: { dur: 0.24, hit: 0.08, dmg: 24, move: 6,  reach: 46, up: 50, name: "回旋空斩", air: true, back: true },
  downstrike:{ dur: 0.34, hit: 0.2, dmg: 28, move: 0,  reach: 42, up: 0,  name: "空中下劈" },
};
export { MOVES };

export const HERO_SKINS = Object.freeze({
  nova: { id: "nova", name: "星辉剑士", tone: "hero", weapon: "arcblade", stance: "hero", cape: "#5a0f24", aura: "#2bb8ff", hair: "#f2f8ff", visor: "#7af7ff", accent: "#ffd84a" },
  ronin: { id: "ronin", name: "月影浪客", tone: "ronin", weapon: "moonblade", stance: "duelist", cape: "#24164d", aura: "#a56cff", hair: "#c9b7ff", visor: "#d39bff", accent: "#e6c2ff" },
  aegis: { id: "aegis", name: "曜金守卫", tone: "aegis", weapon: "sunhammer", stance: "brute", cape: "#62430b", aura: "#ffb52e", hair: "#ffe8a3", visor: "#ffd84a", accent: "#fff0a0" },
  wuxia: { id: "wuxia", name: "江湖剑客", tone: "wuxia", weapon: "qingfeng", stance: "duelist", cape: "#152d29", aura: "#7cc9b0", hair: "#172026", visor: "#d6f1df", accent: "#d9b66f" },
});
export const WEAPONS = Object.freeze({
  arcblade: { id: "arcblade", name: "星弧刃", reach: 1, damage: 1, color: "#7af7ff", core: "#eaffff", length: 28, blunt: false },
  moonblade: { id: "moonblade", name: "月蚀刃", reach: 1.12, damage: 0.92, color: "#d39bff", core: "#fff1ff", length: 31, blunt: false },
  sunhammer: { id: "sunhammer", name: "曜金锤", reach: 0.92, damage: 1.28, color: "#ffd84a", core: "#fff8c2", length: 22, blunt: true },
  qingfeng: { id: "qingfeng", name: "青锋剑", reach: 1.08, damage: 1.04, color: "#9bd9c0", core: "#effff3", length: 30, blunt: false },
});

const KINDS = {
  grunt: { hp: 34, speed: 37, damage: 7, reach: 18, cd: 1.1, windup: 0.3, pal: "bone", hover: 0, weight: 0.55 },
  // In the side-scroller every baseline enemy has feet on the same platform. Wisp is visually magical, not a flying unit.
  wisp: { hp: 20, speed: 54, damage: 5, reach: 16, cd: 0.9, windup: 0.22, pal: "arcane", hover: 0, weight: 0.3 },
  brute: { hp: 86, speed: 25, damage: 14, reach: 22, cd: 1.5, windup: 0.45, pal: "blood", hover: 0, weight: 0.15 },
  duelist: { hp: 28, speed: 72, damage: 10, reach: 25, cd: 0.78, windup: 0.18, pal: "ember", hover: 0, weight: 0.18 },
  sentinel: { hp: 118, speed: 19, damage: 18, reach: 24, cd: 1.8, windup: 0.55, pal: "iron", hover: 0, weight: 0.08 },
};

export const W=320, H=180, FLOOR=150;
export const ARENA_CONTENT = { moves:MOVES, enemies:KINDS, skins:HERO_SKINS, weapons:WEAPONS, world:{width:W,height:H,floor:FLOOR} };
