"use client";

/**
 * Cinema-grade synthesized Web Audio score for "A Midnight Ride".
 * Features:
 * - Soft celesta crystal chimes (Jingle Bells chorus) with warm stereo delay
 * - Gentle lush sleigh-night pad harmonies beneath the melody
 * - Crystalline sleigh bells & stereo-panned quiet galloping hoofbeats (left -> right)
 * Strictly muted until the shopper clicks "Play with sound".
 */

// Melody notes for Jingle Bells chorus: [freq Hz, offset sec, duration sec]
const JINGLE_NOTES: [number, number, number][] = [
  [659.25, 0.0, 0.24], [659.25, 0.28, 0.24], [659.25, 0.56, 0.48],
  [659.25, 1.12, 0.24], [659.25, 1.4, 0.24], [659.25, 1.68, 0.48],
  [659.25, 2.24, 0.24], [783.99, 2.52, 0.24], [523.25, 2.8, 0.34], [587.33, 3.16, 0.16], [659.25, 3.36, 0.85],
  [698.46, 4.35, 0.24], [698.46, 4.62, 0.24], [698.46, 4.89, 0.34], [698.46, 5.26, 0.16],
  [698.46, 5.45, 0.24], [659.25, 5.72, 0.24], [659.25, 5.99, 0.24], [659.25, 6.26, 0.14], [659.25, 6.42, 0.14],
  [659.25, 6.62, 0.24], [587.33, 6.89, 0.24], [587.33, 7.16, 0.24], [659.25, 7.43, 0.24], [587.33, 7.7, 0.46], [783.99, 8.2, 0.65],
];

// Soft warm winter pad chords synced underneath [notesHz[], startSec, durSec]
const PAD_CHORDS: [number[], number, number][] = [
  [[261.63, 329.63, 392.0], 0.0, 3.7],   // C major
  [[349.23, 440.0, 523.25], 3.75, 2.0],  // F major
  [[293.66, 349.23, 440.0], 5.75, 1.15], // Dm
  [[196.0, 293.66, 392.0], 6.9, 1.1],    // G5
];

class MidnightRideAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;
  private activeNodes: AudioNode[] = [];

  private ensureContext() {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.6 : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isEnabled() {
    return this.enabled;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (enabled) {
      const ctx = this.ensureContext();
      if (ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.6, ctx.currentTime, 0.04);
      }
    } else {
      this.stopAll();
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
    }
  }

  public pause() {
    this.ctx?.suspend().catch(() => {});
  }

  public resume() {
    if (this.enabled) this.ctx?.resume().catch(() => {});
  }

  public stopAll() {
    this.activeNodes.forEach((node) => {
      try {
        if ("stop" in node && typeof (node as OscillatorNode).stop === "function") {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.activeNodes = [];
  }

  /** Soft distant starlight shimmer chime at 0.00s. */
  public playOpeningChime() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    [1046.5, 1318.5, 1567.98, 2093.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);
      gain.gain.setValueAtTime(0.0005, now + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.048, now + idx * 0.075 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + idx * 0.075 + 1.45);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 1.5);
      this.activeNodes.push(osc);
    });
  }

  /** Orchestrated Jingle Bells + pad + sleigh bells + left->right stereo galloping hoofbeats. */
  public playRideScore() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.stopAll();
    const start = ctx.currentTime + 0.05;
    const rideSeconds = 7.85;

    // Gentle spatial shimmer delay bus for celesta sparkle
    const delayNode = ctx.createDelay(0.5);
    delayNode.delayTime.value = 0.22;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.22;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.24;
    delayNode.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(this.masterGain);
    this.activeNodes.push(delayNode, delayFeedback, delayWet);

    // 1. Warm winter string pad chords under the sky
    PAD_CHORDS.forEach(([freqs, offset, dur]) => {
      const chordStart = start + offset * 0.86;
      const chordDur = dur * 0.9;
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, chordStart);
        filter.type = "lowpass";
        filter.frequency.value = 720;

        gain.gain.setValueAtTime(0.0005, chordStart);
        gain.gain.linearRampToValueAtTime(0.018, chordStart + 0.35);
        gain.gain.linearRampToValueAtTime(0.014, chordStart + chordDur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0004, chordStart + chordDur + 0.45);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(chordStart);
        osc.stop(chordStart + chordDur + 0.5);
        this.activeNodes.push(osc);
      });
    });

    // 2. Stereo panner following horses smoothly from left (-0.88) to right (+0.88)
    const panner =
      typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(-0.88, start);
      panner.pan.linearRampToValueAtTime(0.88, start + rideSeconds);
      panner.connect(this.masterGain);
      panner.connect(delayNode);
    }
    const targetBus = panner ?? this.masterGain;

    // 3. Crystalline celesta Jingle Bells lead
    JINGLE_NOTES.forEach(([freq, offset, dur]) => {
      const noteStart = start + offset * 0.86;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmGain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, noteStart);
      harmonic.type = "triangle";
      harmonic.frequency.setValueAtTime(freq * 2, noteStart);
      harmGain.gain.value = 0.18;

      gain.gain.setValueAtTime(0.0005, noteStart);
      gain.gain.linearRampToValueAtTime(0.088, noteStart + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0005, noteStart + Math.max(0.28, dur * 1.25));

      osc.connect(gain);
      harmonic.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(targetBus);

      osc.start(noteStart);
      harmonic.start(noteStart);
      osc.stop(noteStart + dur * 1.3 + 0.18);
      harmonic.stop(noteStart + dur * 1.3 + 0.18);
      this.activeNodes.push(osc, harmonic);
    });

    // 4. Shimmering sleigh bells (filtered metallic sparkle every beat)
    const bellBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.11), ctx.sampleRate);
    const bellData = bellBuffer.getChannelData(0);
    for (let i = 0; i < bellData.length; i++) {
      bellData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bellData.length * 0.34));
    }

    for (let t = 0; t < rideSeconds; t += 0.32) {
      const src = ctx.createBufferSource();
      src.buffer = bellBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 6400 + Math.random() * 1100;
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.value = 0.028;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(targetBus);
      src.start(start + t);
      this.activeNodes.push(src);
    }

    // 5. Soft stereo-panned twin-horse gallop cadence (left -> right)
    const hoofPattern = [0, 0.105, 0.23, 0.32];
    for (let beat = 0; beat < rideSeconds; beat += 0.56) {
      hoofPattern.forEach((sub, idx) => {
        const hit = start + beat + sub;
        if (hit > start + rideSeconds) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(125 - idx * 14, hit);
        osc.frequency.exponentialRampToValueAtTime(46, hit + 0.06);
        gain.gain.setValueAtTime(0.001, hit);
        gain.gain.linearRampToValueAtTime(idx < 2 ? 0.042 : 0.026, hit + 0.007);
        gain.gain.exponentialRampToValueAtTime(0.0007, hit + 0.075);
        osc.connect(gain);
        gain.connect(targetBus);
        osc.start(hit);
        osc.stop(hit + 0.085);
        this.activeNodes.push(osc);
      });
    }
  }
}

export const midnightRideAudio = new MidnightRideAudioEngine();
