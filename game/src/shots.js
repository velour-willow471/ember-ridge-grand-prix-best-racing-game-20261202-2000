// shots.js — the staged scenes behind ?shot=title|race|drift|results. Each one builds a
// fresh race from the seed and plays the real rules forward with the AI driving every car
// (the player's car included), so the frame is a moment a real race produces, and the
// same seed always produces the same frame.

import { createRace, PHASE, startCountdown, stepRace } from './race.js';
import { driveAI } from './ai.js';
import { pointAt } from './track.js';

const STEP = 1 / 60;

function autopilot(race, car) {
  return driveAI(car, race.player.progress, race.cars, race.skills[race.cars.indexOf(car)]);
}

function runRace(race, seconds, playerStyle) {
  startCountdown(race);
  race.phase = PHASE.RUNNING;
  race.raceTime = 0;
  race.lastLapStart = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = playerStyle(race, i);
    stepRace(race, input, STEP);
    if (race.phase === PHASE.FINISHED) break;
  }
  return race;
}

/**
 * Build the named scene and return the race to draw. The main module renders it frozen
 * (no live loop), exactly as staged here.
 */
export function stageShot(name, rng) {
  const race = createRace(rng);
  if (name === 'race') {
    // Forty seconds in: lap three, the pack mid-fight — and the player's stand-in drives
    // a touch braver than its usual skill so the cover shows a fight near the front.
    const brave = { pace: 1.0, cornerCare: 1.04 };
    runRace(race, 40, (r) => driveAI(r.player, r.player.progress, r.cars, brave));
    race.phase = PHASE.RUNNING;
    race.message = '';
    race.messageTime = 0;
    return race;
  }
  if (name === 'drift') {
    // The player's stand-in is told to handbrake through the bends; once it is properly
    // sideways well into the lap, stop — keeping the last half-second of poses so the
    // caller can lay the skid trail the slide would have left.
    startCountdown(race);
    race.phase = PHASE.RUNNING;
    race.raceTime = 0;
    race.lastLapStart = 0;
    const trail = [];
    for (let i = 0; i < 60 * 45; i += 1) {
      const input = autopilot(race, race.player);
      // Yank the handbrake on corner entry so the slide is real, not posed.
      if (race.player.speed > 150 && bendAhead(race) > 0.0026) input.handbrake = true;
      if (race.player.driftAmount > 0.04) input.handbrake = true;
      stepRace(race, input, STEP);
      trail.push({ x: race.player.x, y: race.player.y, heading: race.player.heading });
      if (trail.length > 34) trail.shift();
      if (race.player.progress > 2300 && race.player.drifting && race.player.driftAmount > 0.3 && race.player.speed > 130) break;
    }
    race.shotTrail = trail;
    race.phase = PHASE.RUNNING;
    race.message = '';
    race.messageTime = 0;
    return race;
  }
  if (name === 'results') {
    // Play the whole grand prix out; the results screen is the frame.
    runRace(race, 300, (r) => autopilot(r, r.player));
    if (race.phase !== PHASE.FINISHED) {
      race.phase = PHASE.FINISHED;
      race.message = '';
      race.messageTime = 0;
    }
    return race;
  }
  // title (and any unknown name): the grid staged on the start straight, lights out.
  race.phase = PHASE.TITLE;
  return race;
}

/** The sharpest bend within braking distance ahead of the player's car. */
function bendAhead(race) {
  let worst = 0;
  for (let d = 30; d < 170; d += 24) {
    const c = Math.abs(pointAt(race.player.loc.s + d).curvature);
    if (c > worst) worst = c;
  }
  return worst;
}
