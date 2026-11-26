/**
 * Pure Web Audio API synthesizer for the Phase 5 Interactive Ceremony Stage (/live).
 * Generates a realistic rising-tension snare drumroll, swoosh transitions, and victory fanfare
 * with zero external audio asset dependencies.
 */
export class CeremonyAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private drumrollTimer: number | null = null;
  private isMuted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const bufferSize = this.ctx.sampleRate * 1.5;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.stopDrumroll();
    }
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Subtle theatrical spotlight chime when advancing to Category Intro / Nominees.
   */
  playSpotlightCue() {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.25); // G5

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /**
   * Starts an accelerating snare drumroll + low timpani heartbeat until stopped or Winner Reveal.
   */
  startDrumroll() {
    this.stopDrumroll();
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const startTime = performance.now();
    let step = 0;

    const triggerHit = () => {
      if (this.isMuted || !this.ctx || !this.noiseBuffer) return;
      const elapsedSec = (performance.now() - startTime) / 1000;
      // Ramp intensity from 0.2 -> 1.0 over 5 seconds
      const intensity = Math.min(1, 0.22 + elapsedSec * 0.16);
      const now = this.ctx.currentTime;

      // Filtered noise snare burst
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(900 + intensity * 1900, now);
      filter.Q.setValueAtTime(1.4, now);

      const gain = this.ctx.createGain();
      const peak = 0.06 + intensity * 0.14;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.085);

      // Every 4th beat add a warm low timpani pulse
      if (step % 4 === 0) {
        const osc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(98 + intensity * 24, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);

        subGain.gain.setValueAtTime(0.001, now);
        subGain.gain.linearRampToValueAtTime(0.08 + intensity * 0.08, now + 0.01);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

        osc.connect(subGain);
        subGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.16);
      }

      step++;
      // Accelerate interval from ~95ms down to ~42ms
      const nextIntervalMs = Math.max(42, 95 - elapsedSec * 12);
      this.drumrollTimer = window.setTimeout(triggerHit, nextIntervalMs);
    };

    triggerHit();
  }

  stopDrumroll() {
    if (this.drumrollTimer !== null) {
      window.clearTimeout(this.drumrollTimer);
      this.drumrollTimer = null;
    }
  }

  /**
   * Stops the drumroll and plays a grand K-pop awards fanfare + cymbal shimmer on Winner Reveal.
   */
  playWinnerFanfare() {
    this.stopDrumroll();
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Bright cymbal crash shimmer
    if (this.noiseBuffer) {
      const crash = ctx.createBufferSource();
      crash.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(3600, now);

      const crashGain = ctx.createGain();
      crashGain.gain.setValueAtTime(0.001, now);
      crashGain.gain.linearRampToValueAtTime(0.22, now + 0.02);
      crashGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      crash.connect(hp);
      hp.connect(crashGain);
      crashGain.connect(ctx.destination);
      crash.start(now);
      crash.stop(now + 1.5);
    }

    // Triumphant brass-like Major 9th fanfare chord (C4 - G4 - B4 - D5 - E5)
    const notes = [261.63, 392.0, 493.88, 587.33, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = idx % 2 === 0 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(1100, now + 1.4);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.03);
      gain.gain.linearRampToValueAtTime(0.055, now + idx * 0.03 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.03);
      osc.stop(now + 1.65);
    });
  }

  dispose() {
    this.stopDrumroll();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
