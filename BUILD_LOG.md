# Build log — Hurry Hard! (curling)

Entry for make.fun `best-curling-game-20261228-2125` ($100, free entry
verified by parent). Built 2026-12-29.

## Requirements checked
- `GET https://make.fun/api/competitions/best-curling-game-20261228-2125/requirements`:
  harness `program/v1`, judged dossier competition. Entrypoint `main.ts`
  imports `buildDossier` from `vendor/makefun-game.ts` (byte-for-byte
  kit copy) and writes `dossier.json` beside `game/` (index.html
  required) and `screenshots/` (3–4 PNG/JPEG, first by name is cover).
  Gate rebuilds the dossier with its own library copy and compares
  byte for byte — so the vendor file is copied, never edited.
- Vendor copied from the proven `best-open-world-20261224` entry and
  verified identical with `cmp`.

## Design
One simulation (`game/game.js`) + scene primitives shared by the
browser canvas and the headless PNG renderer in `main.ts`, so
screenshots are real states. Full match: 4 ends × 6 stones, hammer,
hog line, free guard zone, closest-stone scoring, skip AI
(draw/guard/freeze/takeout) at 3 difficulties, curl that grows as the
stone slows, sweeping that cuts friction and straightens line,
procedural ice/crowd/audio, no binary assets.

## Revisions during build (measured, not guessed)
1. First physics pass: power 62 threw through the sheet and spin ±1
   curled only ~13px. Remapped power (70–260 px/s, ~60 = draw weight)
   and raised curl coefficient; spin ±1 now bends ~57px, 0.5 ~29px.
2. Bot match showed 12 hogged stones: AI/bot speed-for-distance used
   the wrong effective friction for swept stones. Fixed the sweep
   model; AI draw now ends on average at the button at all three
   difficulties (mean end x 761–768 vs button 772), 0 hogged.
3. Screenshot review: aim panel overlapped the crowd/message bar,
   preview dots were white-on-pale-ice, crowd sat inside the HUD,
   `=` glyph missing from the bitmap font. All fixed; ice gained
   sheen bands, back line and faint centre lettering.

## Verification (2026-12-29)
- `node test.mjs` — 13/13 pass: draw stops in house (769,320), curl
  both ways (y 263/320/377), sweep extends 691→827px, takeout, hog
  line, scoring 2-for-red + blank end, FGZ restore, AI plan, full
  match completes, scene/preview build.
- `MAKEFUN_OUTPUT_DIR=/tmp/r20-curling-out node main.ts` from an empty
  output dir — exit 0, bot match You 1 : 5 Rival (takeouts 2, best
  draw 16px), writes `game/index.html`, `game/game.js`, 4 screenshots
  (37,947 / 39,771 / 39,387 / 38,911 bytes) and `dossier.json`
  (245,144 bytes, schema `makefun/dossier/v1`, text head `## Game`,
  2 source files, 4 images).
- README badges: 3 linked make.fun badges verified by grep (bounty,
  rank, reward for `daystoreotc2/curling-game-20261229`).
