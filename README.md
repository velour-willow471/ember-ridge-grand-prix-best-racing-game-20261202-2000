# Ember Ridge Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/velour-willow471/ember-ridge-grand-prix-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/velour-willow471/ember-ridge-grand-prix-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

An original top-down circuit racer, built for the
[make.fun bounty **best-racing-game-20261202-2000**](https://make.fun/bounty/best-racing-game-20261202-2000)
— *Make the best racing game*. The 50 best entries share $100.

![Ember Ridge Grand Prix — lap 3/3, fighting for position in the esses](screenshots/1-race.jpg)

## The game

Six cars, three laps, one ridge circuit with two hairpins and an esses dip —
the whole track fits a single fixed frame. You start last on the grid.

- Countdown start lights, lap counter, live position, race / best / last lap times
- Big speed readout and a minimap with every car on it
- AI rivals that follow a racing line, brake for curvature, avoid each other
  and rubber-band just enough to keep the pack honest
- Handbrake drifting with tyre smoke and persistent skid marks
- Off-track dirt slowdown; rock-barrier scrapes with sparks
- Synthesised WebAudio engine, skid and beep sounds — no audio files
- Results screen with the full standings

Vanilla JavaScript + canvas. No libraries, no network requests.

## Controls

- **WASD / arrow keys** — steer and drive
- **Space** — handbrake (drift)
- **P / Esc** — pause · **R** — restart · **Enter / click** — start

## Run it

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

or open `game/index.html` through any static file server.

## Hand-in program

```sh
node main.ts         # copies game/ + screenshots/ and writes dossier.json
```

Output goes to `$MAKEFUN_OUTPUT_DIR` (or `./out`). Two runs are byte-identical.

## Layout

- `game/src/` — the game, one file per job: config, random, track, car, ai,
  race, input, audio, render, shots, main
- `screenshots/` — four real renders from staged in-game scenes
- `main.ts` — the hand-in entrypoint · `serve.ts` — local dev server
