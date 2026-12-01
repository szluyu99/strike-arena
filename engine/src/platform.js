// One-way static platforms [x,y,width,height]; body x/y are its top-left in world pixels.
export function stepPlatform(body, input, platforms, dt, {speed=190, jumpSpeed=510, gravity=900, worldWidth=Infinity}={}) {
  const oldFeet = body.y + body.h;
  body.vx = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * speed;
  if (input.jump && body.grounded) body.vy = -jumpSpeed;
  body.vy += gravity * dt;
  body.x = Math.max(0, Math.min(worldWidth - body.w, body.x + body.vx * dt));
  body.y += body.vy * dt;
  body.grounded = false;
  if (body.vy < 0) return;
  let landing = Infinity;
  for (const [x,y,w] of platforms) {
    if (body.x + body.w > x && body.x < x + w && oldFeet <= y && body.y + body.h >= y) landing = Math.min(landing,y);
  }
  if (Number.isFinite(landing)) { body.y = landing - body.h; body.vy = 0; body.grounded = true; }
}
