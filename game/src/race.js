// race.js — the race itself as a state machine: grid, countdown, running, paused and
// finished, with lap timing, live positions and the final standings. It owns the cars and
// steps them with the fixed timestep the caller hands it; rendering and sound live
// elsewhere and only read what this module publishes.

import { CAR_ROSTER, RACE } from './config.js';
import { createCar, placeOnGrid, separateCars, stepCar } from './car.js';
import { driveAI, makeSkill } from './ai.js';
import { trackLength } from './track.js';

export const PHASE = {
  TITLE: 'title',
  COUNTDOWN: 'countdown',
  RUNNING: 'running',
  PAUSED: 'paused',
  FINISHED: 'finished',
};

export function createRace(rng) {
  const cars = CAR_ROSTER.map((spec, i) => createCar(spec, i));
  // Grid order shuffles the rivals behind the player, who always starts last: the race is
  // the fight through the field.
  const order = cars.map((_, i) => i);
  const rivals = order.slice(1);
  for (let i = rivals.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  const grid = [...rivals, 0];
  grid.forEach((carIndex, slot) => placeOnGrid(cars[carIndex], slot));
  return {
    cars,
    player: cars[0],
    skills: cars.map((_, i) => makeSkill(rng, i)),
    phase: PHASE.TITLE,
    countdown: 0,
    raceTime: 0,
    lastLapStart: 0,
    lapTimes: [], // player's completed lap times, seconds
    bestLap: null,
    message: '',
    messageTime: 0,
    finishOrder: [],
    finishTimer: null,
    events: { lap: false, finished: false, countdownTick: -1, go: false },
  };
}

export function startCountdown(race) {
  race.phase = PHASE.COUNTDOWN;
  race.countdown = RACE.countdownSeconds;
  race.events.countdownTick = -1;
}

/** The player's current lap number, capped at the race distance for display. */
export function playerLap(race) {
  return Math.min(RACE.laps, Math.max(1, Math.floor(race.player.progress / trackLength) + 1));
}

/** Cars sorted by standing: finishers by finish order, then everyone by progress. */
export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function playerPosition(race) {
  return standings(race).indexOf(race.player) + 1;
}

function recordPlayerLap(race) {
  const lapTime = race.raceTime - race.lastLapStart;
  race.lastLapStart = race.raceTime;
  if (lapTime > 5) {
    race.lapTimes.push(lapTime);
    if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
  }
  race.events.lap = true;
  const lap = playerLap(race);
  race.message = lap === RACE.laps ? 'FINAL LAP' : `LAP ${lap}`;
  race.messageTime = 2.2;
}

/**
 * Advance the race by dt. `playerInput` is the human's control object; rivals drive
 * themselves. Events for sound/particles land on race.events and are cleared each step.
 */
export function stepRace(race, playerInput, dt) {
  race.events.lap = false;
  race.events.finished = false;
  race.events.go = false;
  if (race.messageTime > 0) race.messageTime -= dt;

  if (race.phase === PHASE.COUNTDOWN) {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    const after = Math.ceil(race.countdown);
    if (after !== before && after >= 1) race.events.countdownTick = after;
    if (race.countdown <= 0) {
      race.phase = PHASE.RUNNING;
      race.raceTime = 0;
      race.lastLapStart = 0;
      race.events.go = true;
      race.message = 'GO!';
      race.messageTime = 1.1;
    }
    return race;
  }
  if (race.phase !== PHASE.RUNNING) return race;

  race.raceTime += dt;
  const prevPlayerLapCount = Math.floor(Math.max(0, race.player.progress) / trackLength);

  for (const car of race.cars) {
    const events = {};
    // A car that has finished keeps circulating under AI control (a parade lap) so the
    // field never freezes mid-frame; its time is already on the board.
    if (car.finished) {
      stepCar(car, driveAI(car, race.player.progress, race.cars, race.skills[race.cars.indexOf(car)]), dt, events);
      continue;
    }
    if (car === race.player) stepCar(car, playerInput, dt, events);
    else stepCar(car, driveAI(car, race.player.progress, race.cars, race.skills[race.cars.indexOf(car)]), dt, events);
    if (car === race.player) {
      race.playerEvents = events;
    }
    if (!car.finished && car.progress >= RACE.laps * trackLength) {
      car.finished = true;
      car.finishTime = race.raceTime;
      race.finishOrder.push(car);
    }
  }
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) separateCars(race.cars[i], race.cars[j]);
  }

  const newPlayerLapCount = Math.floor(Math.max(0, race.player.progress) / trackLength);
  if (newPlayerLapCount > prevPlayerLapCount && !race.player.finished) recordPlayerLap(race);

  if (race.player.finished && race.phase === PHASE.RUNNING) {
    if (race.finishTimer === null) {
      // The moment the player crosses: celebrate, then let the rest of the field come
      // home behind the scenes before the results screen settles.
      race.finishTimer = 0;
      race.events.finished = true;
      const pos = playerPosition(race);
      race.message = pos === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(pos)}`;
      race.messageTime = 3.5;
    } else {
      race.finishTimer += dt;
      if (race.cars.every((c) => c.finished) || race.finishTimer > 12) {
        race.phase = PHASE.FINISHED;
      }
    }
  }
  return race;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Race clock as m:ss.mmm for the HUD and the results table. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
