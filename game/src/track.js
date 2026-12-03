// track.js — the Ember Ridge circuit as geometry: a closed Catmull-Rom spline through the
// control points in config.js, sampled densely, with arc length, curvature and width at
// every sample. Cars ask this module where they are on the lap (progress, lateral offset)
// instead of doing their own maths, so lap counting and off-track tests agree everywhere.

import { TRACK_POINTS } from './config.js';

const SAMPLES_PER_SEGMENT = 26;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Build the sampled centerline once: positions, tangents, widths, curvature, arc length. */
function buildCenterline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j += 1) {
      const t = j / SAMPLES_PER_SEGMENT;
      const pos = catmullRom(p0, p1, p2, p3, t);
      samples.push({ x: pos.x, y: pos.y, halfWidth: lerp(p1.halfWidth, p2.halfWidth, t) });
    }
  }
  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    a.segLen = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = length;
    length += a.segLen;
  }
  for (let i = 0; i < count; i += 1) {
    const prev = samples[(i + count - 1) % count];
    const next = samples[(i + 1) % count];
    const cur = samples[i];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const mag = Math.hypot(tx, ty) || 1;
    cur.tx = tx / mag;
    cur.ty = ty / mag;
    // Signed curvature from the turn between the incoming and outgoing segment directions.
    const inA = Math.atan2(cur.y - prev.y, cur.x - prev.x);
    const outA = Math.atan2(next.y - cur.y, next.x - cur.x);
    let turn = outA - inA;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    cur.curvature = turn / Math.max(1, cur.segLen);
  }
  // Smooth the curvature a little; single-sample noise would make the AI brake at random.
  const smoothed = samples.map((s) => s.curvature);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let k = -3; k <= 3; k += 1) sum += smoothed[(i + k + count) % count];
    samples[i].curvature = sum / 7;
  }
  return { samples, count, length };
}

const CENTERLINE = buildCenterline();

export const trackLength = CENTERLINE.length;
export const sampleCount = CENTERLINE.count;

export function sampleAt(index) {
  const i = ((Math.round(index) % CENTERLINE.count) + CENTERLINE.count) % CENTERLINE.count;
  return CENTERLINE.samples[i];
}

/** Point on the centerline at arc distance s (wraps), with its tangent and width. */
export function pointAt(s) {
  const L = CENTERLINE.length;
  const wrapped = ((s % L) + L) % L;
  // Binary search for the sample whose arc range holds s.
  const samples = CENTERLINE.samples;
  let lo = 0;
  let hi = CENTERLINE.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % CENTERLINE.count];
  const frac = a.segLen > 0 ? (wrapped - a.s) / a.segLen : 0;
  return {
    x: lerp(a.x, b.x, frac),
    y: lerp(a.y, b.y, frac),
    tx: a.tx,
    ty: a.ty,
    halfWidth: lerp(a.halfWidth, b.halfWidth, frac),
    curvature: a.curvature,
    index: lo,
  };
}

/** All samples, for the renderer to draw the road ribbon. */
export function allSamples() {
  return CENTERLINE.samples;
}

/**
 * Locate a world position on the track. `hint` is the caller's last sample index; the
 * search walks outward from it, which is both fast and immune to teleporting across the
 * infield. Returns the sample index, the arc distance s of the nearest point, the signed
 * lateral offset (positive = the driver's right-hand side of the direction of travel,
 * matching the offset normal (-ty, tx) used by the AI) and the distance.
 */
export function locate(x, y, hint) {
  const samples = CENTERLINE.samples;
  const count = CENTERLINE.count;
  const center = ((Math.round(hint) % count) + count) % count;
  let best = center;
  let bestDist2 = Infinity;
  const WINDOW = 60;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (center + k + count * 2) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      best = i;
    }
  }
  // Refine on the two segments beside the best sample for a sub-sample answer.
  let bestS = samples[best].s;
  let bestLateral = 0;
  let bestPointDist = Math.sqrt(bestDist2);
  for (const i of [best, (best + count - 1) % count]) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1;
    let t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const d = Math.hypot(x - px, y - py);
    if (d < bestPointDist) {
      bestPointDist = d;
      bestS = a.s + a.segLen * t;
      // Left of travel = rotate the tangent by +90 degrees in screen space (y down):
      // left vector is (ty, -tx) cross-checked below by the sign of the cross product.
      const cross = a.tx * (y - py) - a.ty * (x - px);
      bestLateral = cross >= 0 ? d : -d;
      best = i;
    }
  }
  return { index: best, s: bestS, lateral: bestLateral, distance: bestPointDist };
}

/** True when the position is on the asphalt (within the road's half-width). */
export function isOnRoad(loc) {
  const sample = sampleAt(loc.index);
  return Math.abs(loc.lateral) <= sample.halfWidth;
}
