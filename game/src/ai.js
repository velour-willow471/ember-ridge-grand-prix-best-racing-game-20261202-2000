// ai.js — the rival drivers. Each one steers for a point ahead on the racing line, plans
// its corner speed from the curvature coming up, brakes early when the corner demands it,
// gives a nearby car room, and is gently rubber-banded toward the player so the field
// stays close for the whole race instead of stringing out.

import { AI_TUNING } from './config.js';
import { pointAt, trackLength } from './track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The speed the driver dares carry through curvature `kappa` (signed, 1/units). */
function cornerSpeed(kappa) {
  const k = Math.abs(kappa);
  if (k < 0.00035) return Infinity;
  return Math.sqrt(AI_TUNING.lateralAccelMax / k);
}

/**
 * Work out one rival's controls for this step. `race` gives the driver's own car, the
 * player's progress (for the rubber band) and the other cars (for avoidance).
 */
export function driveAI(car, playerProgress, others, skill) {
  const speed = Math.abs(car.speed);
  const lookahead = AI_TUNING.lookaheadBase + speed * AI_TUNING.lookaheadPerSpeed;
  const ahead = pointAt(car.loc.s + lookahead);

  // Racing line: lean toward the inside of the bend that is coming, by how sharp it is.
  const inside = clamp(ahead.curvature * 2600, -0.62, 0.62);
  let targetX = ahead.x + -ahead.ty * (inside * ahead.halfWidth);
  let targetY = ahead.y + ahead.tx * (inside * ahead.halfWidth);

  // Give a car just ahead a car's width of room instead of driving through it.
  for (const other of others) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < AI_TUNING.avoidRadius * AI_TUNING.avoidRadius && d2 > 0.01) {
      const d = Math.sqrt(d2);
      const facing = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
      if (facing > 0) {
        const side = (dx * -Math.sin(car.heading) + dy * Math.cos(car.heading)) >= 0 ? -1 : 1;
        targetX += -Math.sin(car.heading) * side * (AI_TUNING.avoidRadius - d) * 0.9;
        targetY += Math.cos(car.heading) * side * (AI_TUNING.avoidRadius - d) * 0.9;
      }
    }
  }

  // Steering: the angle between the nose and the target, normalised to -1..1.
  const want = Math.atan2(targetY - car.y, targetX - car.x);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = clamp(diff * 2.4, -1, 1);

  // Throttle/brake: the tightest corner inside the braking horizon sets the target speed.
  let target = car.spec.topSpeed * skill.pace;
  const horizon = 60 + speed * 1.15;
  for (let d = 20; d < horizon; d += 22) {
    const cs = cornerSpeed(pointAt(car.loc.s + d).curvature);
    if (cs < target) target = cs * skill.cornerCare;
  }
  // Rubber band: stretch toward the player's progress so packs form and break late.
  const gap = playerProgress - car.progress;
  const stretch = clamp(gap / AI_TUNING.rubberBandGap, -1, 1) * AI_TUNING.rubberBandStrength;
  target *= 1 + stretch;
  target = Math.min(target, car.spec.topSpeed * 1.06);

  let throttle = 0;
  let brake = 0;
  if (car.speed < target - AI_TUNING.throttleBrakeMargin) throttle = 1;
  else if (car.speed > target + 6) brake = clamp((car.speed - target) / 60, 0.25, 1);

  // A whisker of handbrake on the sharpest hairpins keeps the AI's tail honest.
  const hairpin = Math.abs(ahead.curvature) > 0.0038 && speed > 120;
  return { throttle, brake, steer, handbrake: hairpin && diff * ahead.curvature > 0 };
}

/** Per-driver skill, fixed at race creation so a driver has a character all race long. */
export function makeSkill(rng, index) {
  return {
    pace: 0.9 + rng() * 0.075 - index * 0.004,
    cornerCare: 0.94 + rng() * 0.1,
  };
}

export const aiTrackLength = trackLength;
