/**
 * Procedural Web Audio API character voices for all 20 Live Arena avatars (0..19).
 * Zero external audio assets, 0ms latency on tap, soft gain envelopes to prevent clipping.
 */

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let unlockBound = false;

function bindAutoUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  bindAutoUnlock();
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

/**
 * Call synchronously inside user click/tap handlers (e.g. "Show Final Results",
 * "Start Game", or answering) so Web Audio is guaranteed unlocked for async transitions.
 */
export function unlockAudio(): void {
  const ctx = ensureContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

function getAudioContext(): AudioContext | null {
  const ctx = ensureContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function runWithUnlockedAudio(schedule: (ctx: AudioContext) => void): void {
  const ctx = ensureContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    schedule(ctx);
    return;
  }
  void ctx
    .resume()
    .then(() => {
      if (ctx.state === 'running') {
        schedule(ctx);
      }
    })
    .catch(() => {});
}

bindAutoUnlock();

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    start: number;
    duration: number;
    freqStart: number;
    freqMid?: number;
    freqEnd?: number;
    gainPeak?: number;
    filterFreq?: number;
    filterQ?: number;
  }
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;

  const t0 = opts.start;
  const tEnd = t0 + opts.duration;
  const peak = opts.gainPeak ?? 0.18;

  osc.frequency.setValueAtTime(opts.freqStart, t0);
  if (opts.freqMid !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(30, opts.freqMid),
      t0 + opts.duration * 0.42
    );
  }
  if (opts.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.freqEnd), tEnd);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.025, opts.duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(opts.filterFreq, t0);
    filter.Q.setValueAtTime(opts.filterQ ?? 2.2, t0);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(tEnd + 0.02);
}

function playFilteredNoise(
  ctx: AudioContext,
  opts: {
    start: number;
    duration: number;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    gainPeak?: number;
    type?: BiquadFilterType;
  }
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = opts.type ?? 'bandpass';
  filter.Q.setValueAtTime(opts.q ?? 2, opts.start);
  filter.frequency.setValueAtTime(opts.freqStart, opts.start);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      opts.start + opts.duration
    );
  }

  const gain = ctx.createGain();
  const peak = opts.gainPeak ?? 0.12;
  gain.gain.setValueAtTime(0.0001, opts.start);
  gain.gain.linearRampToValueAtTime(peak, opts.start + Math.min(0.03, opts.duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(opts.start);
  src.stop(opts.start + opts.duration + 0.02);
}

export function playAvatarSound(avatarIndex: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const idx = ((Math.floor(avatarIndex || 0) % 20) + 20) % 20;
  const now = ctx.currentTime + 0.01;

  switch (idx) {
    case 0: // Cat — melodic meow
      playTone(ctx, {
        type: 'triangle',
        start: now,
        duration: 0.34,
        freqStart: 520,
        freqMid: 860,
        freqEnd: 460,
        gainPeak: 0.2,
      });
      playTone(ctx, {
        type: 'sine',
        start: now + 0.02,
        duration: 0.3,
        freqStart: 1040,
        freqMid: 1580,
        freqEnd: 880,
        gainPeak: 0.06,
      });
      break;

    case 1: // Puppy — playful double bark
      [0, 0.14].forEach((offset) => {
        playTone(ctx, {
          type: 'sawtooth',
          start: now + offset,
          duration: 0.1,
          freqStart: 420,
          freqEnd: 170,
          gainPeak: 0.15,
          filterFreq: 720,
          filterQ: 1.8,
        });
        playFilteredNoise(ctx, {
          start: now + offset,
          duration: 0.08,
          freqStart: 900,
          freqEnd: 420,
          gainPeak: 0.09,
        });
      });
      break;

    case 2: // Panda — cozy bamboo marimba munch
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.11,
        freqStart: 360,
        freqEnd: 480,
        gainPeak: 0.2,
      });
      playTone(ctx, {
        type: 'triangle',
        start: now + 0.11,
        duration: 0.15,
        freqStart: 300,
        freqEnd: 390,
        gainPeak: 0.18,
      });
      break;

    case 3: // Frog — classic rib-bit
      playTone(ctx, {
        type: 'sawtooth',
        start: now,
        duration: 0.09,
        freqStart: 175,
        freqEnd: 340,
        gainPeak: 0.16,
        filterFreq: 520,
        filterQ: 3.5,
      });
      playTone(ctx, {
        type: 'sawtooth',
        start: now + 0.12,
        duration: 0.13,
        freqStart: 210,
        freqEnd: 490,
        gainPeak: 0.18,
        filterFreq: 680,
        filterQ: 3.5,
      });
      break;

    case 4: // Owl — warm hollow hoo-hooo
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.12,
        freqStart: 540,
        freqEnd: 490,
        gainPeak: 0.2,
      });
      playTone(ctx, {
        type: 'sine',
        start: now + 0.16,
        duration: 0.28,
        freqStart: 490,
        freqMid: 455,
        freqEnd: 380,
        gainPeak: 0.22,
      });
      break;

    case 5: // Red Fox — crisp playful yip-yip
      [0, 0.12].forEach((offset) => {
        playTone(ctx, {
          type: 'triangle',
          start: now + offset,
          duration: 0.09,
          freqStart: 690,
          freqEnd: 1320,
          gainPeak: 0.18,
        });
      });
      break;

    case 6: // Bunny — bouncy spring hop
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.26,
        freqStart: 310,
        freqMid: 780,
        freqEnd: 520,
        gainPeak: 0.22,
      });
      break;

    case 7: // Robot — retro chiptune beep-boop-bop
      [
        { offset: 0, freq: 660 },
        { offset: 0.085, freq: 990 },
        { offset: 0.17, freq: 880 },
      ].forEach((step) => {
        playTone(ctx, {
          type: 'square',
          start: now + step.offset,
          duration: 0.075,
          freqStart: step.freq,
          freqEnd: step.freq * 1.03,
          gainPeak: 0.11,
        });
      });
      break;

    case 8: // Penguin — cheeky double honk
      [0, 0.13].forEach((offset, i) => {
        playTone(ctx, {
          type: 'sawtooth',
          start: now + offset,
          duration: 0.1,
          freqStart: i === 0 ? 590 : 520,
          freqEnd: i === 0 ? 510 : 440,
          gainPeak: 0.14,
          filterFreq: 1100,
          filterQ: 3,
        });
      });
      break;

    case 9: // Koala — soft cozy squeak-hum
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.12,
        freqStart: 580,
        freqEnd: 690,
        gainPeak: 0.14,
      });
      playTone(ctx, {
        type: 'triangle',
        start: now + 0.11,
        duration: 0.22,
        freqStart: 320,
        freqEnd: 230,
        gainPeak: 0.16,
      });
      break;

    case 10: // Tiger — punchy playful growl
      playTone(ctx, {
        type: 'sawtooth',
        start: now,
        duration: 0.3,
        freqStart: 155,
        freqMid: 120,
        freqEnd: 78,
        gainPeak: 0.18,
        filterFreq: 340,
        filterQ: 2,
      });
      playFilteredNoise(ctx, {
        start: now,
        duration: 0.28,
        freqStart: 420,
        freqEnd: 200,
        gainPeak: 0.11,
      });
      break;

    case 11: // Chick — bright triple cheep-cheep-cheep
      [0, 0.095, 0.19].forEach((offset) => {
        playTone(ctx, {
          type: 'sine',
          start: now + offset,
          duration: 0.075,
          freqStart: 1650,
          freqMid: 2350,
          freqEnd: 1800,
          gainPeak: 0.14,
        });
      });
      break;

    case 12: // Bear — warm friendly bass rumble
      playTone(ctx, {
        type: 'triangle',
        start: now,
        duration: 0.32,
        freqStart: 145,
        freqMid: 120,
        freqEnd: 88,
        gainPeak: 0.24,
      });
      playTone(ctx, {
        type: 'sawtooth',
        start: now,
        duration: 0.26,
        freqStart: 110,
        freqEnd: 76,
        gainPeak: 0.09,
        filterFreq: 260,
        filterQ: 1.5,
      });
      break;

    case 13: // Teal Dino — cheeky rawr sweep
      playTone(ctx, {
        type: 'sawtooth',
        start: now,
        duration: 0.28,
        freqStart: 240,
        freqMid: 380,
        freqEnd: 125,
        gainPeak: 0.15,
        filterFreq: 620,
        filterQ: 2.4,
      });
      break;

    case 14: // Astronaut — crisp space telemetry Quindar beep + radio air
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.09,
        freqStart: 2100,
        freqEnd: 2100,
        gainPeak: 0.13,
      });
      playFilteredNoise(ctx, {
        start: now + 0.07,
        duration: 0.14,
        freqStart: 1800,
        freqEnd: 1200,
        q: 1.5,
        gainPeak: 0.06,
      });
      playTone(ctx, {
        type: 'sine',
        start: now + 0.18,
        duration: 0.07,
        freqStart: 1680,
        freqEnd: 1680,
        gainPeak: 0.11,
      });
      break;

    case 15: // Berry Octopus — triple underwater bubble pops
      [
        { offset: 0, a: 360, b: 740 },
        { offset: 0.09, a: 450, b: 880 },
        { offset: 0.18, a: 560, b: 1080 },
      ].forEach((b) => {
        playTone(ctx, {
          type: 'sine',
          start: now + b.offset,
          duration: 0.08,
          freqStart: b.a,
          freqEnd: b.b,
          gainPeak: 0.18,
        });
      });
      break;

    case 16: // Lion — bold royal mini-roar
      playTone(ctx, {
        type: 'sawtooth',
        start: now,
        duration: 0.36,
        freqStart: 175,
        freqMid: 140,
        freqEnd: 82,
        gainPeak: 0.17,
        filterFreq: 390,
        filterQ: 1.8,
      });
      playTone(ctx, {
        type: 'triangle',
        start: now,
        duration: 0.36,
        freqStart: 255,
        freqEnd: 118,
        gainPeak: 0.12,
      });
      playFilteredNoise(ctx, {
        start: now + 0.02,
        duration: 0.3,
        freqStart: 520,
        freqEnd: 220,
        gainPeak: 0.09,
      });
      break;

    case 17: // Blue Whale — melodic ocean whale glide
      playTone(ctx, {
        type: 'sine',
        start: now,
        duration: 0.42,
        freqStart: 220,
        freqMid: 410,
        freqEnd: 195,
        gainPeak: 0.21,
      });
      break;

    case 18: // Raccoon — mischievous quick chitter trill
      [0, 0.06, 0.12, 0.18].forEach((offset, i) => {
        playTone(ctx, {
          type: 'triangle',
          start: now + offset,
          duration: 0.055,
          freqStart: i % 2 === 0 ? 780 : 1040,
          freqEnd: i % 2 === 0 ? 1120 : 860,
          gainPeak: 0.16,
        });
      });
      break;

    case 19: {
      // Honey Bee — lively modulated buzz
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(205, now);
      osc.frequency.linearRampToValueAtTime(245, now + 0.16);
      osc.frequency.linearRampToValueAtTime(195, now + 0.32);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(28, now);
      lfoGain.gain.setValueAtTime(18, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(640, now);
      filter.Q.setValueAtTime(2.6, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.36);
      lfo.stop(now + 0.36);
      break;
    }
  }
}

function playBrassVoice(
  ctx: AudioContext,
  startTime: number,
  duration: number,
  freq: number,
  gainPeak: number
): void {
  const tEnd = startTime + duration;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(1.1, startTime);
  filter.frequency.setValueAtTime(Math.min(4800, freq * 2.2), startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.min(6200, freq * 6.5), startTime + Math.min(0.11, duration * 0.35));
  filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.4), tEnd);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, startTime);
  master.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.035, duration * 0.2));
  master.gain.setValueAtTime(gainPeak * 0.85, Math.max(startTime + 0.04, tEnd - Math.min(0.16, duration * 0.35)));
  master.gain.exponentialRampToValueAtTime(0.0001, tEnd);

  filter.connect(master);
  master.connect(ctx.destination);

  // Subtle dual-oscillator chorus (+4 / -4 cents) for warm orchestral brass timbre
  [-4, 4].forEach((cents) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime(cents, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(tEnd + 0.03);
  });
}

function playTimpani(ctx: AudioContext, startTime: number, freq: number, gainPeak = 0.24): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq * 1.45, startTime);
  osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.075);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.34);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + 0.36);
}

function playBellChime(ctx: AudioContext, startTime: number, freq: number, duration = 0.42, gainPeak = 0.14): void {
  playTone(ctx, {
    type: 'sine',
    start: startTime,
    duration,
    freqStart: freq,
    freqEnd: freq,
    gainPeak,
  });
  playTone(ctx, {
    type: 'triangle',
    start: startTime,
    duration: duration * 0.65,
    freqStart: freq * 2,
    freqEnd: freq * 2,
    gainPeak: gainPeak * 0.28,
  });
}

function playCymbalWash(ctx: AudioContext, startTime: number, duration = 0.95): void {
  playFilteredNoise(ctx, {
    start: startTime,
    duration,
    freqStart: 5200,
    freqEnd: 7800,
    q: 0.7,
    gainPeak: 0.095,
    type: 'highpass',
  });
}

function playWarmApplause(ctx: AudioContext, startTime: number, durationSec: number): void {
  const clapCount = Math.max(24, Math.round(durationSec * 24));
  for (let i = 0; i < clapCount; i++) {
    const progress = i / clapCount;
    const t = startTime + progress * durationSec + Math.random() * 0.03;
    const env =
      progress < 0.14
        ? progress / 0.14
        : progress > 0.68
          ? (1 - progress) / 0.32
          : 1;
    // Crisp palm snap + warm room body
    const snapFreq = 1350 + Math.random() * 1450;
    playFilteredNoise(ctx, {
      start: t,
      duration: 0.045 + Math.random() * 0.035,
      freqStart: snapFreq,
      freqEnd: snapFreq * 0.7,
      q: 1.4 + Math.random() * 1.1,
      gainPeak: (0.03 + Math.random() * 0.035) * Math.max(0.18, env),
      type: 'bandpass',
    });
    if (i % 2 === 0) {
      playFilteredNoise(ctx, {
        start: t + 0.008,
        duration: 0.075,
        freqStart: 620 + Math.random() * 340,
        freqEnd: 460,
        q: 1.0,
        gainPeak: 0.028 * Math.max(0.18, env),
        type: 'bandpass',
      });
    }
  }
}

function scheduleVictoryAnthem(ctx: AudioContext, startTime: number): void {
  // Bright triumphant stadium/quiz-show fanfare in F major:
  // Triplet pickup C5-C5-C5 climbing through F5, G5, A5 to C6!
  const pickup = [
    { offset: 0.0, freq: 523.25, dur: 0.11 },
    { offset: 0.11, freq: 523.25, dur: 0.11 },
    { offset: 0.22, freq: 523.25, dur: 0.11 },
  ];
  pickup.forEach((n) => {
    playBrassVoice(ctx, startTime + n.offset, n.dur, n.freq, 0.085);
    playBrassVoice(ctx, startTime + n.offset, n.dur, n.freq / 2, 0.055);
  });

  // Heroic rising brass steps
  playTimpani(ctx, startTime + 0.34, 174.61, 0.24); // F3
  playBrassVoice(ctx, startTime + 0.34, 0.24, 698.46, 0.11); // F5
  playBrassVoice(ctx, startTime + 0.34, 0.24, 349.23, 0.075); // F4

  playBrassVoice(ctx, startTime + 0.58, 0.18, 783.99, 0.105); // G5
  playBrassVoice(ctx, startTime + 0.58, 0.18, 392.0, 0.07); // G4

  playTimpani(ctx, startTime + 0.76, 130.81, 0.22); // C3
  playBrassVoice(ctx, startTime + 0.76, 0.22, 880.0, 0.115); // A5
  playBrassVoice(ctx, startTime + 0.76, 0.22, 440.0, 0.075); // A4

  // Grand Champion F-Major Chord + Cymbal Shimmer!
  const climax = startTime + 0.98;
  playTimpani(ctx, climax, 87.31, 0.28); // Deep F2 timpani hit
  playCymbalWash(ctx, climax, 1.05);

  // Full orchestral brass chord (F3, C4, F4, A4, C5, F5)
  [174.61, 261.63, 349.23, 440.0, 523.25, 698.46].forEach((freq, i) => {
    playBrassVoice(ctx, climax, 1.15, freq, i < 2 ? 0.055 : 0.062);
  });
  // Soaring lead C6 + F6 shimmer
  playBellChime(ctx, climax, 1046.5, 0.85, 0.14);
  playBellChime(ctx, climax + 0.05, 1396.91, 0.95, 0.11);

  // Silky celebratory harp / glockenspiel cascade
  const cascade = [698.46, 783.99, 880.0, 1046.5, 1174.66, 1396.91, 1567.98, 1760.0, 2093.0];
  cascade.forEach((freq, idx) => {
    playBellChime(ctx, climax + 0.14 + idx * 0.055, freq, 0.38, 0.075);
  });

  // Warm classroom applause right after the climax chord hits
  playWarmApplause(ctx, climax + 0.12, 2.2);
}

function playSuspenseDrumroll(ctx: AudioContext, startTime: number, durationSec = 1.75): void {
  const hits = 22;
  for (let i = 0; i < hits; i++) {
    const p = i / (hits - 1);
    // Accelerating spacing + crescendo toward champion reveal
    const offset = startTime + Math.pow(p, 0.83) * durationSec;
    const freq = 102 + p * 46;
    const vol = 0.05 + p * 0.17;
    playTimpani(ctx, offset, freq, vol);
  }
}

/**
 * Plays the accelerating suspense timpani drumroll right before #1 Champion is revealed.
 */
export function playPodiumSuspenseDrumroll(durationSec = 1.75): void {
  runWithUnlockedAudio((ctx) => {
    playSuspenseDrumroll(ctx, ctx.currentTime + 0.01, durationSec);
  });
}

/**
 * Soft sparkling cue when lower ranks (#4..#10) roll onto the board first.
 */
export function playPodiumListCue(): void {
  runWithUnlockedAudio((ctx) => {
    const now = ctx.currentTime + 0.01;
    [392.0, 440.0, 523.25].forEach((freq, i) => {
      playBellChime(ctx, now + i * 0.09, freq, 0.28, 0.085);
    });
  });
}

/**
 * Staged reveal chime for 3rd place or 2nd place.
 */
export function playPodiumPlaceReveal(rank: 3 | 2): void {
  runWithUnlockedAudio((ctx) => {
    const now = ctx.currentTime + 0.01;
    if (rank === 3) {
      playTimpani(ctx, now, 130.81, 0.22);
      playBellChime(ctx, now + 0.02, 523.25, 0.36, 0.14);
      playBellChime(ctx, now + 0.09, 659.25, 0.36, 0.12);
    } else {
      playTimpani(ctx, now, 146.83, 0.24);
      playBellChime(ctx, now + 0.02, 659.25, 0.36, 0.15);
      playBellChime(ctx, now + 0.09, 783.99, 0.38, 0.13);
    }
  });
}

/**
 * Grand 1st-place champion brass anthem + cymbal + harp + warm classroom applause.
 */
export function playPodiumChampionReveal(): void {
  runWithUnlockedAudio((ctx) => {
    const now = ctx.currentTime + 0.01;
    scheduleVictoryAnthem(ctx, now);
  });
}

/**
 * Full synchronized podium entrance celebration.
 */
export function playPodiumCelebration(): void {
  playPodiumChampionReveal();
}

/**
 * Instant replayable congratulations fanfare + applause (triggered by the Congratulate button).
 */
export function playCongratulateFanfare(winnerAvatar?: number): void {
  void winnerAvatar;
  stopPodiumCheerUpSound();
  runWithUnlockedAudio((ctx) => {
    const now = ctx.currentTime + 0.01;
    scheduleVictoryAnthem(ctx, now);
  });
}

const PODIUM_RANK_AUDIO_URLS: Record<number, string> = {
  1: '/audio/podium-rank-1.mp3',
  2: '/audio/podium-rank-2.mp3',
  3: '/audio/podium-rank-3.mp3',
};

const PODIUM_CHEER_UP_URL = '/audio/podium-cheer-up.mp3';

const podiumRankClips = new Map<number, HTMLAudioElement>();
let activePodiumClip: HTMLAudioElement | null = null;

let cheerUpClip: HTMLAudioElement | null = null;
let cheerUpPlaying = false;
const cheerUpListeners = new Set<(playing: boolean) => void>();

function notifyCheerUpState(playing: boolean): void {
  if (cheerUpPlaying === playing) return;
  cheerUpPlaying = playing;
  cheerUpListeners.forEach((cb) => cb(playing));
}

function getPodiumCheerUpClip(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!cheerUpClip) {
    const el = new Audio(PODIUM_CHEER_UP_URL);
    el.preload = 'auto';
    el.volume = 0.92;
    el.addEventListener('ended', () => notifyCheerUpState(false));
    el.addEventListener('pause', () => {
      if (el.ended || el.currentTime === 0) {
        notifyCheerUpState(false);
      }
    });
    cheerUpClip = el;
  }
  return cheerUpClip;
}

export function isPodiumCheerUpPlaying(): boolean {
  return cheerUpPlaying;
}

export function subscribePodiumCheerUp(cb: (playing: boolean) => void): () => void {
  cheerUpListeners.add(cb);
  cb(cheerUpPlaying);
  return () => {
    cheerUpListeners.delete(cb);
  };
}

/**
 * Stops the 4th+ morale-boost track cleanly and resets it to the beginning.
 */
export function stopPodiumCheerUpSound(): void {
  if (cheerUpClip) {
    cheerUpClip.pause();
    try {
      cheerUpClip.currentTime = 0;
    } catch {
      // ignore
    }
  }
  notifyCheerUpState(false);
}

/**
 * Toggles the manual 4th+ morale-boost track ("Xafa bo'lish yo'q!").
 * Stops any playing rank 1/2/3 clip so audio tracks never overlap.
 */
export function togglePodiumCheerUpSound(): boolean {
  if (cheerUpPlaying) {
    stopPodiumCheerUpSound();
    return false;
  }
  const clip = getPodiumCheerUpClip();
  if (!clip) return false;

  stopPodiumRankClickSound();
  try {
    clip.currentTime = 0;
  } catch {
    // ignore
  }
  notifyCheerUpState(true);
  const p = clip.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      notifyCheerUpState(false);
    });
  }
  return true;
}

function getPodiumRankClip(rank: number): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const url = PODIUM_RANK_AUDIO_URLS[rank];
  if (!url) return null;
  let el = podiumRankClips.get(rank);
  if (!el) {
    el = new Audio(url);
    el.preload = 'auto';
    el.volume = 0.95;
    podiumRankClips.set(rank, el);
  }
  return el;
}

/**
 * Pre-buffers the 1st/2nd/3rd place MP3 clips (and optionally the host-only 4th+ cheer-up track).
 */
export function preloadPodiumRankSounds(includeCheerUp = false): void {
  [1, 2, 3].forEach((rank) => {
    getPodiumRankClip(rank);
  });
  if (includeCheerUp) {
    getPodiumCheerUpClip();
  }
}

/**
 * Stops any currently playing podium rank voice clip cleanly.
 */
export function stopPodiumRankClickSound(): void {
  if (activePodiumClip) {
    activePodiumClip.pause();
    try {
      activePodiumClip.currentTime = 0;
    } catch {
      // ignore
    }
    activePodiumClip = null;
  }
}

/**
 * Plays the custom MP3 clip for 1st, 2nd, or 3rd place when its avatar is clicked on the podium.
 * Automatically stops any previously playing podium clip or cheer-up track so clips never overlap.
 */
export function playPodiumRankClickSound(rank: number, fallbackAvatar?: number): void {
  stopPodiumCheerUpSound();
  const clip = getPodiumRankClip(rank);
  if (!clip) {
    if (fallbackAvatar !== undefined) playAvatarSound(fallbackAvatar);
    return;
  }

  if (activePodiumClip && activePodiumClip !== clip) {
    activePodiumClip.pause();
    try {
      activePodiumClip.currentTime = 0;
    } catch {
      // ignore
    }
  }

  activePodiumClip = clip;
  try {
    clip.currentTime = 0;
  } catch {
    // ignore
  }
  const p = clip.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      if (fallbackAvatar !== undefined) playAvatarSound(fallbackAvatar);
    });
  }
}
