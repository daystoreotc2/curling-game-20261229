// HURRY HARD! — a complete curling match in one file.
// Pure simulation + scene primitives, shared by the browser canvas and
// the headless screenshot renderer in main.ts, so screenshots show the
// real game. No assets: ice, granite, crowd and sound are procedural.
'use strict';
const W = 960, H = 640;
const ICE = { x: 36, y: 86, w: 888, h: 468 };
const CENTER_Y = 320, HACK_X = 118, HOUSE_X = 772;
const HOG_FAR = 636, HOG_NEAR = 292, TEE_X = HOUSE_X;
const STONE_R = 15, HOUSE_R = 96;
const FRICTION = 26, SWEEP_FRICTION = 21;
const ENDS = 4, STONES_PER_END = 6;
const RED = [198, 40, 52], GOLD = [240, 178, 32];
const DIFFS = {
  rookie:   { label: 'Rookie',   aimErr: 0.020, powErr: 0.055, sweep: 0.35 },
  club:     { label: 'Club',     aimErr: 0.010, powErr: 0.030, sweep: 0.65 },
  champion: { label: 'Champion', aimErr: 0.0045, powErr: 0.014, sweep: 0.92 },
};

function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const speedOf = s => Math.hypot(s.vx, s.vy);
const teamName = t => (t === 0 ? 'You (Red)' : 'Rival (Gold)');

function createGame(seed = 20261229, difficulty = 'club') {
  const rng = mulberry(seed);
  // Deterministic ice pebble + crowd, generated once from the seed.
  const pebble = [], crowd = [];
  for (let i = 0; i < 900; i++)
    pebble.push({ x: ICE.x + rng() * ICE.w, y: ICE.y + rng() * ICE.h, r: 0.6 + rng() * 1.5, a: 0.05 + rng() * 0.13 });
  const coats = [[70,90,140],[150,60,70],[60,130,110],[190,160,90],[110,80,160],[200,200,210],[40,60,90]];
  for (let i = 0; i < 260; i++) {
    const top = i % 2 === 0;
    crowd.push({ x: 14 + rng() * (W - 28), y: top ? 42 + rng() * 22 : H - 78 + rng() * 30,
      c: coats[(rng() * coats.length) | 0], ph: rng() * 6.28 });
  }
  const s = {
    seed, rng, pebble, crowd, difficulty,
    phase: 'menu',           // menu | aim | moving | ai | endScore | over
    time: 0, end: 1, hammer: 1, thrower: 0, thrown: [0, 0],
    stones: [], active: null, score: [0, 0], endScores: [],
    aim: 0, power: 62, spin: 0.55, charging: false, chargeDir: 1,
    sweeping: false, sweepHeat: 0, aiTimer: 0, banner: '', bannerT: 0,
    message: 'Welcome to the sheet. Pick a difficulty and throw!',
    lastShot: '', events: [], particles: [], trails: [],
    stats: { takeouts: 0, draws: 0, guards: 0, hogged: 0, swept: 0, bestDraw: 999 },
    winner: null, muted: false, shotSnapshot: null, touched: false,
  };
  return s;
}

function startMatch(s) {
  s.end = 1; s.score = [0, 0]; s.endScores = []; s.hammer = 1;
  s.winner = null; s.stats = { takeouts: 0, draws: 0, guards: 0, hogged: 0, swept: 0, bestDraw: 999 };
  startEnd(s);
  s.message = 'End 1 — Rival has hammer, so you throw first. Draw to the button!';
}
function startEnd(s) {
  s.stones = []; s.thrown = [0, 0]; s.active = null; s.trails = [];
  s.thrower = 1 - s.hammer;           // non-hammer throws first
  s.phase = s.thrower === 0 ? 'aim' : 'ai';
  s.aiTimer = 1.1; s.aim = 0; s.spin = 0.55; s.power = 62;
  s.banner = 'END ' + s.end + ' OF ' + ENDS; s.bannerT = 1.6;
}
function stonesLeft(s, team) { return STONES_PER_END - s.thrown[team]; }
function liveStones(s) { return s.stones.filter(st => !st.out); }
function shotStone(s) { // closest live stone to the button, or null
  let best = null, bd = 1e9;
  for (const st of liveStones(s)) {
    const d = Math.hypot(st.x - HOUSE_X, st.y - CENTER_Y);
    if (d < HOUSE_R + STONE_R && d < bd) { bd = d; best = st; }
  }
  return best;
}
function scoreEnd(s) {
  const inHouse = liveStones(s)
    .map(st => ({ st, d: Math.hypot(st.x - HOUSE_X, st.y - CENTER_Y) }))
    .filter(o => o.d < HOUSE_R + STONE_R).sort((a, b) => a.d - b.d);
  if (!inHouse.length) return { team: -1, points: 0 };
  const team = inHouse[0].st.team;
  let points = 0;
  for (const o of inHouse) { if (o.st.team === team) points++; else break; }
  return { team, points };
}

// ------------------------------------------------------------ throwing
function powerToSpeed(p) { return 70 + (p / 100) * 190; }   // 70..260 px/s; ~60 draws, ~88 takes out
function speedForDistance(d, sweepBoost = 0) {
  return Math.sqrt(2 * (FRICTION - sweepBoost * 5) * Math.max(0, d));
}
function throwStone(s, team, angle, power, spin) {
  const v = powerToSpeed(power);
  const st = {
    id: s.stones.length, team, x: HACK_X, y: CENTER_Y,
    vx: Math.cos(angle) * v, vy: Math.sin(angle) * v,
    spin, rot: 0, out: false, moving: true, born: s.time,
  };
  // Snapshot for the free-guard-zone rule (first four stones of an end).
  s.shotSnapshot = s.stones.map(o => ({ id: o.id, x: o.x, y: o.y, out: o.out }));
  s.touched = false;
  s.stones.push(st); s.active = st; s.thrown[team]++;
  s.phase = 'moving'; s.sweeping = false; s.sweepHeat = 0;
  s.events.push({ type: 'release', team });
  return st;
}
function playerThrow(s) {
  if (s.phase !== 'aim' || s.thrower !== 0) return null;
  return throwStone(s, 0, s.aim, s.power, s.spin);
}

// AI: pick a target the way a skip would, then throw with human error.
function aiPlan(s) {
  const d = DIFFS[s.difficulty];
  const shot = shotStone(s);
  const mine = liveStones(s).filter(st => st.team === 1);
  const theirs = liveStones(s).filter(st => st.team === 0);
  const lastStone = stonesLeft(s, 1) === 1;
  let kind = 'draw', tx = HOUSE_X, ty = CENTER_Y + (s.rng() < 0.5 ? -14 : 14);
  if (shot && shot.team === 0 && (lastStone || s.rng() < 0.82)) {
    kind = 'takeout'; tx = shot.x; ty = shot.y;              // remove shot stone
  } else if (shot && shot.team === 1 && mine.length >= 1 && s.rng() < 0.45 && !lastStone) {
    kind = 'guard'; tx = 668; ty = CENTER_Y + (shot.y - CENTER_Y) * 0.55; // protect ours
  } else if (theirs.length && s.rng() < 0.3) {
    kind = 'freeze'; tx = HOUSE_X - 34; ty = CENTER_Y;       // sit in front
  }
  const spin = (ty >= CENTER_Y ? 1 : -1) * (0.35 + s.rng() * 0.5);
  const travel = Math.hypot(tx - HACK_X, ty - CENTER_Y);
  // Aim off for the curl the spin will add late in the slide.
  const curlDrift = spin * 52;
  let angle = Math.atan2(ty - curlDrift - CENTER_Y, tx - HACK_X);
  let v = speedForDistance(travel + (kind === 'takeout' ? 210 : kind === 'guard' ? 14 : 0), d.sweep);
  angle += (s.rng() * 2 - 1) * d.aimErr;
  v *= 1 + (s.rng() * 2 - 1) * d.powErr;
  const power = clamp(((v - 70) / 190) * 100, 5, 100);
  return { kind, angle, power, spin };
}
function aiThrow(s) {
  const plan = aiPlan(s);
  s.lastShot = 'Rival calls a ' + plan.kind + '...';
  return throwStone(s, 1, plan.angle, plan.power, plan.spin);
}

// ------------------------------------------------------------ physics
function stepStone(s, st, dt, sweeping) {
  const sp = speedOf(st);
  if (sp <= 0) return;
  const ux = st.vx / sp, uy = st.vy / sp;
  // Curl: lateral acceleration grows as the stone slows (real curling
  // behaviour); sweeping straightens the line and cuts friction.
  const curl = st.spin * 6.0 * clamp(1.18 - sp / 300, 0.12, 1) * (sweeping ? 0.5 : 1);
  st.vx += -uy * curl * dt;
  st.vy += ux * curl * dt;
  const fr = sweeping ? SWEEP_FRICTION : FRICTION;
  const nsp = Math.max(0, speedOf(st) - fr * dt);
  const n = speedOf(st) || 1;
  st.vx = (st.vx / n) * nsp; st.vy = (st.vy / n) * nsp;
  st.x += st.vx * dt; st.y += st.vy * dt;
  st.rot += st.spin * dt * 1.6;
  if (nsp === 0) st.moving = false;
}
function collide(s) {
  const live = liveStones(s);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d === 0 || d >= STONE_R * 2) continue;
    const nx = dx / d, ny = dy / d, overlap = STONE_R * 2 - d;
    a.x -= nx * overlap / 2; a.y -= ny * overlap / 2;
    b.x += nx * overlap / 2; b.y += ny * overlap / 2;
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const along = rvx * nx + rvy * ny;
    if (along < 0) {
      const rest = 0.93, imp = -(1 + rest) * along / 2;
      a.vx -= imp * nx; a.vy -= imp * ny;
      b.vx += imp * nx; b.vy += imp * ny;
      a.moving = speedOf(a) > 0; b.moving = speedOf(b) > 0;
      // Struck stones pick up a whisper of the striker's rotation.
      b.spin = clamp(b.spin + a.spin * 0.25, -1, 1);
      s.touched = true;
      if (Math.abs(along) > 26) {
        s.events.push({ type: 'clack', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.abs(along) });
        for (let k = 0; k < 7; k++) s.particles.push({
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          vx: (s.rng() - 0.5) * 90, vy: (s.rng() - 0.5) * 90,
          life: 0.45, kind: 'chip' });
      }
    }
  }
}
function anyMoving(s) { return liveStones(s).some(st => speedOf(st) > 0.4); }

function settleShot(s) {
  const st = s.active;
  // Hog-line violation: stops short of the far hog without touching.
  if (st && !st.out && st.x < HOG_FAR && !s.touched) {
    st.out = true; s.stats.hogged++;
    s.message = 'Hogged! The stone never crossed the far hog line — removed.';
    s.events.push({ type: 'hog' });
  }
  // Free guard zone: in the first four stones, knocking an opponent
  // guard out restores the guard and removes the thrown stone.
  const totalThrown = s.thrown[0] + s.thrown[1];
  if (totalThrown <= 4 && s.shotSnapshot && st && !st.out) {
    for (const snap of s.shotSnapshot) {
      const o = s.stones[snap.id];
      const wasGuard = !snap.out && snap.x > HOG_FAR && snap.x < HOUSE_X - HOUSE_R;
      if (wasGuard && o.team !== st.team && (o.out || o.x < HOG_FAR || o.y < ICE.y + 4 || o.y > ICE.y + ICE.h - 4)) {
        o.x = snap.x; o.y = snap.y; o.out = false; o.vx = o.vy = 0;
        st.out = true;
        s.message = 'Free-guard-zone foul! Guard restored, thrown stone removed.';
        s.events.push({ type: 'fgz' });
        break;
      }
    }
  }
  for (const o of s.stones) { o.vx = 0; o.vy = 0; o.moving = false; }
  describeShot(s, st);
  s.active = null; s.sweeping = false;
  if (s.thrown[0] >= STONES_PER_END && s.thrown[1] >= STONES_PER_END) {
    const r = scoreEnd(s);
    s.endScores.push(r);
    if (r.team >= 0) s.score[r.team] += r.points;
    s.phase = 'endScore';
    s.banner = r.team < 0 ? 'BLANK END' :
      teamName(r.team).toUpperCase() + ' SCORES ' + r.points;
    s.bannerT = 2.6;
    s.message = 'End ' + s.end + ' done. Score — You ' + s.score[0] +
      ' : ' + s.score[1] + ' Rival. Click / Space to continue.';
    s.events.push({ type: 'end', team: r.team, points: r.points });
    // Hammer passes to the team that did not score; blank keeps it.
    if (r.team >= 0) s.hammer = 1 - r.team;
    return;
  }
  s.thrower = 1 - s.thrower;
  s.phase = s.thrower === 0 ? 'aim' : 'ai';
  s.aiTimer = 1.15;
  if (s.phase === 'aim') {
    const shot = shotStone(s);
    s.message = shot && shot.team === 1
      ? 'Rival sits shot stone. Take it out, or draw around it!'
      : 'Your stone. Aim with the mouse, Q/E for spin, hold Space for power.';
  }
}
function describeShot(s, st) {
  if (!st || st.out) { if (!s.message.startsWith('Free')) s.lastShot = s.message; return; }
  const d = Math.hypot(st.x - HOUSE_X, st.y - CENTER_Y);
  const inHouse = d < HOUSE_R + STONE_R;
  const guard = st.x > HOG_FAR && st.x < HOUSE_X - HOUSE_R && Math.abs(st.y - CENTER_Y) < 120;
  if (inHouse && st.team === 0) {
    s.stats.draws++; s.stats.bestDraw = Math.min(s.stats.bestDraw, Math.round(d));
  }
  if (guard && st.team === 0) s.stats.guards++;
  const knockedOut = s.shotSnapshot
    ? s.shotSnapshot.filter(snap => !snap.out && s.stones[snap.id].out &&
        s.stones[snap.id].team !== st.team).length : 0;
  if (knockedOut && st.team === 0) s.stats.takeouts += knockedOut;
  s.lastShot = knockedOut
    ? teamName(st.team) + ' takeout! ' + knockedOut + ' stone' + (knockedOut > 1 ? 's' : '') + ' removed.'
    : inHouse ? teamName(st.team) + ' draw stops ' + Math.round(d) + 'px from the button.'
    : guard ? teamName(st.team) + ' lays a guard in front of the house.'
    : st.x > HOUSE_X + HOUSE_R ? teamName(st.team) + ' slides through the house — too heavy!'
    : teamName(st.team) + ' stone comes up short of the house.';
}
function nextAfterEnd(s) {
  if (s.phase !== 'endScore') return;
  if (s.end >= ENDS) {
    s.phase = 'over';
    s.winner = s.score[0] === s.score[1] ? -1 : (s.score[0] > s.score[1] ? 0 : 1);
    s.banner = s.winner < 0 ? 'A DRAW ON THE ICE' :
      s.winner === 0 ? 'YOU WIN THE BONSPIEL!' : 'RIVAL TAKES THE BONSPIEL';
    s.bannerT = 99;
    for (let i = 0; i < 140; i++) s.particles.push({
      x: s.rng() * W, y: -20 - s.rng() * 160, vx: (s.rng() - 0.5) * 40,
      vy: 50 + s.rng() * 80, life: 3.4, kind: 'confetti',
      c: [RED, GOLD, [70, 140, 220], [240, 240, 245]][i % 4] });
    s.events.push({ type: 'over', winner: s.winner });
    return;
  }
  s.end++; startEnd(s);
  s.message = 'End ' + s.end + ' — ' + teamName(1 - s.hammer) + ' throws first.';
}

// ------------------------------------------------------------ update
function update(s, input, dt) {
  s.time += dt;
  if (s.bannerT > 0 && s.phase !== 'over') s.bannerT -= dt;
  for (const p of s.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'confetti') { p.vy += 26 * dt; p.vx += Math.sin(s.time * 3 + p.y * 0.05) * 22 * dt; }
  }
  s.particles = s.particles.filter(p => p.life > 0 && p.y < H + 30);
  if (s.phase === 'ai') {
    s.aiTimer -= dt;
    if (s.aiTimer <= 0) aiThrow(s);
    return;
  }
  if (s.phase !== 'moving') return;
  // Sweeping: player holds mouse/S for own stone; AI sweeps its own
  // with skill by difficulty (and only while it helps: stone short).
  const st = s.active;
  let sweeping = false;
  if (st && !st.out) {
    if (st.team === 0) sweeping = !!(input && input.sweep);
    else sweeping = DIFFS[s.difficulty].sweep > s.rng() && st.x < HOUSE_X - 60;
  }
  s.sweeping = sweeping;
  if (sweeping) {
    s.sweepHeat = Math.min(1, s.sweepHeat + dt * 2.2);
    if (st.team === 0) s.stats.swept += dt;
    for (let i = 0; i < 2; i++) s.particles.push({
      x: st.x + 14, y: st.y + (s.rng() - 0.5) * 22,
      vx: 40 + s.rng() * 70, vy: (s.rng() - 0.5) * 70, life: 0.35, kind: 'spray' });
  } else s.sweepHeat = Math.max(0, s.sweepHeat - dt * 1.6);
  const sub = 4, h = dt / sub;
  for (let i = 0; i < sub; i++) {
    for (const o of liveStones(s)) if (speedOf(o) > 0)
      stepStone(s, o, h, sweeping && o === st);
    collide(s);
    for (const o of liveStones(s)) {
      if (o.x > ICE.x + ICE.w + 6 || o.y < ICE.y - 2 || o.y > ICE.y + ICE.h + 2) {
        o.out = true; o.vx = o.vy = 0;
        s.events.push({ type: 'out', team: o.team });
      }
    }
  }
  if (st && !st.out && s.time * 60 % 2 < 1)
    s.trails.push({ x: st.x, y: st.y, life: 1.1 });
  for (const t of s.trails) t.life -= dt;
  s.trails = s.trails.filter(t => t.life > 0);
  if (!anyMoving(s)) settleShot(s);
}
// Ghost trajectory for the aim preview (no collisions: stops at contact).
function previewPath(s) {
  const ghost = { x: HACK_X, y: CENTER_Y, spin: s.spin, rot: 0, out: false,
    vx: Math.cos(s.aim) * powerToSpeed(s.power), vy: Math.sin(s.aim) * powerToSpeed(s.power) };
  const pts = [], h = 1 / 60;
  for (let i = 0; i < 60 * 14 && speedOf(ghost) > 0; i++) {
    stepStone(s, ghost, h, false);
    if (i % 9 === 0) pts.push({ x: ghost.x, y: ghost.y });
    if (liveStones(s).some(o => Math.hypot(o.x - ghost.x, o.y - ghost.y) < STONE_R * 2)) {
      pts.push({ x: ghost.x, y: ghost.y, hit: true }); break;
    }
    if (ghost.x > ICE.x + ICE.w) break;
  }
  pts.push({ x: ghost.x, y: ghost.y, end: true });
  return pts;
}

// ------------------------------------------------------------ scene
const C = (r, g, b, a = 1) => [r, g, b, a];
function buildScene(s) {
  const p = [];
  const rect = (x, y, w, h, c) => p.push({ t: 'rect', x, y, w, h, c });
  const grad = (x, y, w, h, c1, c2) => p.push({ t: 'grad', x, y, w, h, c1, c2 });
  const circ = (x, y, r, c) => p.push({ t: 'circle', x, y, r, c });
  const ring = (x, y, r, w, c) => p.push({ t: 'ring', x, y, r, w, c });
  const line = (x1, y1, x2, y2, w, c) => p.push({ t: 'line', x1, y1, x2, y2, w, c });
  const text = (x, y, str, size, c, align = 'center') =>
    p.push({ t: 'text', x, y, s: str, size, c, align });
  // Arena: dark stands, bouncing crowd, boards with banners.
  grad(0, 0, W, H, C(16, 22, 44), C(8, 12, 28));
  for (const f of s.crowd) {
    const bob = Math.sin(s.time * 2.4 + f.ph) * 1.6;
    circ(f.x, f.y + bob, 5.2, C(f.c[0], f.c[1], f.c[2], 0.9));
    circ(f.x, f.y - 6 + bob, 3.1, C(232, 196, 168, 0.95));
  }
  rect(0, 70, W, 12, C(30, 70, 140)); rect(0, H - 82, W, 12, C(30, 70, 140));
  text(150, 80, 'HURRY HARD!', 11, C(255, 255, 255, 0.92), 'left');
  text(W - 150, 80, 'GRANITE CUP FINAL', 11, C(255, 220, 120, 0.92), 'right');
  // Ice sheet with sheen, pebble, lines and the house.
  grad(ICE.x, ICE.y, ICE.w, ICE.h, C(214, 233, 248), C(168, 205, 236));
  for (const q of s.pebble) circ(q.x, q.y, q.r, C(255, 255, 255, q.a));
  for (let i = 0; i < 6; i++) rect(ICE.x + i * 148, ICE.y, 74, ICE.h, C(255, 255, 255, 0.07));
  line(884, ICE.y, 884, ICE.y + ICE.h, 3, C(90, 130, 180, 0.6));
  text(430, CENTER_Y + 128, 'GRANITE CUP', 34, C(70, 120, 185, 0.16));
  line(ICE.x, CENTER_Y, ICE.x + ICE.w, CENTER_Y, 2, C(90, 130, 180, 0.55));
  line(HOG_NEAR, ICE.y, HOG_NEAR, ICE.y + ICE.h, 5, C(40, 90, 170, 0.8));
  line(HOG_FAR, ICE.y, HOG_FAR, ICE.y + ICE.h, 5, C(40, 90, 170, 0.8));
  line(TEE_X, ICE.y, TEE_X, ICE.y + ICE.h, 2, C(90, 130, 180, 0.6));
  line(HACK_X, CENTER_Y - 26, HACK_X, CENTER_Y + 26, 7, C(60, 60, 70));
  text(HOG_FAR + 26, ICE.y + 16, 'HOG', 11, C(40, 90, 170, 0.85));
  text(HOUSE_X, ICE.y + ICE.h - 8, 'HOUSE', 11, C(120, 40, 50, 0.8));
  circ(HOUSE_X, CENTER_Y, HOUSE_R + 5, C(255, 255, 255, 0.35));
  circ(HOUSE_X, CENTER_Y, HOUSE_R, C(198, 40, 52));
  circ(HOUSE_X, CENTER_Y, 64, C(245, 248, 252));
  circ(HOUSE_X, CENTER_Y, 32, C(38, 84, 168));
  circ(HOUSE_X, CENTER_Y, 12, C(245, 248, 252));
  ring(HOUSE_X, CENTER_Y, HOUSE_R, 2, C(120, 20, 30, 0.6));
  // Aim preview: dotted ghost line + landing marker.
  if (s.phase === 'aim') {
    const pts = previewPath(s);
    pts.forEach((q, i) => {
      if (q.end) { ring(q.x, q.y, STONE_R, 2.5, C(30, 70, 150, 0.9));
        ring(q.x, q.y, 4, 2, C(198, 40, 52, 0.9)); }
      else circ(q.x, q.y, q.hit ? 6 : 3.6, C(30, 70, 150, 0.4 + 0.45 * (i / pts.length)));
    });
    // The stone in the hack, handle turned by chosen spin.
    drawStone(p, { x: HACK_X, y: CENTER_Y, team: 0, rot: s.spin * 0.9 }, s);
  }
  if (s.phase === 'ai') drawStone(p, { x: HACK_X, y: CENTER_Y, team: 1, rot: -0.5 }, s);
  // Trails, stones (shadow first), sweeping brooms, particles.
  for (const t of s.trails) circ(t.x, t.y, 9 * t.life, C(255, 255, 255, 0.16 * t.life));
  const shot = shotStone(s);
  for (const st of s.stones) if (!st.out) drawStone(p, st, s, shot === st);
  if (s.phase === 'moving' && s.active && !s.active.out) {
    const st = s.active;
    if (s.sweeping) for (const side of [-1, 1]) {
      const bx = st.x + 26, by = st.y + side * 20 + Math.sin(s.time * 26) * 7;
      line(bx, by, bx + 34, by + side * 30, 4, C(140, 95, 50));
      rect(bx - 4, by - 5, 12, 10, C(240, 200, 70));
    }
    text(st.x, st.y - 34, s.sweeping ? 'HURRY! HURRY!' :
      (st.team === 0 ? 'HOLD MOUSE / S TO SWEEP' : ''), 12,
      C(180, 30, 40, s.sweeping ? 1 : 0.75));
  }
  for (const q of s.particles) {
    if (q.kind === 'confetti') rect(q.x, q.y, 6, 4, C(q.c[0], q.c[1], q.c[2], clamp(q.life, 0, 1)));
    else circ(q.x, q.y, q.kind === 'spray' ? 2.2 : 2.8, C(255, 255, 255, clamp(q.life * 1.6, 0, 0.9)));
  }
  drawHud(s, { rect, grad, circ, ring, line, text });
  if (s.phase === 'menu') drawMenu(s, { rect, grad, circ, ring, line, text });
  if (s.bannerT > 0 && s.phase !== 'menu') {
    rect(W / 2 - 300, 108, 600, 52, C(10, 16, 36, 0.82));
    ring(W / 2, 134, 1, 1, C(0, 0, 0, 0));
    text(W / 2, 143, s.banner, 30, C(255, 226, 130));
  }
  return p;
}
function drawStone(p, st, s, isShot = false) {
  const col = st.team === 0 ? RED : GOLD;
  p.push({ t: 'circle', x: st.x + 4, y: st.y + 6, r: STONE_R, c: C(40, 70, 110, 0.35) });
  p.push({ t: 'circle', x: st.x, y: st.y, r: STONE_R, c: C(96, 104, 116) });
  p.push({ t: 'circle', x: st.x - 3, y: st.y - 4, r: STONE_R * 0.72, c: C(150, 158, 170) });
  p.push({ t: 'ring', x: st.x, y: st.y, r: STONE_R - 1.5, w: 3, c: C(64, 70, 82) });
  p.push({ t: 'circle', x: st.x, y: st.y, r: 8.5, c: C(col[0], col[1], col[2]) });
  const hx = Math.cos(st.rot || 0), hy = Math.sin(st.rot || 0);
  p.push({ t: 'line', x1: st.x - hx * 9, y1: st.y - hy * 9,
    x2: st.x + hx * 9, y2: st.y + hy * 9, w: 4.5, c: C(245, 245, 248) });
  p.push({ t: 'circle', x: st.x + hx * 9, y: st.y + hy * 9, r: 3.4, c: C(245, 245, 248) });
  if (isShot) p.push({ t: 'ring', x: st.x, y: st.y, r: STONE_R + 5 + Math.sin(s.time * 5) * 1.5,
    w: 2.5, c: C(255, 226, 80, 0.95) });
}
function drawHud(s, d) {
  // Top scoreboard strip.
  d.rect(0, 0, W, 34, C(8, 12, 28, 0.88));
  d.text(18, 23, 'YOU ' + s.score[0], 17, C(255, 120, 130), 'left');
  d.text(W - 18, 23, s.score[1] + ' RIVAL', 17, C(255, 205, 90), 'right');
  const ends = s.endScores.map((r, i) =>
    'E' + (i + 1) + ':' + (r.team < 0 ? '-' : (r.team === 0 ? 'R' : 'G') + r.points)).join('  ');
  d.text(W / 2, 23, 'END ' + Math.min(s.end, ENDS) + '/' + ENDS +
    (ends ? '   ' + ends : '') + '   HAMMER: ' + (s.hammer === 0 ? 'YOU' : 'RIVAL'),
    15, C(235, 242, 252));
  // Stones remaining as pips.
  for (let t = 0; t < 2; t++) for (let i = 0; i < STONES_PER_END; i++) {
    const x = t === 0 ? 120 + i * 20 : W - 120 - i * 20;
    d.circ(x, 17, 6.5, i < stonesLeft(s, t)
      ? C(...(t === 0 ? RED : GOLD)) : C(90, 100, 120, 0.5));
  }
  // Bottom message + last shot.
  d.rect(0, H - 40, W, 40, C(8, 12, 28, 0.88));
  d.text(W / 2, H - 24, s.message, 15, C(235, 242, 252));
  if (s.lastShot) d.text(W / 2, H - 7, s.lastShot, 12, C(170, 190, 220));
  // Aim panel: power bar, spin dial, angle readout.
  if (s.phase === 'aim') {
    d.rect(52, H - 188, 250, 96, C(10, 16, 36, 0.85));
    d.text(66, H - 164, 'POWER', 13, C(255, 255, 255), 'left');
    d.rect(66, H - 156, 222, 16, C(50, 60, 84));
    const pw = s.power / 100;
    d.rect(66, H - 156, 222 * pw, 16,
      pw < 0.55 ? C(70, 190, 120) : pw < 0.8 ? C(245, 200, 70) : C(230, 70, 60));
    for (const mark of [0.25, 0.5, 0.75])
      d.line(66 + 222 * mark, H - 156, 66 + 222 * mark, H - 140, 2, C(255, 255, 255, 0.7));
    d.text(66, H - 122, 'SPIN ' + (s.spin < -0.05 ? 'LEFT ' : s.spin > 0.05 ? 'RIGHT ' : 'NONE ') +
      Math.abs(s.spin).toFixed(2), 13, C(255, 255, 255), 'left');
    d.line(196, H - 126, 286, H - 126, 3, C(90, 105, 135));
    d.circ(241 + s.spin * 45, H - 126, 7, C(255, 226, 80));
    d.text(66, H - 100, 'AIM ' + (s.aim * 57.3).toFixed(1) + ' DEG   HOLD SPACE = POWER',
      12, C(190, 210, 235), 'left');
  }
  if (s.phase === 'moving' && s.sweepHeat > 0.03) {
    d.rect(W / 2 - 110, H - 66, 220, 12, C(50, 60, 84, 0.9));
    d.rect(W / 2 - 110, H - 66, 220 * s.sweepHeat, 12, C(255, 170, 60));
    d.text(W / 2, H - 72, 'SWEEP HEAT', 11, C(255, 220, 160));
  }
}
function drawMenu(s, d) {
  d.rect(W / 2 - 330, 120, 660, 400, C(10, 16, 36, 0.9));
  d.text(W / 2, 182, 'HURRY HARD!', 54, C(255, 226, 130));
  d.text(W / 2, 214, 'A FULL CURLING MATCH ON ONE SHEET OF ICE', 16, C(210, 228, 248));
  const lines = [
    '4 ends, 6 stones each. Closest stone to the button scores;',
    'only one team scores per end. Hammer passes to the loser.',
    '',
    'MOUSE aims - Q / E set spin (curl) - HOLD SPACE charges power,',
    'release to throw. While your stone slides, HOLD MOUSE or S',
    'to sweep: sweeping makes it travel farther and straighter.',
    '',
    'Watch the hog line, respect the free guard zone, and call',
    'takeouts when the rival sits shot. Difficulty: 1 Rookie,',
    '2 Club, 3 Champion. Press ENTER or click THROW to start.',
  ];
  lines.forEach((ln, i) => d.text(W / 2, 252 + i * 24, ln, 16, C(235, 242, 252)));
  d.text(W / 2, 502, 'DIFFICULTY: ' + DIFFS[s.difficulty].label.toUpperCase(), 18, C(255, 205, 90));
}

const api = { W, H, ICE, HOUSE_X, CENTER_Y, HOG_FAR, STONE_R, HOUSE_R, ENDS,
  STONES_PER_END, DIFFS, createGame, startMatch, startEnd, throwStone,
  playerThrow, aiPlan, aiThrow, update, previewPath, scoreEnd, shotStone,
  stonesLeft, liveStones, buildScene, powerToSpeed, speedForDistance,
  nextAfterEnd, settleShot };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.Curling = api;
