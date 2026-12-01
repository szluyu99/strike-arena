// Pure game logic. No DOM, no pixelfx, no rendering: it only moves numbers and emits events.
// The renderer turns those events into pixelfx effects. Keeping the split means this file can be
// run headless in Node and tested without a browser.

export const W = 320;
export const H = 180;
export const FLOOR = 150;

const PLAYER = {
  speed: 94,
  hp: 100,
  mana: 100,
  manaRegen: 9,
  attackCd: 0.34,
  attackReach: 42,
  attackArc: 0.95, // half-angle, radians
  attackDamage: 22,
  uppercutDamage: 25,
  downstrikeDamage: 28,
  attackWindup: 0.07, // hit lands this long after the swing starts
  comboDurations: [0.18, 0.16, 0.2, 0.34],
  comboDamage: [16, 20, 25, 38],
  comboMove: [8, 13, 10, 18],
  dashSpeed: 300,
  dashTime: 0.14,
  dashCd: 0.75,
  jumpSpeed: 215,
  gravity: 500,
  jumpCutGravity: 1000,
  coyoteTime: 0.085,
  jumpBuffer: 0.11,
  novaCost: 30,
  novaCd: 2.2,
  novaRadius: 78,
  novaDamage: 26,
  hurtCd: 0.7,
};

// Every player attack in one place: timing, reach, damage, how far it carries the body, what it does to the target.
// lift: knocks the target up (launcher); air: the move keeps the player hanging in the air.
// mulberry32: small, fast, deterministic. Same seed -> same run, which is what the test relies on.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createGame(opts = {}) {
  const content = opts.content;
  if (!content?.moves?.slash || !Object.keys(content.enemies ?? {}).length || !Object.keys(content.skins ?? {}).length || !Object.keys(content.weapons ?? {}).length) throw new TypeError("Expected moves.slash, enemies, skins and weapons in content");
  const moveSet = content.moves;
  const kindSet = content.enemies;
  const skinSet = content.skins;
  const weaponSet = content.weapons;
  const world = content.world ?? {};
  const width = Number.isFinite(world.width) ? world.width : W;
  const height = Number.isFinite(world.height) ? world.height : H;
  const floor = Number.isFinite(world.floor) ? world.floor : FLOOR;
  const spawnConfig = content.spawning ?? {};
  const validSkinId = (id) => skinSet[id] ? id : Object.keys(skinSet)[0] ?? "nova";
  const validWeaponId = (id, fallbackSkin) => weaponSet[id] ? id : (skinSet[fallbackSkin]?.weapon ?? Object.keys(weaponSet)[0]);
  let random = rng(opts.seed ?? 1337);
  const skinId = validSkinId(opts.skinId);
  const weaponId = validWeaponId(opts.weaponId, skinId);
  const g = {
    t: 0,
    seed: opts.seed ?? 1337,
    wave: 1,
    score: 0,
    kills: 0,
    combo: 0,
    comboT: 0,
    over: false,
    // feel: these three are read by the renderer/main loop, they are not physics
    hitStop: 0,
    shake: 0,
    flash: 0,
    events: [],
    player: {
      x: width / 2,
      y: floor,
      skinId,
      weaponId,
      facing: 1,
      hp: PLAYER.hp,
      maxHp: PLAYER.hp,
      mana: PLAYER.mana,
      maxMana: PLAYER.mana,
      attackCd: 0,
      attackT: 0,
      attackDuration: 0,
      attackVariant: "slash",
      attackSeq: 0,
      chainStep: 0,
      hitDone: true,
      attackQueued: 0,
      plungeHit: false,
      comboWindowT: 0,
      airStep: 0,
      chargeT: 0,
      attackHeld: false,
      dashCd: 0,
      dashT: 0,
      novaCd: 0,
      hurtT: 0,
      walkT: 0,
      dead: false,
      z: 0,
      vz: 0,
      grounded: true,
      coyoteT: 0,
      jumpBufferT: 0,
      jumpT: 0,
      landT: 0,
      knockV: 0,
      stunT: 0,
    },
    enemies: [],
    nextId: 1,
    spawnT: 0.8,
    trails: [],
  };

  // ---- helpers -------------------------------------------------------------

  const emit = (e) => g.events.push(e);

  function spawn(kind) {
    const k = kindSet[kind] ?? kindSet.grunt ?? Object.values(kindSet)[0];
    const left = random() < 0.5;
    const hpScale = 1 + (g.wave - 1) * 0.28;
    const e = {
      id: g.nextId++,
      kind,
      x: left ? -16 : width + 16,
      // All current enemy archetypes are grounded side-scroller units.
      y: floor,
      hp: Math.round(k.hp * hpScale),
      maxHp: Math.round(k.hp * hpScale),
      speed: k.speed * (1 + (g.wave - 1) * 0.05),
      damage: k.damage,
      facing: left ? 1 : -1,
      cd: k.cd * (0.4 + random() * 0.6),
      wind: 0,
      kx: 0,
      slow: 0,
      hitFlash: 0,
      bob: random() * 6.28,
      dead: false,
    };
    g.enemies.push(e);
    return e;
  }

  function pickKind() {
    const r = random();
    // tougher kinds show up later; before wave 2 there are no brutes
    const progression = spawnConfig.progression ?? {};
    if (g.wave >= (progression.sentinelWave ?? 3) && r < (progression.sentinelChance ?? 0.08) && kindSet.sentinel) return "sentinel";
    if (g.wave >= (progression.bruteWave ?? 2) && r < (progression.bruteChance ?? 0.23) && kindSet.brute) return "brute";
    if (g.wave >= (progression.duelistWave ?? 2) && r < (progression.duelistChance ?? 0.42) && kindSet.duelist) return "duelist";
    if (r < (progression.wispChance ?? 0.62) && kindSet.wisp) return "wisp";
    return Object.keys(kindSet)[0] ?? "grunt";
  }

  function damageEnemy(e, dmg, crit, fromX) {
    if (e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 0.09;
    e.kx += (e.x >= fromX ? 1 : -1) * (crit ? 150 : 95);
    g.combo = Math.min(99, g.combo + 1);
    g.comboT = 2.2;
    emit({ type: "hit", x: e.x, y: e.y - 18, dir: e.x >= fromX ? 1 : -1, crit, dmg });
    if (e.hp <= 0) {
      e.dead = true;
      g.kills++;
      g.score += 10 * Math.max(1, g.combo);
      g.wave = 1 + Math.floor(g.kills / 8);
      emit({ type: "kill", x: e.x, y: e.y });
      g.hitStop = Math.max(g.hitStop, 0.055);
      g.shake = Math.max(g.shake, 3.2);
    }
  }

  function hurtPlayer(dmg, fromX) {
    const p = g.player;
    if (p.hurtT > 0 || p.dashT > 0 || g.over) return;
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtT = PLAYER.hurtCd;
    // slide back instead of teleporting, and lose control for a moment so the hit registers
    p.knockV = (p.x >= fromX ? 1 : -1) * 170;
    p.stunT = 0.22;
    p.attackT = 0; p.attackQueued = 0; p.chargeT = 0; p.comboWindowT = 0; p.chainStep = 0;
    g.shake = Math.max(g.shake, 3.5);
    g.hitStop = Math.max(g.hitStop, 0.045);
    g.flash = Math.max(g.flash, 0.55);
    g.combo = 0;
    emit({ type: "playerHit", x: p.x, y: p.y - 20 });
    if (p.hp <= 0 && !g.over) {
      g.over = true;
      emit({ type: "gameover", x: p.x, y: p.y });
    }
  }

  // ---- the step ------------------------------------------------------------

  function update(dt, input) {
    g.events.length = 0;
    const p = g.player;
    const framePresses = Number.isFinite(input.attackPressed) ? input.attackPressed : (input.attack ? 1 : 0);
    if (framePresses > 0) p.attackQueued = Math.min(3, p.attackQueued + framePresses);

    // freeze frames: the world stops, the effect on screen does not skip ahead either (renderer honours this)
    if (g.hitStop > 0) {
      g.hitStop = Math.max(0, g.hitStop - dt);
      g.shake = Math.max(0, g.shake - dt * 22);
      g.flash = Math.max(0, g.flash - dt * 4);
      return g.events;
    }

    g.t += dt;
    g.shake = Math.max(0, g.shake - dt * 22);
    g.flash = Math.max(0, g.flash - dt * 4);
    if (g.comboT > 0) {
      g.comboT -= dt;
      if (g.comboT <= 0) g.combo = 0;
    }

    if (g.over) {
      // let the arena settle, no input
      for (const e of g.enemies) e.hitFlash = Math.max(0, e.hitFlash - dt);
      return g.events;
    }

    p.attackCd = Math.max(0, p.attackCd - dt);
    p.comboWindowT = Math.max(0, p.comboWindowT - dt);
    p.landT = Math.max(0, p.landT - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.novaCd = Math.max(0, p.novaCd - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.coyoteT = Math.max(0, p.coyoteT - dt);
    p.jumpBufferT = Math.max(0, p.jumpBufferT - dt);
    p.jumpT += dt;
    p.mana = Math.min(p.maxMana, p.mana + PLAYER.manaRegen * dt);

    // ---- jump / vertical feel: z is height above the lane; y remains the combat lane position
    const jumpPressed = !!(input.jumpPressed || input.jump);
    if (jumpPressed) p.jumpBufferT = PLAYER.jumpBuffer;
    if (p.grounded) p.coyoteT = PLAYER.coyoteTime;
    if (p.jumpBufferT > 0 && (p.grounded || p.coyoteT > 0) && !p.dead && p.stunT <= 0) {
      p.vz = PLAYER.jumpSpeed;
      p.z = 0.01;
      p.grounded = false;
      p.coyoteT = 0;
      p.jumpBufferT = 0;
      p.jumpT = 0;
      g.shake = Math.max(g.shake, 0.7);
      emit({ type: "jump", x: p.x, y: p.y });
    }
    if (!p.grounded) {
      p.vz -= (input.jump ? PLAYER.gravity : PLAYER.jumpCutGravity) * dt;
      p.z += p.vz * dt;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = 0;
        p.grounded = true;
        p.landT = 0.16;
        p.coyoteT = PLAYER.coyoteTime;
        emit({ type: "land", x: p.x, y: p.y });
      }
    }

    // ---- move
    // Side-scroller rule: W/Up is jump, never vertical lane movement.
    const mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const my = 0;
    p.stunT = Math.max(0, p.stunT - dt);
    // committed while swinging: no turning until the blade has connected, and almost no walking
    // (air moves keep some drift so jumps still steer). Stunned: no control at all.
    const swinging = p.attackT > 0;
    const facingLocked = swinging && !p.hitDone;
    const control = p.stunT > 0 ? 0 : swinging ? (p.grounded ? 0 : 0.5) : 1;
    if (mx !== 0) {
      if (!facingLocked && p.stunT <= 0 && p.facing !== Math.sign(mx)) p.facing = Math.sign(mx);
      if (control > 0) p.walkT += dt;
    }

    if (p.dashT > 0) {
      p.dashT -= dt;
      p.x += p.facing * PLAYER.dashSpeed * dt;
      // a dash is a dodge: it drops a trail the renderer draws as afterimages
      g.trails.push({ x: p.x, y: p.y, facing: p.facing, t: 0.18 });
    } else {
      p.x += mx * PLAYER.speed * control * dt;
    }
    if (p.knockV) {
      p.x += p.knockV * dt;
      p.knockV *= Math.exp(-12 * dt);
      if (Math.abs(p.knockV) < 4) p.knockV = 0;
    }
    p.x = clamp(p.x, 14, width - 14);
    p.y = clamp(p.y, floor - 34, floor);

    if (input.dash && p.dashCd <= 0 && p.dashT <= 0 && p.stunT <= 0) {
      p.dashT = PLAYER.dashTime;
      p.dashCd = PLAYER.dashCd;
      g.shake = Math.max(g.shake, 1.2);
      emit({ type: "dash", x: p.x, y: p.y, dir: p.facing });
    }

    // ---- attacks. attackPressed counts discrete key-downs this frame (browser); a test that only sends
    // `attack` held gets one press per release-free swing, same as before.
    const hasEdgeCount = Number.isFinite(input.attackPressed);
    const presses = p.stunT > 0 ? 0 : hasEdgeCount ? input.attackPressed : (input.attack && p.attackT <= 0 ? 1 : 0);
    if (p.stunT > 0) p.attackQueued = 0;
    const startMove = (name, step = 0) => {
      const base = moveSet[name] ?? moveSet.slash ;
      const weapon = weaponSet[p.weaponId] ?? weaponSet.arcblade ?? Object.values(weaponSet)[0];
      const m = { ...base, reach: base.reach * weapon.reach, dmg: Math.round(base.dmg * weapon.damage) };
      p.attackVariant = name; p.chainStep = step; p.attackDuration = m.dur; p.attackT = m.dur;
      p.attackCd = m.dur; p.hitDone = false; p.attackSeq++; p.attackQueued = Math.max(0, p.attackQueued - 1);
      emit({ type: "slash", variant: name, step, skinId: p.skinId, weaponId: p.weaponId, x: p.x, y: p.y, z: p.z, dir: p.facing });
    };
    // hold J while standing still to charge; release fires the heavy cleave. A tap never charges.
    p.attackHeld = !!input.attack;
    if (p.attackHeld && p.grounded && p.attackT <= 0 && p.dashT <= 0) p.chargeT += dt;
    else if (!p.attackHeld) {
      if (p.chargeT >= 0.45 && p.grounded && p.attackT <= 0) {
        startMove("charged");
        g.shake = Math.max(g.shake, 1.5);
        p.comboWindowT = 0;
      }
      p.chargeT = 0;
    }
    if (p.chargeT >= 0.45) p.attackQueued = 0; // a charge swallows the tap that started it

    if (presses > 0 && p.dashT > 0) {
      startMove("dashcut");
    } else if (presses > 0 && !p.grounded && input.down) {
      // S + J in the air: plunge
      startMove("downstrike");
      p.plungeHit = false;
      p.vz = -Math.abs(PLAYER.jumpSpeed * 1.35);
    } else if (!p.grounded && p.attackQueued > 0 && p.attackT <= 0 && p.airStep < 2 && p.attackVariant !== "downstrike") {
      // two aerial cuts per jump, each one hangs the player briefly so the target can be juggled
      p.airStep++;
      startMove(p.airStep === 1 ? "airslash" : "aircross", p.airStep);
      p.vz = Math.max(p.vz, 40);
    } else if (p.grounded && p.attackT <= 0 && p.attackQueued > 0 && p.attackCd <= 0 && p.chargeT < 0.45) {
      if (input.down) {
        startMove("sweep");
        p.comboWindowT = 0.45;
      } else {
        if (p.comboWindowT <= 0) p.chainStep = 0;
        const next = p.chainStep >= 4 ? 1 : p.chainStep + 1;
        startMove(["", "slash", "thrust", "uppercut", "finisher"][next], next);
        p.comboWindowT = next === 4 ? 0 : 0.45;
      }
    }
    if (p.grounded) p.airStep = 0;

    if (p.attackT > 0) {
      p.attackT -= dt;
      const m = moveSet[p.attackVariant] ?? moveSet.slash ;
      const elapsed = m.dur - p.attackT;
      if (m.air && !p.grounded) p.vz = Math.max(p.vz, -20); // hang time during air cuts
      if (!p.hitDone && elapsed >= m.hit && p.attackVariant !== "downstrike") {
        p.hitDone = true;
        p.x = clamp(p.x + p.facing * m.move, 14, width - 14);
        let landed = 0;
        for (const e of g.enemies) {
          if (e.dead) continue;
          const dx = e.x - p.x;
          // target height is its own lift; the player's is z. Air moves hit at height, ground moves at the floor.
          const dz = (e.lift ?? 0) - (p.z ?? 0);
          const facingOk = m.back ? Math.abs(dx) <= m.reach : dx * p.facing >= -6 && Math.abs(dx) <= m.reach;
          if (!facingOk || Math.abs(dz) > m.up) continue;
          const crit = random() < (p.attackVariant === "charged" ? 0.5 : 0.22);
          damageEnemy(e, Math.round(m.dmg * (crit ? 1.9 : 1) * (0.9 + random() * 0.2)), crit, p.x);
          if (m.launch) { e.vlift = m.launch; e.lift = Math.max(e.lift ?? 0, 1); }
          if (m.air && (e.lift ?? 0) > 0) e.vlift = Math.max(e.vlift ?? 0, 70);
          if (m.trip) e.stun = Math.max(e.stun ?? 0, m.trip);
          if (p.attackVariant === "charged") e.kx += p.facing * 220;
          landed++;
        }
        if (landed) {
          g.hitStop = Math.max(g.hitStop, m.stop ?? 0.035);
          g.shake = Math.max(g.shake, m.shake ?? 2);
        }
      }
      if (p.attackT <= 0 && p.chainStep === 4) { p.chainStep = 0; p.comboWindowT = 0; }
    }
    if (p.attackVariant === "downstrike" && p.grounded && !p.plungeHit) {
      p.plungeHit = true; p.hitDone = true; p.attackT = 0;
      g.shake = Math.max(g.shake, 5); g.hitStop = Math.max(g.hitStop, 0.06);
      emit({ type: "plungeImpact", x: p.x, y: p.y });
      const plunge = moveSet.downstrike ?? moveSet.slash;
      for (const e of g.enemies) if (!e.dead && Math.abs(e.x - p.x) <= plunge.reach) damageEnemy(e, plunge.dmg, false, p.x);
    }

    // ---- frost nova
    if (input.nova && p.novaCd <= 0 && p.mana >= PLAYER.novaCost) {
      p.novaCd = PLAYER.novaCd;
      p.mana -= PLAYER.novaCost;
      g.shake = Math.max(g.shake, 4);
      g.hitStop = Math.max(g.hitStop, 0.05);
      emit({ type: "nova", x: p.x, y: p.y });
      for (const e of g.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) > PLAYER.novaRadius) continue;
        e.slow = 2.4;
        damageEnemy(e, PLAYER.novaDamage, false, p.x);
      }
    }

    // ---- enemies
    g.enemies = g.enemies.filter((e) => !e.dead);
    for (const e of g.enemies) {
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slow = Math.max(0, e.slow - dt);
      e.cd = Math.max(0, e.cd - dt);
      const wasWind = e.wind > 0;
      e.wind = Math.max(0, e.wind - dt);

      // knockback decays fast; it is what makes a hit read as heavy
      e.kx *= Math.exp(-7 * dt);
      e.x += e.kx * dt;

      // launched enemies fly and fall back to the floor; while airborne or tripped they can't act
      if ((e.lift ?? 0) > 0 || (e.vlift ?? 0) > 0) {
        e.vlift = (e.vlift ?? 0) - 420 * dt;
        e.lift = (e.lift ?? 0) + e.vlift * dt;
        if (e.lift <= 0) { e.lift = 0; e.vlift = 0; e.stun = Math.max(e.stun ?? 0, 0.25); }
      }
      e.stun = Math.max(0, (e.stun ?? 0) - dt);
      if (e.lift > 0 || e.stun > 0) { e.wind = 0; continue; }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = (kindSet[e.kind] ?? Object.values(kindSet)[0]).reach;
      e.facing = dx >= 0 ? 1 : -1;

      // Duelists feint with a quick burst; sentinels hold ground and hit harder.
      if (e.kind === "duelist" && e.cd < 0.16 && dist > reach * 1.4) e.x += e.facing * 18 * dt;
      if (dist > reach) {
        const slowK = e.slow > 0 ? 0.35 : 1;
        // Side-scroller rule: enemies close the gap on x only. Their y is a type-specific ground height.
        e.x += (dx / dist) * e.speed * slowK * dt;
        // Hard ground clamp: no baseline enemy may spawn or remain airborne.
        e.y = floor;
      }

      // the wind-up finished this step: if the player is still in reach, it connects. This has to run before a
      // new wind-up can start, otherwise an enemy that's already in reach restarts its wind-up forever and never hits.
      if (wasWind && e.wind <= 0) {
        e.cd = (kindSet[e.kind] ?? Object.values(kindSet)[0]).cd;
        if (dist <= reach + 8) hurtPlayer(e.damage, e.x);
      } else if (dist <= reach && e.cd <= 0 && e.wind <= 0) {
        e.wind = (kindSet[e.kind] ?? Object.values(kindSet)[0]).windup; // telegraph before the hit lands
      }

      e.x = clamp(e.x, -20, width + 20);
      e.y = clamp(e.y, floor - 30, floor);
    }

    // keep bodies from stacking into one sprite
    for (let i = 0; i < g.enemies.length; i++)
      for (let j = i + 1; j < g.enemies.length; j++) {
        const a = g.enemies[i], b = g.enemies[j];
        const d = b.x - a.x;
        if (Math.abs(d) < 12 && Math.abs(b.y - a.y) < 10) {
          const push = (12 - Math.abs(d)) * 0.5 * Math.sign(d || 1);
          a.x -= push * 0.5;
          b.x += push * 0.5;
        }
      }

    // trails age out
    g.trails = g.trails.filter((tr) => (tr.t -= dt) > 0);

    // ---- spawning
    const alive = g.enemies.length;
    g.spawnT -= dt;
    const maxAlive = Number.isFinite(spawnConfig.maxAlive) ? spawnConfig.maxAlive : 14;
    if (g.spawnT <= 0 && alive < maxAlive && !g.over) {
      // waves arrive in small packs, not one at a time, or the arena feels empty
      const pack = 1 + Math.min(2, Math.floor((g.wave - 1) / 2));
      for (let i = 0; i < pack && g.enemies.length < maxAlive; i++) spawn(pickKind());
      const interval = Number.isFinite(spawnConfig.interval) ? spawnConfig.interval : Math.max(0.5, 1.55 - g.wave * 0.08);
      g.spawnT = interval * (0.8 + random() * 0.5);
    }

    return g.events;
  }

  function restart() {
    const seed = (g.seed * 7 + 13) >>> 0;
    const fresh = createGame({ content, seed, skinId: g.player.skinId, weaponId: g.player.weaponId });
    Object.assign(g, fresh.state);
    random = rng(seed);
    return g;
  }

  // the arena should not open empty: two enemies are already walking in when the player arrives
  const availableKinds = Object.keys(kindSet);
  const firstKind = availableKinds[0] ?? "grunt";
  const secondKind = availableKinds[1] ?? firstKind;
  const a = spawn(firstKind); a.x = width * 0.74; a.facing = -1;
  const b = spawn(secondKind); b.x = width * 0.26; b.facing = 1;
  g.spawnT = 1.2;

  function setLoadout(next = {}) {
    g.player.skinId = validSkinId(next.skinId ?? g.player.skinId);
    // Changing a costume does not silently replace the user's equipped weapon.
    g.player.weaponId = validWeaponId(next.weaponId ?? g.player.weaponId, g.player.skinId);
    return { skinId: g.player.skinId, weaponId: g.player.weaponId };
  }
  return { state: g, update, restart, setLoadout, PLAYER, KINDS: kindSet, HERO_SKINS: skinSet, WEAPONS: weaponSet, MOVES: moveSet, W: width, H: height, FLOOR: floor };
}
