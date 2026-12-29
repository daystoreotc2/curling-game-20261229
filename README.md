# Hurry Hard! — Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/daystoreotc2/curling-game-20261229/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/daystoreotc2/curling-game-20261229/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete curling match on one sheet of ice: 4 ends, 6 stones per team
per end, hammer passing to the team that did not score, hog-line and
free-guard-zone rules, and a skip AI that draws, guards, freezes and
takes out at three difficulties.

## Play

Open `game/index.html` in a browser, or serve it:

```sh
node main.ts --serve        # http://localhost:8082/
```

- **Mouse** aims; **Q / E** set spin — spin curls the stone sideways,
  more as it slows, exactly when a draw needs to bend around a guard.
- **Hold Space** to charge power, release to throw (or use the sliders
  and Throw button). Around 60 power draws to the button; high 80s
  takes a stone out.
- While your stone slides, **hold mouse or S to sweep**: sweeping cuts
  friction and straightens the curl, so a stone that looked short can
  be carried into the house. The sweep-heat meter shows your effort.
- Only the team closest to the button scores, one point per stone
  closer than the rival's best. Blank ends keep the hammer.
- Difficulty: 1 Rookie, 2 Club, 3 Champion. M toggles sound.

Everything is procedural — pebbled ice, granite stones with turning
handles, a bouncing crowd, ice spray, confetti, and synthesized stone
rumble / granite clack / crowd swell via WebAudio. No assets, no
dependencies, works offline.

## Headless

```sh
node main.ts     # bot plays a full match, writes game/ + screenshots/
                 # + dossier.json to $MAKEFUN_OUTPUT_DIR (default /output)
node test.mjs    # physics, curl, sweeping, takeout, hog line, FGZ,
                 # scoring, AI and a full simulated match
```

`game/game.js` is the whole simulation plus scene primitives, shared
by the browser canvas and the headless PNG renderer in `main.ts`, so
the four screenshots are real game states: menu, aiming a draw around
a guard, sweeping mid-slide, and the bonspiel verdict.

## Layout

- `game/index.html` — page, controls, procedural audio
- `game/game.js` — physics (friction, curl, collisions), rules, AI, scene
- `main.ts` — bot match, screenshot renderer, dossier hand-in
- `vendor/makefun-game.ts` — make.fun game library (vendored, unmodified)
- `test.mjs` — headless test suite

## License

MIT — see `LICENSE`.
