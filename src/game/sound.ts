class TennisSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private muted = false;

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if ((this.muted && !allowWhenMuted) || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, ctx.currentTime);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  public getRecordingAudioTrack(): MediaStreamTrack | null {
    try {
      const ctx = this.ensureContext(true);
      if (!ctx || typeof ctx.createMediaStreamDestination !== 'function') return null;
      const out = this.getOutputNode(ctx);
      if (!this.recordDest) {
        this.recordDest = ctx.createMediaStreamDestination();
        out.connect(this.recordDest);
      }
      const tracks = this.recordDest.stream.getAudioTracks();
      return tracks.length > 0 ? tracks[0] : null;
    } catch {
      return null;
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public shutdown() {
    this.muted = true;
    this.recordDest = null;
    this.masterGain = null;
    if (this.ctx) {
      const activeCtx = this.ctx;
      this.ctx = null;
      activeCtx.close().catch(() => {});
    }
  }

  public playHit(intensity: 'serve' | 'aggressive' | 'normal' | 'defensive' = 'normal') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const output = this.getOutputNode(ctx);

    const now = ctx.currentTime;

    // Short percussive filtered noise burst + low woody body thwack
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const baseFreq =
      intensity === 'serve'
        ? 165
        : intensity === 'aggressive'
          ? 185
          : intensity === 'defensive'
            ? 125
            : 150;

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);

    const peakGain =
      intensity === 'serve' ? 0.24 : intensity === 'aggressive' ? 0.22 : intensity === 'defensive' ? 0.12 : 0.17;
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(output);
    osc.start(now);
    osc.stop(now + 0.1);

    // Crisp string snap
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'sine';
    snapOsc.frequency.setValueAtTime(intensity === 'serve' ? 760 : 620, now);
    snapOsc.frequency.exponentialRampToValueAtTime(210, now + 0.035);
    snapGain.gain.setValueAtTime(peakGain * 0.45, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    snapOsc.connect(snapGain);
    snapGain.connect(output);
    snapOsc.start(now);
    snapOsc.stop(now + 0.045);
  }

  public playBounce() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const output = this.getOutputNode(ctx);

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.06);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(output);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playTick(urgent = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const output = this.getOutputNode(ctx);

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 640, now);
    gain.gain.setValueAtTime(urgent ? 0.06 : 0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    osc.connect(gain);
    gain.connect(output);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playPointResult(playerWon: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const output = this.getOutputNode(ctx);

    const now = ctx.currentTime;
    const freqs = playerWon ? [440, 554.37] : [260, 196];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const start = now + idx * 0.075;
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(output);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }
}

export const soundEngine = new TennisSoundEngine();
