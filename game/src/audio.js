// audio.js — every sound is synthesised with WebAudio: a sawtooth engine whose pitch
// follows the player's speed, short beeps for the countdown, a chime arpeggio for a lap,
// and filtered noise for skids and barrier scrapes. No audio files, and nothing here may
// throw before the first user gesture — the context is created lazily and every call is
// guarded.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseGain = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      // A looping noise buffer sits ready for skid and scrape sounds.
      const len = ctx.sampleRate * 1.2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 900;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);
      noise.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function beep(freq, seconds, when = 0, type = 'square', gain = 0.12) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    countdownBeep(final) {
      beep(final ? 880 : 440, final ? 0.34 : 0.16, 0, 'square', 0.14);
    },
    lapChime() {
      beep(660, 0.12, 0, 'triangle', 0.12);
      beep(880, 0.12, 0.1, 'triangle', 0.12);
      beep(1320, 0.2, 0.2, 'triangle', 0.1);
    },
    finishFanfare() {
      [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, i * 0.13, 'triangle', 0.12));
    },
    /** Called every frame: engine pitch/gain from speed, noise from drift and scrape. */
    update(speedRatio, drifting, scraping, running) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.06);
      engineGain.gain.setTargetAtTime(running ? 0.028 + speedRatio * 0.05 : 0, t, 0.09);
      const noise = scraping ? 0.16 : drifting ? 0.07 : 0;
      noiseGain.gain.setTargetAtTime(noise, t, 0.05);
    },
  };
}
