// render.js — everything the player sees. The scenery and road are painted once onto an
// offscreen canvas (the camera never moves: the whole circuit fits the frame), skid marks
// accumulate on a second offscreen canvas, and each frame composes those with the cars,
// the particles, the HUD and whichever screen the race is on.

import { CAR_ROSTER, CAR_SIZE, RACE, SPEED_DISPLAY, TRACK_STYLE, VIEW, WORLD } from './config.js';
import { allSamples, pointAt, trackLength } from './track.js';
import { formatTime, ordinal, PHASE, playerLap, playerPosition, standings } from './race.js';
import { makeRandom } from './random.js';

const SCALE = Math.min(VIEW.width / WORLD.width, VIEW.height / WORLD.height);
const OFFSET_X = (VIEW.width - WORLD.width * SCALE) / 2;
const OFFSET_Y = (VIEW.height - WORLD.height * SCALE) / 2;

const toScreenX = (x) => OFFSET_X + x * SCALE;
const toScreenY = (y) => OFFSET_Y + y * SCALE;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const scenery = paintScenery();
  const marks = document.createElement('canvas');
  marks.width = VIEW.width;
  marks.height = VIEW.height;
  const marksCtx = marks.getContext('2d');
  const particles = [];

  function resetMarks() {
    marksCtx.clearRect(0, 0, VIEW.width, VIEW.height);
    particles.length = 0;
  }

  function emitSmoke(x, y, amount) {
    for (let i = 0; i < amount; i += 1) {
      particles.push({
        kind: 'smoke', x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 22, vy: -14 - Math.random() * 20,
        life: 0.55 + Math.random() * 0.4, age: 0, size: 5 + Math.random() * 6,
      });
    }
  }

  function emitSparks(x, y, amount) {
    for (let i = 0; i < amount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 150;
      particles.push({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.22 + Math.random() * 0.2, age: 0, size: 1.6,
      });
    }
  }

  /** Stamp a pair of tyre marks at a drifting car's rear axle. */
  function addSkid(car) {
    addSkidAt(car.x, car.y, car.heading);
  }

  /** Stamp the rear-axle tyre marks for a pose — used live and by staged scenes. */
  function addSkidAt(x, y, heading) {
    const back = -CAR_SIZE.length * 0.32;
    const side = CAR_SIZE.width * 0.42;
    const fx = Math.cos(heading);
    const fy = Math.sin(heading);
    for (const s of [-1, 1]) {
      const wx = x + fx * back + -fy * side * s;
      const wy = y + fy * back + fx * side * s;
      marksCtx.fillStyle = 'rgba(18,16,14,0.34)';
      marksCtx.beginPath();
      marksCtx.ellipse(toScreenX(wx), toScreenY(wy), 3.1, 2.1, heading, 0, Math.PI * 2);
      marksCtx.fill();
    }
  }

  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') p.size += 13 * dt;
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const t = 1 - p.age / p.life;
      const x = toScreenX(p.x);
      const y = toScreenY(p.y);
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(226,222,216,${0.30 * t})`;
        ctx.beginPath();
        ctx.arc(x, y, p.size * SCALE + 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255,${150 + Math.floor(80 * t)},60,${0.9 * t})`;
        ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
      }
    }
  }

  function draw(race, dt) {
    stepParticles(dt);
    ctx.drawImage(scenery, 0, 0);
    ctx.drawImage(marks, 0, 0);
    // Cars in standing order reversed, so the leader is painted last, on top.
    const order = [...race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of order) drawCar(ctx, car, car === race.player);
    drawParticles();
    drawHud(ctx, race);
    if (race.phase === PHASE.TITLE) drawTitle(ctx, race);
    else if (race.phase === PHASE.COUNTDOWN) drawCountdown(ctx, race);
    else if (race.phase === PHASE.PAUSED) drawPause(ctx);
    else if (race.phase === PHASE.FINISHED) drawResults(ctx, race);
    if (race.messageTime > 0 && race.phase === PHASE.RUNNING) drawMessage(ctx, race.message);
  }

  return { draw, resetMarks, emitSmoke, emitSparks, addSkid, addSkidAt };
}

// ---------------------------------------------------------------- scenery (painted once)

function paintScenery() {
  const c = document.createElement('canvas');
  c.width = VIEW.width;
  c.height = VIEW.height;
  const g = c.getContext('2d');
  const rng = makeRandom(20261202);

  // Scorched ridge dirt, darker toward the edges.
  const grad = g.createRadialGradient(640, 360, 180, 640, 360, 880);
  grad.addColorStop(0, '#7d5133');
  grad.addColorStop(0.6, TRACK_STYLE.dirt);
  grad.addColorStop(1, TRACK_STYLE.dirtDark);
  g.fillStyle = grad;
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  // Dirt speckle.
  for (let i = 0; i < 2600; i += 1) {
    g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,220,170,0.07)';
    g.fillRect(rng() * VIEW.width, rng() * VIEW.height, 2, 2);
  }
  // Glowing ember cracks wandering the dirt.
  g.strokeStyle = 'rgba(255,110,36,0.5)';
  g.lineWidth = 1.6;
  for (let i = 0; i < 15; i += 1) {
    let x = rng() * VIEW.width;
    let y = rng() * VIEW.height;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k += 1) {
      x += (rng() - 0.5) * 90;
      y += (rng() - 0.5) * 90;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Scattered rocks.
  for (let i = 0; i < 46; i += 1) {
    const x = rng() * VIEW.width;
    const y = rng() * VIEW.height;
    const r = 4 + rng() * 11;
    g.fillStyle = TRACK_STYLE.rock;
    g.beginPath();
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2;
      const rr = r * (0.7 + rng() * 0.5);
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  }

  const samples = allSamples();
  const path = (inset) => {
    g.beginPath();
    for (let i = 0; i <= samples.length; i += 1) {
      const s = samples[i % samples.length];
      const px = toScreenX(s.x + -s.ty * inset);
      const py = toScreenY(s.y + s.tx * inset);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
  };
  const ribbon = (extra, colorFn) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < samples.length; i += 1) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      g.strokeStyle = colorFn(i, a, b);
      g.lineWidth = (a.halfWidth + b.halfWidth + extra) * SCALE;
      g.beginPath();
      g.moveTo(toScreenX(a.x), toScreenY(a.y));
      g.lineTo(toScreenX(b.x), toScreenY(b.y));
      g.stroke();
    }
  };
  ribbon(30, () => TRACK_STYLE.asphaltEdge); // shoulder shadow
  ribbon(9, (i) => (Math.floor(i / 3) % 2 === 0 ? TRACK_STYLE.kerbRed : TRACK_STYLE.kerbCream)); // kerbs
  ribbon(0, () => TRACK_STYLE.asphalt); // the road itself
  ribbon(-26, () => 'rgba(0,0,0,0.10)'); // the darkened racing groove

  // Edge paint.
  for (const side of [-1, 1]) {
    g.strokeStyle = TRACK_STYLE.linePaint;
    g.lineWidth = 2.2;
    g.beginPath();
    for (let i = 0; i <= samples.length; i += 1) {
      const s = samples[i % samples.length];
      const inset = side * (s.halfWidth - 4);
      const px = toScreenX(s.x + -s.ty * inset);
      const py = toScreenY(s.y + s.tx * inset);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  }

  // Start/finish: a chequered strip across the road at s = 0, plus the gantry banner.
  const start = pointAt(0);
  const cols = 9;
  const rows = 2;
  const cellW = (start.halfWidth * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let col = 0; col < cols; col += 1) {
      const along = (r - rows / 2) * cellW + cellW / 2;
      const across = -start.halfWidth + col * cellW + cellW / 2;
      const cx = start.x + start.tx * along + -start.ty * across;
      const cy = start.y + start.ty * along + start.tx * across;
      g.save();
      g.translate(toScreenX(cx), toScreenY(cy));
      g.rotate(Math.atan2(start.ty, start.tx));
      g.fillStyle = (r + col) % 2 === 0 ? '#151312' : '#f2ede2';
      g.fillRect(-cellW * SCALE / 2, -cellW * SCALE / 2, cellW * SCALE, cellW * SCALE);
      g.restore();
    }
  }
  drawGantry(g, start);

  // Tyre stacks on the outside of the sharp corners.
  for (let i = 0; i < samples.length; i += 7) {
    const s = samples[i];
    if (Math.abs(s.curvature) < 0.0034) continue;
    const outside = -Math.sign(s.curvature) * (s.halfWidth + 17);
    const cx = s.x + -s.ty * outside;
    const cy = s.y + s.tx * outside;
    for (let k = 0; k < 3; k += 1) {
      g.fillStyle = k === 1 ? TRACK_STYLE.kerbRed : '#22201e';
      g.beginPath();
      g.arc(toScreenX(cx) + (k - 1) * 5, toScreenY(cy), 4.4, 0, Math.PI * 2);
      g.fill();
    }
  }

  // A rocky mesa squatting in the infield, and scrub scattered around it.
  const mesa = [[620, 520], [760, 470], [880, 520], [860, 640], [720, 680], [620, 620]];
  g.fillStyle = '#5d4433';
  g.beginPath();
  mesa.forEach(([wx, wy], i) => {
    if (i === 0) g.moveTo(toScreenX(wx), toScreenY(wy));
    else g.lineTo(toScreenX(wx), toScreenY(wy));
  });
  g.closePath();
  g.fill();
  g.fillStyle = TRACK_STYLE.rock;
  for (let i = 0; i < 9; i += 1) {
    const wx = 650 + rng() * 200;
    const wy = 500 + rng() * 150;
    const r = 12 + rng() * 26;
    g.beginPath();
    g.arc(toScreenX(wx), toScreenY(wy), r * SCALE, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(70,90,40,0.55)';
  for (let i = 0; i < 130; i += 1) {
    g.fillRect(rng() * VIEW.width, rng() * VIEW.height, 3, 2);
  }

  // Pit boxes along the bottom, east of the grandstand: a long roof, coloured doors.
  const px = toScreenX(1230);
  const py = toScreenY(1000);
  g.fillStyle = '#38281a';
  g.fillRect(px, py, 250, 46);
  g.fillStyle = '#241a10';
  g.fillRect(px - 5, py - 7, 260, 8);
  ['#e8542f', '#2f6fd0', '#f2b134', '#3fae6a', '#8b4fd8'].forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(px + 12 + i * 48, py + 14, 34, 26);
  })

  // Grandstand below the start straight: bench rows of tiny spectators.
  const gx = toScreenX(560);
  const gy = toScreenY(1010);
  g.fillStyle = '#4c3520';
  g.fillRect(gx, gy, 300, 54);
  for (let r = 0; r < 4; r += 1) {
    for (let i = 0; i < 42; i += 1) {
      const hue = ['#e8542f', '#f2b134', '#2f6fd0', '#3fae6a', '#e8e4da'][Math.floor(rng() * 5)];
      g.fillStyle = hue;
      g.fillRect(gx + 8 + i * 6.8, gy + 8 + r * 11, 3.4, 5);
    }
  }
  g.fillStyle = '#2e2013';
  g.fillRect(gx - 6, gy - 8, 312, 7);
  return c;
}

function drawGantry(g, start) {
  const nx = -start.ty;
  const ny = start.tx;
  const reach = start.halfWidth + 20;
  const x1 = toScreenX(start.x + nx * -reach);
  const y1 = toScreenY(start.y + ny * -reach);
  const x2 = toScreenX(start.x + nx * reach);
  const y2 = toScreenY(start.y + ny * reach);
  g.strokeStyle = '#241d16';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.save();
  g.translate((x1 + x2) / 2, (y1 + y2) / 2);
  g.rotate(Math.atan2(start.ty, start.tx));
  g.fillStyle = '#241d16';
  g.fillRect(-64, -11, 128, 22);
  g.fillStyle = '#ffb347';
  g.font = 'bold 12px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('EMBER RIDGE', 0, 1);
  g.restore();
}

// ---------------------------------------------------------------- cars

function drawCar(g, car, isPlayer) {
  const x = toScreenX(car.x);
  const y = toScreenY(car.y);
  g.save();
  g.translate(x, y);
  g.rotate(car.heading);
  const L = CAR_SIZE.length * SCALE;
  const W = CAR_SIZE.width * SCALE;
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.ellipse(1.5, 2.5, L * 0.52, W * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  // Wheels.
  g.fillStyle = '#14120f';
  const ww = L * 0.2;
  const wh = W * 0.24;
  for (const [wx, wy] of [[L * 0.3, -W * 0.52], [L * 0.3, W * 0.52], [-L * 0.32, -W * 0.52], [-L * 0.32, W * 0.52]]) {
    g.fillRect(wx - ww / 2, wy - wh / 2, ww, wh);
  }
  // Body, one silhouette per style.
  g.fillStyle = car.spec.body;
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1;
  g.beginPath();
  if (car.spec.style === 'wedge') {
    g.moveTo(L * 0.52, 0);
    g.lineTo(L * 0.18, -W * 0.5);
    g.lineTo(-L * 0.5, -W * 0.46);
    g.lineTo(-L * 0.5, W * 0.46);
    g.lineTo(L * 0.18, W * 0.5);
    g.closePath();
  } else if (car.spec.style === 'longnose') {
    g.moveTo(L * 0.52, -W * 0.3);
    g.lineTo(L * 0.52, W * 0.3);
    g.lineTo(L * 0.1, W * 0.5);
    g.lineTo(-L * 0.5, W * 0.48);
    g.lineTo(-L * 0.5, -W * 0.48);
    g.lineTo(L * 0.1, -W * 0.5);
    g.closePath();
  } else {
    const r = W * 0.22;
    g.roundRect(-L * 0.5, -W * 0.5, L, W, r);
  }
  g.fill();
  g.stroke();
  // Trim stripe down the middle and a contrasting nose band.
  g.fillStyle = car.spec.trim;
  g.fillRect(-L * 0.46, -W * 0.09, L * 0.86, W * 0.18);
  g.fillRect(L * 0.36, -W * 0.42, L * 0.1, W * 0.84);
  // Cockpit.
  g.fillStyle = '#191d24';
  g.beginPath();
  g.ellipse(car.spec.style === 'longnose' ? -L * 0.16 : -L * 0.04, 0, L * 0.17, W * 0.3, 0, 0, Math.PI * 2);
  g.fill();
  // Rear wing.
  g.fillStyle = 'rgba(10,10,10,0.75)';
  g.fillRect(-L * 0.52, -W * 0.52, L * 0.07, W * 1.04);
  g.restore();

  if (isPlayer) {
    // A breathing chevron so the eye finds the player's car in the pack.
    const bob = Math.sin(performance.now() / 240) * 3;
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x, y - 26 + bob);
    g.lineTo(x - 8, y - 36 + bob);
    g.lineTo(x + 8, y - 36 + bob);
    g.closePath();
    g.fill();
    g.stroke();
  }
}

// ---------------------------------------------------------------- HUD and screens

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(12,10,9,0.62)';
  g.beginPath();
  g.roundRect(x, y, w, h, 10);
  g.fill();
}

function drawHud(g, race) {
  if (race.phase === PHASE.TITLE) return;
  const player = race.player;
  g.textBaseline = 'alphabetic';

  // Lap and position, top left.
  panel(g, 16, 14, 168, 84);
  g.fillStyle = '#ffd9a0';
  g.font = '900 30px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText(`LAP ${playerLap(race)}/${RACE.laps}`, 30, 52);
  g.fillStyle = '#ffffff';
  g.font = '700 21px system-ui, sans-serif';
  g.fillText(`POS ${playerPosition(race)}/${race.cars.length}`, 30, 82);

  // Times, top right.
  panel(g, VIEW.width - 216, 14, 200, 84);
  g.fillStyle = '#ffffff';
  g.font = '700 19px system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText(`TIME ${formatTime(race.raceTime)}`, VIEW.width - 30, 44);
  g.fillStyle = '#ffd9a0';
  g.fillText(`BEST ${formatTime(race.bestLap)}`, VIEW.width - 30, 70);
  if (race.lapTimes.length > 0) {
    g.fillStyle = '#cfc8ba';
    g.font = '600 15px system-ui, sans-serif';
    g.fillText(`LAST ${formatTime(race.lapTimes[race.lapTimes.length - 1])}`, VIEW.width - 30, 92);
  }

  // Speed, bottom right: the number a racing screenshot must show.
  const kmh = Math.round(Math.abs(player.speed) * SPEED_DISPLAY);
  panel(g, VIEW.width - 196, VIEW.height - 104, 180, 90);
  g.textAlign = 'right';
  g.fillStyle = player.offTrack ? '#ffb0a0' : '#ffffff';
  g.font = '900 46px system-ui, sans-serif';
  g.fillText(String(kmh), VIEW.width - 62, VIEW.height - 52);
  g.font = '700 15px system-ui, sans-serif';
  g.fillStyle = '#cfc8ba';
  g.fillText('km/h', VIEW.width - 26, VIEW.height - 52);
  const ratio = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(VIEW.width - 182, VIEW.height - 40, 152, 7);
  g.fillStyle = player.drifting ? '#ffb347' : '#e8542f';
  g.fillRect(VIEW.width - 182, VIEW.height - 40, 152 * ratio, 7);
  if (player.offTrack) {
    g.fillStyle = '#ffb0a0';
    g.font = '800 14px system-ui, sans-serif';
    g.fillText('OFF TRACK', VIEW.width - 26, VIEW.height - 112);
  }

  drawMinimap(g, race);
}

function drawMinimap(g, race) {
  const w = 196;
  const h = 122;
  const x = 16;
  const y = VIEW.height - h - 14;
  panel(g, x, y, w, h);
  const samples = allSamples();
  const sx = (wx) => x + 10 + (wx / WORLD.width) * (w - 20);
  const sy = (wy) => y + 10 + (wy / WORLD.height) * (h - 20);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= samples.length; i += 3) {
    const s = samples[i % samples.length];
    if (i === 0) g.moveTo(sx(s.x), sy(s.y));
    else g.lineTo(sx(s.x), sy(s.y));
  }
  g.stroke();
  for (const car of race.cars) {
    g.fillStyle = car.spec.body;
    g.beginPath();
    g.arc(sx(car.x), sy(car.y), car === race.player ? 4 : 3, 0, Math.PI * 2);
    g.fill();
    if (car === race.player) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.stroke();
    }
  }
}

function drawMessage(g, text) {
  g.save();
  g.font = '900 54px system-ui, sans-serif';
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,0.7)';
  g.shadowBlur = 14;
  g.fillStyle = '#ffd9a0';
  g.fillText(text, VIEW.width / 2, 148);
  g.restore();
}

function drawCountdown(g, race) {
  const lit = Math.max(0, Math.ceil(race.countdown));
  g.save();
  g.textAlign = 'center';
  for (let i = 0; i < 3; i += 1) {
    const x = VIEW.width / 2 + (i - 1) * 74;
    g.beginPath();
    g.arc(x, 92, 27, 0, Math.PI * 2);
    g.fillStyle = i < lit ? '#d43a26' : 'rgba(20,16,14,0.75)';
    g.fill();
    g.strokeStyle = '#ffd9a0';
    g.lineWidth = 3;
    g.stroke();
  }
  g.font = '800 24px system-ui, sans-serif';
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.8)';
  g.shadowBlur = 8;
  g.fillText('GET READY', VIEW.width / 2, 158);
  g.restore();
}

function drawTitle(g, race) {
  g.save();
  g.fillStyle = 'rgba(10,6,4,0.55)';
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,0.85)';
  g.shadowBlur = 16;
  g.fillStyle = '#ffb347';
  g.font = '900 76px system-ui, sans-serif';
  g.fillText('EMBER RIDGE', VIEW.width / 2, 158);
  g.fillStyle = '#ffffff';
  g.font = '900 44px system-ui, sans-serif';
  g.fillText('GRAND PRIX', VIEW.width / 2, 212);
  g.shadowBlur = 6;
  g.fillStyle = '#ffd9a0';
  g.font = '600 20px system-ui, sans-serif';
  g.fillText('Three laps. Five rivals. One ridge of embers.', VIEW.width / 2, 252);

  // The field, with paint chips.
  g.font = '700 17px system-ui, sans-serif';
  race.cars.forEach((car, i) => {
    const y = 306 + i * 30;
    g.fillStyle = car.spec.body;
    g.beginPath();
    g.roundRect(VIEW.width / 2 - 168, y - 14, 26, 15, 3);
    g.fill();
    g.fillStyle = '#f2ede2';
    g.textAlign = 'left';
    g.fillText(`${car.spec.name} — ${car.spec.team}`, VIEW.width / 2 - 128, y);
  });
  g.textAlign = 'center';
  g.fillStyle = '#cfc8ba';
  g.font = '600 17px system-ui, sans-serif';
  g.fillText('Drive: WASD or arrow keys · Drift: SPACE · Pause: P · Restart: R', VIEW.width / 2, 520);
  const blink = Math.floor(performance.now() / 480) % 2 === 0;
  if (blink) {
    g.fillStyle = '#ffffff';
    g.font = '900 26px system-ui, sans-serif';
    g.fillText('CLICK OR PRESS ENTER TO RACE', VIEW.width / 2, 580);
  }
  g.restore();
}

function drawPause(g) {
  g.save();
  g.fillStyle = 'rgba(10,6,4,0.6)';
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = '900 52px system-ui, sans-serif';
  g.fillText('PAUSED', VIEW.width / 2, 330);
  g.font = '600 20px system-ui, sans-serif';
  g.fillStyle = '#ffd9a0';
  g.fillText('P to resume · R to restart the race', VIEW.width / 2, 376);
  g.restore();
}

function drawResults(g, race) {
  g.save();
  g.fillStyle = 'rgba(10,6,4,0.66)';
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = standings(race);
  const pos = rows.indexOf(race.player) + 1;
  g.textAlign = 'center';
  g.fillStyle = '#ffb347';
  g.font = '900 46px system-ui, sans-serif';
  g.fillText(pos === 1 ? 'VICTORY AT EMBER RIDGE' : `FINISHED ${ordinal(pos).toUpperCase()}`, VIEW.width / 2, 108);
  g.fillStyle = '#ffd9a0';
  g.font = '700 20px system-ui, sans-serif';
  g.fillText(`Your best lap: ${formatTime(race.bestLap)} · Race time: ${formatTime(race.player.finishTime)}`, VIEW.width / 2, 142);

  const w = 620;
  const x = (VIEW.width - w) / 2;
  let y = 176;
  panel(g, x, y - 12, w, rows.length * 44 + 24);
  rows.forEach((car, i) => {
    const ry = y + 22 + i * 44;
    if (car === race.player) {
      g.fillStyle = 'rgba(232,84,47,0.30)';
      g.beginPath();
      g.roundRect(x + 8, ry - 24, w - 16, 38, 7);
      g.fill();
    }
    g.textAlign = 'left';
    g.fillStyle = '#ffd9a0';
    g.font = '900 21px system-ui, sans-serif';
    g.fillText(`${i + 1}`, x + 24, ry);
    g.fillStyle = car.spec.body;
    g.beginPath();
    g.roundRect(x + 58, ry - 15, 26, 15, 3);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '700 19px system-ui, sans-serif';
    g.fillText(car.spec.name, x + 98, ry);
    g.fillStyle = '#cfc8ba';
    g.font = '600 16px system-ui, sans-serif';
    g.fillText(car.spec.team, x + 320, ry);
    g.textAlign = 'right';
    g.fillStyle = '#ffffff';
    g.font = '700 18px system-ui, sans-serif';
    const detail = car.finished
      ? formatTime(car.finishTime)
      : `on lap ${Math.min(RACE.laps, Math.floor(Math.max(0, car.progress) / trackLength) + 1)}`;
    g.fillText(detail, x + w - 24, ry);
  });
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = '800 20px system-ui, sans-serif';
  g.fillText('PRESS R TO RACE AGAIN · ENTER FOR THE TITLE', VIEW.width / 2, y + rows.length * 44 + 58);
  g.restore();
}

