// Pure level progression and horizontal camera helpers.
// No DOM or rendering dependencies; safe to import from Node or a browser.

const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

/** Create a restartable, deterministic level progression state machine. */
export function createLevel(levels = []) {
  const list = Array.isArray(levels) ? levels.slice() : [];
  let index = 0;
  let completed = false;

  const snapshot = () => Object.freeze({
    index,
    total: list.length,
    level: list[index],
    completed,
    first: index === 0,
    last: list.length > 0 && index === list.length - 1,
  });

  return {
    get state() { return snapshot(); },
    get current() { return list[index]; },
    start() { index = 0; completed = list.length === 0; return snapshot(); },
    reset() { index = 0; completed = false; return snapshot(); },
    complete() {
      if (completed) return snapshot();
      if (index >= list.length - 1) completed = true;
      else index += 1;
      return snapshot();
    },
    restart() { return this.reset(); },
    hasNext() { return !completed && index < list.length - 1; },
  };
}

/**
 * Calculate a horizontal camera offset. World coordinates are translated by
 * `-offset`; the result is always inside [0, worldWidth - viewportWidth].
 */
export function cameraX(targetX, viewportWidth, worldWidth, options = {}) {
  const viewport = Math.max(0, finite(viewportWidth, 0));
  const world = Math.max(viewport, finite(worldWidth, viewport));
  const max = Math.max(0, world - viewport);
  const target = finite(targetX, 0) - viewport * finite(options.anchor, 0.5);
  const desired = Math.min(max, Math.max(0, target));
  const current = Math.min(max, Math.max(0, finite(options.current, desired)));
  const follow = options.follow == null ? 1 : Math.min(1, Math.max(0, finite(options.follow, 1)));
  return current + (desired - current) * follow;
}

export function createCamera(options = {}) {
  let offset = 0;
  return {
    get x() { return offset; },
    reset() { offset = 0; return offset; },
    update(targetX, viewportWidth, worldWidth) {
      offset = cameraX(targetX, viewportWidth, worldWidth, { ...options, current: offset });
      return offset;
    },
  };
}
