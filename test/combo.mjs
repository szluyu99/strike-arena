import assert from 'node:assert/strict';
import { STANCES, fighterPose, fighterPixels } from '../src/anim.js';
import { createGame } from '../src/game.js';

function setup() {
  const game = createGame({seed: 442}), s = game.state, p = s.player;
  s.spawnT = 999; s.enemies.length = 0;
  const trace = [];
  const step = (input = {}, frames = 1) => {
    for (let i = 0; i < frames; i++) trace.push(...game.update(1/60, {attackPressed:0,...input}));
  };
  return {s,p,step,trace};
}
{
  const {s,step,trace} = setup();
  // holding J never repeats slashes; releasing after a long hold fires one charged cleave
  step({attack:true,attackPressed:1}); step({attack:true},120);
  assert.equal(trace.filter(e => e.type === 'slash').length,1,'holding J must not author extra taps');
  step({attack:false}); step({},60);
  assert.deepEqual(trace.filter(e=>e.type==='slash').map(e=>e.variant),['slash','charged'],'release after hold fires the charged cleave');
  s.hitStop = .06; step({attackPressed:1}); step({},90);
  assert.deepEqual(trace.filter(e=>e.type==='slash').map(e=>e.variant),['slash','charged','slash'],'an edge inside hitstop must survive; after timeout start from one');
}
{
  const {step,p,s,trace} = setup();
  // Two grounded targets: one under the landing, one beyond the impact radius.
  const dummy = x => ({id:x,kind:'grunt',x,y:p.y,hp:999,maxHp:999,speed:0,damage:0,facing:1,cd:99,wind:0,kx:0,slow:0,hitFlash:0,bob:0,dead:false});
  const near = dummy(p.x-6), far = dummy(p.x+110); s.enemies.push(near,far);
  step({jump:true,jumpPressed:true}); step({jump:true},12);
  const takeoff = p.z; assert.ok(takeoff>10);
  step({attackPressed:1,down:true}); assert.equal(p.attackVariant,'downstrike'); assert.ok(p.vz<0);
  step({},100); assert.equal(p.z,0); assert.equal(p.grounded,true);
  assert.ok(near.hp < 999 && far.hp === 999, 'impact must damage nearby targets only');
  assert.equal(trace.filter(e=>e.type==='hit').length,1,'impact damage is not repeated');
  assert.equal(trace.filter(e=>e.type==='plungeImpact').length,1,'exactly one impact per plunge');
}
// Compare occupied pixels, not colour or damage numbers. Old rendering fell through
// to the generic slash for most of the supposed upcut and plunge.
{
  const variants = ['slash','thrust','uppercut','finisher','dashcut','downstrike','sweep','charged','airslash','aircross'];
  const frames = variants.map(attackVariant => {
    const sw = attackVariant === 'thrust' ? .68 : attackVariant === 'uppercut' ? .28 : attackVariant === 'finisher' ? .72 : attackVariant === 'dashcut' ? .4 : attackVariant === 'downstrike' ? .82 : attackVariant === 'sweep' ? .8 : attackVariant === 'charged' ? .2 : attackVariant === 'airslash' ? .9 : attackVariant === 'aircross' ? .5 : .45;
    const r = fighterPixels(fighterPose(STANCES.hero, {spd:0,t:0,phase:0,swing: sw,attacking:true,attackVariant}));
    return new Set(Array.from(r.xs, (x,i) => `${x},${r.ys[i]}`));
  });
  for(let i=0;i<frames.length;i++) for(let j=0;j<i;j++) {
    const delta = [...frames[i]].filter(v=>!frames[j].has(v)).length + [...frames[j]].filter(v=>!frames[i].has(v)).length;
    assert.ok(delta>8, `${variants[i]} and ${variants[j]} need distinct silhouettes at contact: ${delta} pixels differ`);
  }
}
{
  // air chain: two cuts per jump, then nothing until landing
  const {step,p,trace}=setup();
  step({jump:true,jumpPressed:true}); step({jump:true},8);
  step({attackPressed:1}); step({},14); step({attackPressed:1}); step({},14); step({attackPressed:1}); step({},2);
  const air=trace.filter(e=>e.type==='slash').map(e=>e.variant);
  assert.deepEqual(air,['airslash','aircross'],'two aerial cuts per jump: '+air);
  step({},120); assert.equal(p.grounded,true);
}
{
  // S+J sweep; hold J to charge, release for the heavy cleave
  const {step,trace}=setup();
  step({attackPressed:1,down:true,attack:true}); step({},30);
  step({attack:true},40); step({attack:false}); step({},40);
  const v=trace.filter(e=>e.type==='slash').map(e=>e.variant);
  assert.deepEqual(v,['sweep','charged'],'sweep then charged: '+v);
}
{
  // the uppercut launches a target into the air and it lands again
  const {step,p,s,trace}=setup();
  const t={id:9,kind:'grunt',x:p.x+20,y:p.y,hp:999,maxHp:999,speed:0,damage:0,facing:-1,cd:99,wind:0,kx:0,slow:0,hitFlash:0,bob:0,dead:false};
  s.enemies.push(t);
  for(let i=0;i<3;i++){ step({attackPressed:1}); step({},12); }
  let peak=0; for(let i=0;i<40;i++){ step({}); peak=Math.max(peak,t.lift??0); t.x=p.x+20; }
  assert.ok(peak>12,'uppercut launches the target ('+peak.toFixed(1)+'px)');
  step({},120); assert.equal(t.lift,0,'launched target lands');
}
{
  // four taps faster than the moves themselves: every tap must still produce its move
  const {step,trace}=setup();
  for (let i=0;i<4;i++){ step({attackPressed:1}); step({},5); }
  step({},90);
  assert.deepEqual(trace.filter(e=>e.type==='slash').map(e=>e.variant),['slash','thrust','uppercut','finisher'],'fast taps keep all four');
}
console.log('combo: held input, timeout reset, hit-stop buffering, dive and single landing impact passed');
