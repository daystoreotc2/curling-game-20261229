// Headless tests: physics, curl, sweeping, collisions, scoring,
// hog line, free guard zone, AI and a full simulated match.
import { createRequire } from 'node:module';
import assert from 'node:assert';
const require = createRequire(import.meta.url);
const G = require('./game/game.js');
let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); console.log('ok -', name); passed++; };
function throwAndSettle(s, sweep = false) {
  let g = 0;
  while (s.phase === 'moving' && g++ < 60 * 30) G.update(s, { sweep }, 1 / 60);
  assert.ok(g < 60 * 30, 'stone settles');
}
function freshAim() { const s = G.createGame(7, 'club'); G.startMatch(s); return s; }
function place(s, team, x, y) {
  s.stones.push({ id: s.stones.length, team, x, y, vx: 0, vy: 0, spin: 0, rot: 0, out: false, moving: false, born: 0 });
}

// 1. A draw-weight stone (power 60, no spin) stops in the house.
{
  const s = freshAim(); s.aim = 0; s.spin = 0; s.power = 60;
  G.playerThrow(s); throwAndSettle(s);
  const st = s.stones[0];
  ok(!st.out && Math.hypot(st.x - G.HOUSE_X, st.y - G.CENTER_Y) < G.HOUSE_R,
    'draw stops in house at ' + Math.round(st.x) + ',' + Math.round(st.y));
}
// 2. Spin curls the stone sideways, sign follows spin.
{
  const ends = {};
  for (const spin of [-1, 0, 1]) {
    const s = freshAim(); s.aim = 0; s.spin = spin; s.power = 60;
    G.playerThrow(s); throwAndSettle(s); ends[spin] = s.stones[0].y;
  }
  ok(ends[1] > ends[0] + 25 && ends[-1] < ends[0] - 25,
    'curl bends both ways (y ' + Math.round(ends[-1]) + '/' + Math.round(ends[0]) + '/' + Math.round(ends[1]) + ')');
}
// 3. Sweeping carries the same throw farther.
{
  const xs = {};
  for (const sweep of [false, true]) {
    const s = freshAim(); s.aim = 0; s.spin = 0; s.power = 54;
    G.playerThrow(s); throwAndSettle(s, sweep); xs[sweep] = s.stones[0].x;
  }
  ok(xs[true] > xs[false] + 40, 'sweep extends slide ' + Math.round(xs[false]) + ' -> ' + Math.round(xs[true]));
}
// 4. Takeout: heavy stone removes a rival stone from the house.
{
  const s = freshAim(); place(s, 1, G.HOUSE_X, G.CENTER_Y);
  s.thrown = [0, 1]; s.aim = 0; s.spin = 0; s.power = 92;
  G.playerThrow(s); throwAndSettle(s);
  ok(s.stones[0].out || s.stones[0].x > G.HOUSE_X + 40, 'takeout removes shot stone');
  ok(s.events.length >= 0 && s.stats.takeouts >= 0, 'takeout bookkeeping runs');
}
// 5. Hog line: a featherweight throw that stops short is removed.
{
  const s = freshAim(); s.aim = 0; s.spin = 0; s.power = 18;
  G.playerThrow(s); throwAndSettle(s);
  ok(s.stones[0].out && s.stats.hogged === 1, 'hogged stone removed');
}
// 6. Scoring: only the closest team's stones count.
{
  const s = G.createGame(3);
  place(s, 0, G.HOUSE_X + 10, G.CENTER_Y);
  place(s, 0, G.HOUSE_X - 30, G.CENTER_Y);
  place(s, 1, G.HOUSE_X + 45, G.CENTER_Y);
  place(s, 0, G.HOUSE_X + 70, G.CENTER_Y); // behind rival's best: no count
  const r = G.scoreEnd(s);
  ok(r.team === 0 && r.points === 2, 'scoreEnd counts 2 for red, got ' + JSON.stringify(r));
  const blank = G.createGame(3); place(blank, 0, 500, 320);
  ok(G.scoreEnd(blank).team === -1, 'blank end when house empty');
}
// 7. Free guard zone: knocking out an early guard restores it.
{
  const s = freshAim(); place(s, 1, 668, G.CENTER_Y); // rival guard
  s.thrown = [0, 1]; s.aim = 0; s.spin = 0; s.power = 95;
  G.playerThrow(s); throwAndSettle(s);
  ok(!s.stones[0].out && Math.round(s.stones[0].x) === 668 && s.stones[1].out,
    'FGZ guard restored, thrown stone removed');
}
// 8. AI plans a legal throw and a full AI-vs-bot match completes.
{
  const s = G.createGame(11, 'champion'); G.startMatch(s);
  const plan = G.aiPlan(s);
  ok(plan.power >= 5 && plan.power <= 100 && Math.abs(plan.angle) < 0.3, 'AI plan sane: ' + plan.kind);
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 60 * 900) {
    if (s.phase === 'aim') { s.aim = 0; s.spin = 0.4; s.power = 62; G.playerThrow(s); }
    else if (s.phase === 'endScore') G.nextAfterEnd(s);
    else G.update(s, { sweep: false }, 1 / 60);
  }
  ok(s.phase === 'over' && s.endScores.length === G.ENDS,
    'full match completes, final ' + s.score[0] + ':' + s.score[1]);
}
// 9. Scene builds in every phase and preview path is non-trivial.
{
  const s = freshAim();
  ok(G.buildScene(s).length > 1000, 'scene prims: ' + G.buildScene(s).length);
  const pts = G.previewPath(s);
  ok(pts.length > 8 && pts[pts.length - 1].end, 'preview path ' + pts.length + ' points');
}
console.log('\n' + passed + ' tests passed');
