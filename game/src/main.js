// main.js — boot and the live loop. Parses ?shot= for the staged screenshot scenes;
// otherwise runs the grand prix: fixed-step simulation behind requestAnimationFrame,
// keyboard/mouse phase control, and the wiring that turns race events into sound,
// smoke, sparks and skid marks.

import { RACE, VIEW } from './config.js';
import { createRace, PHASE, startCountdown, stepRace } from './race.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { makeRandom } from './random.js';
import { stageShot } from './shots.js';
import { pointAt } from './track.js';

const STEP = 1 / 60;
const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? '1') || 1;

if (shotName !== null) {
  // Screenshot mode: stage the scene, dress it with the particles a live frame would
  // carry, draw once, and flag readiness for the camera.
  const race = stageShot(shotName, makeRandom(seed));
  if (race.shotTrail) {
    for (let i = 0; i < race.shotTrail.length; i += 2) {
      const pose = race.shotTrail[i];
      renderer.addSkidAt(pose.x, pose.y, pose.heading);
    }
  }
  if (race.player.drifting) {
    // A tapering plume behind the car, not a ball on top of it.
    const fx = Math.cos(race.player.heading);
    const fy = Math.sin(race.player.heading);
    for (let i = 0; i < 8; i += 1) {
      renderer.emitSmoke(race.player.x - fx * (8 + i * 5), race.player.y - fy * (8 + i * 5), 2);
    }
    renderer.addSkid(race.player);
  }
  for (let i = 0; i < 4; i += 1) renderer.draw(race, 0.05);
  renderer.draw(race, 0);
  document.body.dataset.shotReady = '1';
} else {
  const input = createInput();
  let race = createRace(makeRandom((Date.now() % 100000) + 7));
  let accumulator = 0;
  let lastStamp = performance.now();
  let lastStatus = '';

  function freshRace(toTitle) {
    race = createRace(makeRandom((Date.now() % 100000) + 7));
    renderer.resetMarks();
    if (!toTitle) startCountdown(race);
  }

  function handleKeys() {
    const enter = input.wasPressed('Enter') || input.wasPressed('NumpadEnter');
    if (race.phase === PHASE.TITLE && (enter || input.mouse.clicked)) {
      audio.unlock();
      startCountdown(race);
    } else if (race.phase === PHASE.RUNNING && (input.wasPressed('KeyP') || input.wasPressed('Escape'))) {
      race.phase = PHASE.PAUSED;
    } else if (race.phase === PHASE.PAUSED && (input.wasPressed('KeyP') || input.wasPressed('Escape'))) {
      race.phase = PHASE.RUNNING;
    } else if (race.phase === PHASE.FINISHED && enter) {
      freshRace(true);
    }
    if ((race.phase === PHASE.RUNNING || race.phase === PHASE.PAUSED || race.phase === PHASE.FINISHED) && input.wasPressed('KeyR')) {
      audio.unlock();
      freshRace(false);
    }
    input.drain();
  }

  function announce() {
    const text = `${race.phase}, lap ${Math.min(RACE.laps, race.player.lap)} of ${RACE.laps}`;
    if (text !== lastStatus) {
      lastStatus = text;
      if (status) status.textContent = `Ember Ridge Grand Prix: ${text}`;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - lastStamp) / 1000;
    lastStamp = now;
    if (elapsed > 0.25) elapsed = 0.25;
    handleKeys();
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      stepRace(race, input.controls(), STEP);
      if (race.events.countdownTick >= 1) audio.countdownBeep(false);
      if (race.events.go) audio.countdownBeep(true);
      if (race.events.lap) audio.lapChime();
      if (race.events.finished) audio.finishFanfare();
      accumulator -= STEP;
      steps += 1;
    }
    if (race.phase === PHASE.RUNNING) {
      for (const car of race.cars) {
        if (car.drifting) {
          renderer.addSkid(car);
          if (Math.random() < 0.75) renderer.emitSmoke(car.x, car.y, 1);
        }
        if (car.scraping) renderer.emitSparks(car.x, car.y, 2);
      }
    }
    const p = race.player;
    audio.update(Math.abs(p.speed) / p.spec.topSpeed, p.drifting, p.scraping, race.phase === PHASE.RUNNING);
    renderer.draw(race, elapsed);
    announce();
  }
  requestAnimationFrame(frame);

  // A handle for headless drive tests: read the race and the road, never write either.
  window.__emberRidge = {
    get race() { return race; },
    pointAt: (s) => pointAt(s),
  };
}
