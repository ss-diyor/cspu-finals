/**
 * Procedural Web Audio API character voices for all 20 Live Arena avatars (0..19).
 * Zero external audio assets, 0ms latency on tap, soft gain envelopes to prevent clipping.
 */

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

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

function playApplause(ctx: AudioContext, startTime: number, durationSec: number): void {
  const clapCount = Math.max(12, Math.round(durationSec * 16));
  for (let i = 0; i < clapCount; i++) {
    const progress = i / clapCount;
    const jitter = (Math.random() - 0.5) * 0.045;
    const t = startTime + progress * durationSec + Math.max(0, jitter);
    const envelope = progress < 0.15 ? progress / 0.15 : progress > 0.72 ? (1 - progress) / 0.28 : 1;
    const freq = 950 + Math.random() * 1150;
    playFilteredNoise(ctx, {
      start: t,
      duration: 0.065 + Math.random() * 0.04,
      freqStart: freq,
      freqEnd: freq * 0.75,
      q: 1.6 + Math.random() * 1.4,
      gainPeak: (0.045 + Math.random() * 0.045) * Math.max(0.2, envelope),
      type: 'bandpass',
    });
  }
}

function playTriumphChord(ctx: AudioContext, startTime: number): void {
  // Celebratory brass-bell fanfare arpeggio: G4 -> C5 -> E5 -> G5 -> C6
  const leadNotes = [
    { offset: 0.0, freq: 392.0, dur: 0.14, peak: 0.16 },
    { offset: 0.11, freq: 523.25, dur: 0.15, peak: 0.18 },
    { offset: 0.22, freq: 659.25, dur: 0.15, peak: 0.19 },
    { offset: 0.33, freq: 783.99, dur: 0.18, peak: 0.2 },
    { offset: 0.45, freq: 1046.5, dur: 0.75, peak: 0.22 },
  ];
  for (const n of leadNotes) {
    playTone(ctx, {
      type: 'triangle',
      start: startTime + n.offset,
      duration: n.dur,
      freqStart: n.freq,
      freqEnd: n.freq,
      gainPeak: n.peak,
    });
    playTone(ctx, {
      type: 'sine',
      start: startTime + n.offset,
      duration: n.dur * 0.9,
      freqStart: n.freq * 2,
      freqEnd: n.freq * 2,
      gainPeak: n.peak * 0.32,
    });
  }

  // Sustained warm major triad chord under the top C6
  const chordStart = startTime + 0.45;
  [261.63, 329.63, 392.0, 523.25, 659.25].forEach((freq) => {
    playTone(ctx, {
      type: 'triangle',
      start: chordStart,
      duration: 0.95,
      freqStart: freq,
      freqEnd: freq,
      gainPeak: 0.085,
    });
  });

  // High festive sparkle chimes
  [1046.5, 1318.5, 1568.0, 2093.0].forEach((freq, idx) => {
    playTone(ctx, {
      type: 'sine',
      start: chordStart + 0.12 + idx * 0.075,
      duration: 0.32,
      freqStart: freq,
      freqEnd: freq,
      gainPeak: 0.08,
    });
  });
}

/**
 * Full synchronized podium entrance celebration:
 * Soft drumroll + 3rd / 2nd place chimes + 1st place triumph fanfare + applause.
 */
export function playPodiumCelebration(winnerAvatar?: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + 0.02;

  // Soft building drumroll (0.0s .. 1.25s)
  for (let i = 0; i < 14; i++) {
    const t = now + i * 0.085;
    const swell = 0.03 + (i / 14) * 0.08;
    playFilteredNoise(ctx, {
      start: t,
      duration: 0.06,
      freqStart: 600 + i * 35,
      freqEnd: 420,
      q: 1.5,
      gainPeak: swell,
    });
  }

  // 3rd place chime (~0.25s) & 2nd place chime (~0.85s)
  playTone(ctx, {
    type: 'sine',
    start: now + 0.25,
    duration: 0.24,
    freqStart: 523.25,
    freqEnd: 523.25,
    gainPeak: 0.16,
  });
  playTone(ctx, {
    type: 'sine',
    start: now + 0.85,
    duration: 0.26,
    freqStart: 659.25,
    freqEnd: 659.25,
    gainPeak: 0.18,
  });

  // 1st place champion fanfare (~1.35s) + warm applause
  playTriumphChord(ctx, now + 1.32);
  playApplause(ctx, now + 1.55, 2.0);

  if (winnerAvatar !== undefined) {
    window.setTimeout(() => {
      playAvatarSound(winnerAvatar);
    }, 2650);
  }
}

/**
 * Instant replayable congratulations fanfare + applause (triggered by the Congratulate button).
 */
export function playCongratulateFanfare(winnerAvatar?: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + 0.01;
  playTriumphChord(ctx, now);
  playApplause(ctx, now + 0.35, 1.8);

  if (winnerAvatar !== undefined) {
    window.setTimeout(() => {
      playAvatarSound(winnerAvatar);
    }, 1450);
  }
}
