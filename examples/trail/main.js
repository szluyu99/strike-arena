import { stepPlatform } from "../../engine/src/platform.js";
import { createLevel, createCamera } from "../../engine/src/level.js";

const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const status = document.querySelector("#status");
const levels = [{ name: "Trail 1", width: 1500, platforms: [[0,340,380,30],[470,290,180,30],[740,350,210,30],[1050,260,240,30],[1370,340,130,30]] }];
const progression = createLevel(levels);
const camera = createCamera({ anchor: .42, follow: .2 });
const keys = new Set(); let player, previous = performance.now();
function reset(){ progression.reset(); camera.reset(); keys.clear(); player={x:50,y:280,vx:0,vy:0,w:22,h:30,grounded:false,won:false}; status.textContent="Arrow keys / A-D to move · Space to jump · R to restart"; status.className=""; }
function resize(){ const dpr=devicePixelRatio||1, r=canvas.getBoundingClientRect(); canvas.width=r.width*dpr; canvas.height=r.height*dpr; ctx.setTransform(dpr*r.width/900,0,0,dpr*r.height/500,0,0); }
addEventListener("resize",resize); addEventListener("keydown",e=>{ keys.add(e.key.toLowerCase()); if(e.key.toLowerCase()==="r") reset(); }); addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
function tick(now){ const dt=Math.min(.033,(now-previous)/1000); previous=now; update(dt); draw(); requestAnimationFrame(tick); }
function update(dt){ if(player.won)return; const left=keys.has("arrowleft")||keys.has("a"), right=keys.has("arrowright")||keys.has("d"); stepPlatform(player, {left,right,jump:keys.has(' ')||keys.has('w')||keys.has('arrowup')}, progression.current.platforms, dt, {worldWidth:progression.current.width}); if(player.y>520){player.x=50;player.y=280;player.vy=0} const world=progression.current.width; camera.update(player.x,900,world); if(player.x+player.w>=world-20){progression.complete(); if(progression.state.completed){player.won=true;status.textContent="Trail complete! Press R to restart.";status.className="done"}} }
function draw(){ctx.clearRect(0,0,900,500);ctx.fillStyle="#25395c";ctx.fillRect(0,0,900,500);ctx.save();ctx.translate(-camera.x,0); for(const [x,y,w,h] of progression.current.platforms){ctx.fillStyle="#65c7a0";ctx.fillRect(x,y,w,h);ctx.fillStyle="#b8ffe0";ctx.fillRect(x,y,w,5)} ctx.fillStyle="#ffd166";ctx.fillRect(player.x,player.y,player.w,player.h);ctx.restore()}
resize();reset();requestAnimationFrame(tick);
