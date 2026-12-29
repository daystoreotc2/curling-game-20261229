// Hurry Hard! — headless front door.
//   node main.ts              play a full bot-vs-rival match, report it,
//                             then hand in game/ + screenshots + dossier
//   node main.ts --serve [p]  serve the browser game (default :8082)
//   node main.ts --shots dir  write only the four screenshots to dir
// Node stdlib only. Screenshots are software renders of the game's own
// buildScene() primitives from real simulated states (menu, aiming with
// the ghost line, a swept stone mid-slide, the bonspiel verdict), so
// they show the real game, not mock art.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { buildDossier } from './vendor/makefun-game.ts';

const require = createRequire(import.meta.url);
const G = require('./game/game.js');
const here = dirname(fileURLToPath(import.meta.url));
const args: string[] = process.argv.slice(2);
const argValue = (flag: string): string | null => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};
const STEP = 1 / 60;

// A bot skip for the red team: same target logic the rival uses, thrown
// for team 0 by temporarily reading the board from red's side is overkill
// — instead the bot draws/takes out with the public physics helpers.
function botThrow(s: any): void {
  const shot = G.shotStone(s);
  let tx = G.HOUSE_X, ty = G.CENTER_Y, extra = 4;
  if (shot && shot.team === 1) { tx = shot.x; ty = shot.y; extra = 200; }
  const spin = ty >= G.CENTER_Y ? 0.5 : -0.5;
  const angle = Math.atan2(ty - spin * 52 - G.CENTER_Y, tx - 118);
  const v = G.speedForDistance(Math.hypot(tx - 118, ty - G.CENTER_Y) + extra, 0.8);
  const power = Math.max(5, Math.min(100, ((v - 70) / 190) * 100));
  s.aim = angle; s.power = power; s.spin = spin;
  G.playerThrow(s);
}
function playMatch(seed = 20261229): any {
  const s = G.createGame(seed, 'club');
  G.startMatch(s);
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 60 * 900) {
    if (s.phase === 'aim') botThrow(s);
    else if (s.phase === 'endScore') {
      console.log('  End ' + s.end + ' scored. Running total — You ' +
        s.score[0] + ' : ' + s.score[1] + ' Rival.');
      G.nextAfterEnd(s);
    } else G.update(s, { sweep: s.active && s.active.team === 0 && s.active.x < 700 }, STEP);
  }
  return s;
}
function narrate(): void {
  console.log('HURRY HARD! — bot bonspiel report\n');
  const s = playMatch();
  console.log('\nFinal: You ' + s.score[0] + ' : ' + s.score[1] + ' Rival — ' +
    (s.winner === 0 ? 'bot wins the bonspiel' : s.winner === 1 ? 'rival wins' : 'a draw') +
    '. Takeouts ' + s.stats.takeouts + ', draws in house ' + s.stats.draws +
    ', guards ' + s.stats.guards + ', hogged ' + s.stats.hogged +
    ', best draw ' + (s.stats.bestDraw === 999 ? 'n/a' : s.stats.bestDraw + 'px from button') + '.');
}

// ------------------------------------------------------- PNG rasteriser
type RGBA = number[];
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
// 5x7 bitmap font (uppercase; lowercase folds up) for HUD text.
const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '.#.#.', '..#..', '..#..', '..#..', '.#.#.', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '#####'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '(': ['...##', '..#..', '.#...', '.#...', '.#...', '..#..', '...##'],
  ')': ['##...', '..#..', '...#.', '...#.', '...#.', '..#..', '##...'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '%': ['##..#', '##.#.', '....#', '...#.', '..#..', '.#...', '#..##'],
};
function renderPng(prims: any[]): Buffer {
  const W = G.W, H = G.H;
  const px = new Uint8ClampedArray(W * H * 3);
  const blend = (x: number, y: number, c: RGBA) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const a = c.length > 3 ? c[3] : 1, i = (y * W + x) * 3;
    px[i] = c[0] * a + px[i] * (1 - a);
    px[i + 1] = c[1] * a + px[i + 1] * (1 - a);
    px[i + 2] = c[2] * a + px[i + 2] * (1 - a);
  };
  const span = (y: number, x0: number, x1: number, c: RGBA) => {
    if (y < 0 || y >= H) return;
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++)
      blend(x, y, c);
  };
  const segDist = (x: number, y: number, x1: number, y1: number,
                   x2: number, y2: number) => {
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  };
  for (const q of prims) {
    if (q.t === 'rect') {
      for (let y = Math.floor(q.y); y < q.y + q.h; y++) span(y, q.x, q.x + q.w - 1, q.c);
    } else if (q.t === 'grad') {
      for (let y = Math.floor(q.y); y < q.y + q.h; y++) {
        const t = Math.max(0, Math.min(1, (y - q.y) / q.h));
        const c = [0, 1, 2].map(i => q.c1[i] + (q.c2[i] - q.c1[i]) * t);
        if (q.c1.length > 3 || q.c2.length > 3)
          c.push((q.c1[3] ?? 1) + ((q.c2[3] ?? 1) - (q.c1[3] ?? 1)) * t);
        span(y, q.x, q.x + q.w - 1, c);
      }
    } else if (q.t === 'circle' || q.t === 'ring') {
      const outer = q.t === 'ring' ? q.r + q.w / 2 : q.r;
      const inner = q.t === 'ring' ? Math.max(0, q.r - q.w / 2) : 0;
      for (let y = Math.floor(q.y - outer); y <= Math.ceil(q.y + outer); y++) {
        const dy = y + 0.5 - q.y;
        if (Math.abs(dy) > outer) continue;
        const xo = Math.sqrt(outer * outer - dy * dy);
        if (inner > 0 && Math.abs(dy) < inner) {
          const xi = Math.sqrt(inner * inner - dy * dy);
          span(y, q.x - xo, q.x - xi, q.c);
          span(y, q.x + xi, q.x + xo, q.c);
        } else span(y, q.x - xo, q.x + xo, q.c);
      }
    } else if (q.t === 'line') {
      const x0 = Math.min(q.x1, q.x2) - q.w, x1 = Math.max(q.x1, q.x2) + q.w;
      const y0 = Math.min(q.y1, q.y2) - q.w, y1 = Math.max(q.y1, q.y2) + q.w;
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++)
        for (let x = Math.floor(x0); x <= Math.ceil(x1); x++)
          if (segDist(x + 0.5, y + 0.5, q.x1, q.y1, q.x2, q.y2) <= q.w / 2)
            blend(x, y, q.c);
    } else if (q.t === 'text') {
      const str = String(q.s).toUpperCase();
      const scale = q.size / 11, adv = 6 * scale;
      let x0 = q.x;
      if (q.align === 'center') x0 = q.x - (str.length * adv) / 2;
      else if (q.align === 'right') x0 = q.x - str.length * adv;
      const y0 = q.y - 7 * scale;
      for (let ci = 0; ci < str.length; ci++) {
        const glyph = FONT[str[ci]] || FONT['?'];
        for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) {
          if (glyph[gy][gx] !== '#') continue;
          const bx = x0 + ci * adv + gx * scale, by = y0 + gy * scale;
          for (let y = Math.floor(by); y < by + scale; y++)
            span(y, bx, bx + scale - 0.4, q.c);
        }
      }
    }
  }
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++)
    Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- screenshots
function place(s: any, team: number, x: number, y: number, rot = 0.6): void {
  s.stones.push({ id: s.stones.length, team, x, y, vx: 0, vy: 0,
    spin: 0.4, rot, out: false, moving: false, born: 0 });
}
function screenshots(): { name: string; png: Buffer }[] {
  const menu = G.createGame(20261229, 'club');

  const aim = G.createGame(20261229, 'club');
  G.startMatch(aim);
  place(aim, 1, 758, 306, -0.4); place(aim, 0, 700, 352, 0.9);
  place(aim, 1, 668, 318, 0.2);  // rival guard in front
  aim.thrown = [1, 2]; aim.phase = 'aim'; aim.bannerT = 0;
  aim.aim = -0.035; aim.power = 74; aim.spin = 0.65;
  aim.message = 'Rival sits shot behind a guard. Curl around it, or take it out!';
  aim.lastShot = 'Rival draw stops 19px from the button.';

  const slide = G.createGame(20261229, 'club');
  G.startMatch(slide);
  place(slide, 1, 766, 330, -0.4); place(slide, 0, 714, 282, 0.9);
  slide.thrown = [1, 1]; slide.bannerT = 0;
  slide.aim = -0.02; slide.power = 78; slide.spin = 0.7;
  G.playerThrow(slide);
  for (let i = 0; i < 60 * 4 && slide.active && slide.active.x < 540; i++) G.update(slide, { sweep: true }, STEP);
  slide.message = 'Sweeping carries the stone farther and straighter.';

  const over = G.createGame(20261229, 'club');
  G.startMatch(over);
  place(over, 0, 770, 318, 0.5); place(over, 0, 744, 344, 1.1);
  place(over, 1, 802, 296, -0.7); place(over, 0, 706, 300, 0.2);
  place(over, 1, 668, 336, 0.8);
  over.end = 4; over.score = [7, 5];
  over.endScores = [{ team: 0, points: 2 }, { team: 1, points: 3 },
    { team: 0, points: 3 }, { team: 0, points: 2 }];
  over.thrown = [6, 6]; over.phase = 'endScore';
  G.nextAfterEnd(over);
  for (let i = 0; i < 50; i++) G.update(over, {}, STEP);
  over.message = 'Final score — You 7 : 5 Rival. Press Enter for a rematch.';
  over.lastShot = 'Takeouts 3, draws in house 9, best draw 6px from button.';

  const shots: [string, any][] = [
    ['01-menu.png', menu],
    ['02-aiming-the-draw.png', aim],
    ['03-hurry-hard-sweep.png', slide],
    ['04-bonspiel-verdict.png', over],
  ];
  return shots.map(([name, state]) => ({
    name, png: renderPng(G.buildScene(state)),
  }));
}

// --------------------------------------------------------- dossier hand-in
function writeOutput(): void {
  const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  copyFileSync(join(here, 'game', 'index.html'), join(out, 'game', 'index.html'));
  copyFileSync(join(here, 'game', 'game.js'), join(out, 'game', 'game.js'));
  for (const shot of screenshots())
    writeFileSync(join(out, 'screenshots', shot.name), shot.png);
  const dossier = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('dossier: wrote ' + join(out, 'dossier.json') + ' (' +
    dossier.length + ' bytes, game/ + 4 screenshots)');
}

function serve(port: number): void {
  const types: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript',
  };
  createServer(async (req, res) => {
    const path = (req.url || '/').split('?')[0];
    const file = path === '/' ? 'game/index.html' : 'game' + path;
    try {
      const body = await readFile(join(here, file));
      const ext = file.slice(file.lastIndexOf('.'));
      res.writeHead(200, { 'content-type': types[ext] || 'text/plain' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  }).listen(port, () =>
    console.log('Hurry Hard! at http://localhost:' + port + '/'));
}

if (args.includes('--serve')) {
  const p = Number(argValue('--serve'));
  serve(Number.isFinite(p) && p > 0 ? p : 8082);
} else if (args.includes('--shots')) {
  const dir = argValue('--shots') || '/tmp/curling-shots';
  mkdirSync(dir, { recursive: true });
  for (const shot of screenshots()) {
    writeFileSync(join(dir, shot.name), shot.png);
    console.log('shot: ' + join(dir, shot.name) + ' (' + shot.png.length + ' bytes)');
  }
} else {
  narrate();
  writeOutput();
}
