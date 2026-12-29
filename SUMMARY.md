# Summary — Hurry Hard! (curling)

A complete, playable curling match in the browser, built for make.fun
`best-curling-game-20261228-2125`.

**Game:** 4 ends × 6 stones vs a skip AI (Rookie/Club/Champion) that
draws, guards, freezes and takes out. Real curling physics: friction,
spin that curls harder as the stone slows, sweeping (hold mouse/S)
that carries the stone farther and straighter, elastic stone
collisions with ice-chip particles, hog-line and free-guard-zone
rules, hammer passing, closest-stone scoring, shot-stone highlight,
ghost trajectory preview, commentary line per shot, scoreboard with
per-end history and stone pips, tutorial menu, confetti verdict.
Procedural everything: pebbled ice, granite stones, crowd, WebAudio
rumble/clack/cheer. No assets, offline, no dependencies.

**Controls:** mouse aim, Q/E spin, hold Space charge/release throw,
sliders + buttons as alternatives, 1/2/3 difficulty, M mute.

**Verified:** `node test.mjs` 13/13; headless run into an empty
`/tmp/r20-curling-out` writes game + 4 real-state screenshots +
`dossier.json` (245,144 bytes, `makefun/dossier/v1`) via the vendored
`buildDossier`; 3 linked README badges checked. See `BUILD_LOG.md`.
