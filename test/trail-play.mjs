// Drive the actual sample keyboard/frame adapter across every gap; a camera-only test cannot catch an unreachable ledge.
import assert from 'node:assert/strict';
const handlers = {}, status = {};
const canvas = { getContext: () => new Proxy({}, { get: () => () => {} }), getBoundingClientRect: () => ({ width: 900, height: 500 }) };
globalThis.document = { querySelector: s => s === '#game' ? canvas : status };
globalThis.addEventListener = (k, fn) => handlers[k] = fn;
globalThis.devicePixelRatio = 1;
let callback;
globalThis.requestAnimationFrame = fn => callback = fn;
await import('../examples/trail/main.js');
let time = performance.now();
const frames = n => { while(n--) callback(time += 1000 / 60); };
frames(60); handlers.keydown({ key: 'd' });
let last = 50;
for (const edge of [363, 632, 930, 1271]) {
  frames(Math.round((edge - last) / 190 * 60));
  handlers.keydown({ key: ' ' }); frames(1); handlers.keyup({ key: ' ' });
  last = edge + 190 / 60;
}
frames(95); assert.equal(status.className, 'done');
handlers.keydown({ key: 'r' }); assert.notEqual(status.className, 'done');
console.log('Trail route: finish and restart passed');
