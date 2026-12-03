// car.js — one car's state and the arcade physics that move it: throttle and brake along
// the nose, steering that bites harder as speed builds, and a velocity split into forward
// and sideways parts so the handbrake can let the tail step out into a drift. The module
// knows nothing about the DOM; the race module feeds it control inputs each step.

import { CAR_SIZE, PHYSICS } from './config.js';
import { locate, pointAt, trackLength } from './track.js';

export function createCar(spec, gridSlot) {
  return {
    spec,
    name: spec.name,
    // Kinematics.
    x: 0,
    y: 0,
    heading: 0, // radians, screen space (y down): 0 = east, growing clockwise
    vx: 0,
    vy: 0,
    // Track standing.
    loc: { index: 0, s: 0, lateral: 0, distance: 0 },
    progress: 0, // unwrapped arc distance travelled; laps fall out of this
    lap: 1,
    offTrack: false,
    scraping: false,
    drifting: false,
    driftAmount: 0, // 0..1, how sideways the car is travelling
    speed: 0, // signed forward speed, for the readout
    finished: false,
    finishTime: null,
    gridSlot,
  };
}

/** Place a car on the starting grid: two columns just behind the start line. */
export function placeOnGrid(car, slot) {
  const behind = 46 + Math.floor(slot / 2) * 44;
  const side = slot % 2 === 0 ? -24 : 24;
  const s = trackLength - behind;
  const p = pointAt(s);
  car.x = p.x + -p.ty * side;
  car.y = p.y + p.tx * side;
  car.heading = Math.atan2(p.ty, p.tx);
  car.vx = 0;
  car.vy = 0;
  car.loc = locate(car.x, car.y, p.index);
  car.progress = -behind;
  car.lap = 1;
  car.finished = false;
  car.finishTime = null;
}

const wrapDelta = (d, L) => {
  let r = d;
  while (r > L / 2) r -= L;
  while (r < -L / 2) r += L;
  return r;
};

/**
 * Advance one car by dt seconds. `input` is {throttle: 0..1, brake: 0..1, steer: -1..1,
 * handbrake: bool}. Mutates and returns the car; `events` collects flags the caller turns
 * into sound and particles (scrape started, drift started).
 */
export function stepCar(car, input, dt, events) {
  const spec = car.spec;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Split velocity into forward and lateral parts in the car's own frame.
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * -fy + car.vy * fx;

  const onRoad = Math.abs(car.loc.lateral) <= pointAt(car.loc.s).halfWidth;
  car.offTrack = !onRoad;

  // Longitudinal forces.
  const topSpeed = onRoad ? spec.topSpeed : Math.min(spec.topSpeed, PHYSICS.offTrackTopSpeed);
  if (input.throttle > 0 && forward < topSpeed) {
    forward += spec.accel * input.throttle * dt * (1 - Math.max(0, forward) / (spec.topSpeed * 1.12));
  }
  if (input.brake > 0) {
    if (forward > 12) forward -= PHYSICS.brake * input.brake * dt;
    else forward = Math.max(-PHYSICS.reverseTopSpeed, forward - spec.accel * 0.55 * input.brake * dt);
  }
  forward -= forward * PHYSICS.rollingDrag * dt * (onRoad ? 1 : PHYSICS.offTrackDrag);
  forward -= Math.sign(forward) * forward * forward * PHYSICS.airDrag * dt;
  if (input.throttle === 0 && input.brake === 0 && Math.abs(forward) < 4) forward = 0;

  // Steering: authority grows with speed, and the handbrake sharpens the turn while it
  // loosens the rear. The velocity stays put in the world while the nose rotates; the
  // sideways slide that falls out of that rotation is the drift, and grip is what eats it.
  const authority = Math.min(1, Math.abs(forward) / PHYSICS.steerAuthoritySpeed);
  const steerBoost = input.handbrake ? PHYSICS.driftSteerFactor : 1;
  if (forward !== 0) {
    car.heading += input.steer * PHYSICS.steerRate * authority * steerBoost * dt * Math.sign(forward);
  }
  // Recompose the world velocity in the old frame, then re-split it in the new frame so
  // the rotation shows up as lateral slide, and let grip decay that slide.
  car.vx = fx * forward + -fy * lateral;
  car.vy = fy * forward + fx * lateral;
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  let newForward = car.vx * nfx + car.vy * nfy;
  let newLateral = car.vx * -nfy + car.vy * nfx;
  const gripRate = PHYSICS.lateralGrip * (spec.grip / 10) * (input.handbrake ? PHYSICS.driftGripFactor : 1);
  newLateral *= Math.exp(-gripRate * dt);
  car.vx = nfx * newForward + -nfy * newLateral;
  car.vy = nfy * newForward + nfx * newLateral;
  forward = newForward;
  lateral = newLateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;
  car.drifting = Math.abs(lateral) > 46 && Math.abs(forward) > 90;
  car.driftAmount = Math.min(1, Math.abs(lateral) / 130);

  // Where are we now? Progress unwraps the wrapped arc distance so laps just accumulate.
  const prevS = car.loc.s;
  car.loc = locate(car.x, car.y, car.loc.index);
  car.progress += wrapDelta(car.loc.s - prevS, trackLength);
  car.lap = Math.max(1, Math.floor(car.progress / trackLength) + 1);

  // The rock barrier past the dirt: scrape along it instead of leaving the world.
  const half = pointAt(car.loc.s).halfWidth;
  const depth = Math.abs(car.loc.lateral) - half;
  car.scraping = false;
  if (depth > PHYSICS.barrierDepth) {
    const p = pointAt(car.loc.s);
    const sign = Math.sign(car.loc.lateral);
    const maxLat = half + PHYSICS.barrierDepth;
    car.x = p.x + -p.ty * maxLat * sign;
    car.y = p.y + p.tx * maxLat * sign;
    // Kill the outward velocity; keep most of the along-track motion, minus a scrape tax.
    const outSpeed = car.vx * (-p.ty * sign) + car.vy * (p.tx * sign);
    if (outSpeed > 0) {
      car.vx -= -p.ty * sign * outSpeed;
      car.vy -= p.tx * sign * outSpeed;
    }
    const keep = Math.pow(PHYSICS.scrapeSlowdown, dt);
    car.vx *= keep;
    car.vy *= keep;
    car.scraping = true;
    if (events) events.scrape = true;
    car.loc = locate(car.x, car.y, car.loc.index);
  }
  if (car.drifting && events) events.drift = true;
  return car;
}

/** Simple circle push-apart so cars cannot overlap; called by the race for each pair. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = CAR_SIZE.length * 0.82;
  const d2 = dx * dx + dy * dy;
  if (d2 === 0 || d2 >= minDist * minDist) return;
  const d = Math.sqrt(d2);
  const push = ((minDist - d) / 2) * 0.8;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // Trade a little velocity along the contact normal so a nudge feels like a nudge.
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.32;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}
