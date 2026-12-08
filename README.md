[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Rebirth-10086/soccer-game-makefun/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Rebirth-10086/soccer-game-makefun/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

# Harbor Cup

A top-down 2D soccer game in plain HTML and JavaScript — no libraries, no network
requests, no build step. Open `game/index.html` in a desktop browser and play.

Harbor Rovers (blue) take on Milltown Athletic (red) in a 5v5 match: two halves,
half-time end swap, full-time result and scorers. Pass, thread through balls,
sprint on a stamina bar, charge a shot and watch it rise — the ball has real
height, with its shadow staying on the grass. Goals trigger a slow-motion beat,
a corner-flag celebration and a crowd eruption with confetti.

Play solo against the AI, or share the keyboard in local 2-player mode
(P1: WASD + J/T/K, P2: arrows + , / .). Corners and goal kicks are played from
set-piece spots; the touchlines rebound, so the ball never leaves play.

Built from scratch for the make.fun best soccer game bounty.

## Controls

- **P1 (Harbor Rovers):** WASD / arrows to move, J pass, T through ball,
  hold K or Space to charge a shot, Shift sprint.
- **P2 (Milltown Athletic, local 2-player):** arrow keys to move, comma pass,
  slash through ball, hold period to charge a shot, apostrophe sprint.
- Title screen: press 1 for solo vs AI, 2 for local 2-player.

## Files

- `game/` — the static game (17 single-purpose modules under `game/js/`).
- `screenshots/` — four real renders from scripted playthroughs.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json`.
