class TennisSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private muted = false;
  private isUnlocked = false;
  private listenersInstalled = false;
  private visibilityListenerInstalled = false;
  private pendingResumePromise: Promise<void> | null = null;

  private readonly gestureEvents: ReadonlyArray<keyof WindowEventMap> = [
    'pointerdown',
    'touchstart',
    'touchend',
    'mousedown',
    'click',
    'keydown',
  ];

  private readonly handleUserGesture = () => {
    this.unlock();
  };

  private readonly handleVisibilityChange = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (this.ctx && this.ctx.state !== 'running') {
      this.isUnlocked = false;
      this.ctx.resume().catch(() => {});
      this.attachGestureListeners();
    }
  };

  private configureAudioSession() {
    try {
      const nav = window.navigator as Navigator & {
        audioSession?: { type?: string };
      };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // AudioSession API is Safari-specific; ignore when unsupported
    }
  }

  private attachGestureListeners() {
    if (typeof window === 'undefined' || this.listenersInstalled) return;
    this.listenersInstalled = true;
    for (const evt of this.gestureEvents) {
      window.addEventListener(evt, this.handleUserGesture, { capture: true, passive: true });
    }
  }

  private detachGestureListeners() {
    if (typeof window === 'undefined' || !this.listenersInstalled) return;
    this.listenersInstalled = false;
    for (const evt of this.gestureEvents) {
      window.removeEventListener(evt, this.handleUserGesture, true);
    }
  }

  public installUnlockListeners() {
    if (typeof window === 'undefined') return;
    this.attachGestureListeners();
    if (!this.visibilityListenerInstalled && typeof document !== 'undefined') {
      this.visibilityListenerInstalled = true;
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private createContextIfNeeded(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.configureAudioSession();
      try {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      } catch {
        this.ctx = new AudioCtx();
      }
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
      this.ctx.onstatechange = () => {
        if (!this.ctx) return;
        if (this.ctx.state === 'running') {
          this.isUnlocked = true;
          this.detachGestureListeners();
        } else if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
          this.isUnlocked = false;
          this.attachGestureListeners();
        }
      };
    }
    return this.ctx;
  }

  private playSilentWarmupPulse(ctx: AudioContext) {
    try {
      // 1-sample silent buffer + zero-gain node reliably wakes iOS WebKit & Android Chrome audio hardware
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const silentGain = ctx.createGain();
      silentGain.gain.setValueAtTime(0.00001, ctx.currentTime);
      source.connect(silentGain);
      silentGain.connect(ctx.destination);
      source.start(0);
    } catch {
      // Ignore hardware warm-up failure
    }
  }

  /**
   * Synchronously unlocks and warms up the mobile Web Audio pipeline inside a user gesture.
   */
  public unlock() {
    if (typeof window === 'undefined') return;
    const ctx = this.createContextIfNeeded();
    if (!ctx) return;

    this.configureAudioSession();

    if (!this.isUnlocked || ctx.state !== 'running') {
      this.playSilentWarmupPulse(ctx);
      if (ctx.state !== 'running') {
        const resumePromise = ctx
          .resume()
          .then(() => {
            if (this.ctx && this.ctx.state === 'running') {
              this.isUnlocked = true;
              this.detachGestureListeners();
            }
          })
          .catch(() => {})
          .finally(() => {
            if (this.pendingResumePromise === resumePromise) {
              this.pendingResumePromise = null;
            }
          });
        this.pendingResumePromise = resumePromise;
      } else {
        this.isUnlocked = true;
        this.detachGestureListeners();
      }
    }
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if ((this.muted && !allowWhenMuted) || typeof window === 'undefined') return null;
    const ctx = this.createContextIfNeeded();
    if (!ctx) return null;
    if (ctx.state !== 'running') {
      this.attachGestureListeners();
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, ctx.currentTime);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  /**
   * Runs a synth callback only once the AudioContext is actually running, using a tiny
   * lookahead so mobile audio threads never drop or clip the opening attack transient.
   */
  private withReadyContext(
    playFn: (ctx: AudioContext, output: AudioNode, startTime: number) => void
  ) {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.createContextIfNeeded();
    if (!ctx) return;

    const invoke = () => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const output = this.getOutputNode(this.ctx);
      // 6ms lookahead keeps mobile audio hardware from swallowing short percussive attacks
      const startTime = this.ctx.currentTime + 0.006;
      playFn(this.ctx, output, startTime);
    };

    if (ctx.state === 'running') {
      invoke();
      return;
    }

    this.attachGestureListeners();
    const requestedAt = performance.now();
    const resumeAttempt = this.pendingResumePromise ?? ctx.resume().catch(() => {});
    void resumeAttempt.then(() => {
      // Only play deferred cue if AudioContext resumed promptly (avoid stale late bursts)
      if (performance.now() - requestedAt <= 420 && this.ctx && this.ctx.state === 'running') {
        this.isUnlocked = true;
        this.detachGestureListeners();
        invoke();
      }
    });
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
    if (!muted) {
      this.unlock();
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public shutdown() {
    this.muted = true;
    this.isUnlocked = false;
    this.pendingResumePromise = null;
    this.detachGestureListeners();
    if (this.visibilityListenerInstalled && typeof document !== 'undefined') {
      this.visibilityListenerInstalled = false;
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.recordDest = null;
    this.masterGain = null;
    if (this.ctx) {
      const activeCtx = this.ctx;
      this.ctx = null;
      activeCtx.close().catch(() => {});
    }
  }

  public playHit(intensity: 'serve' | 'aggressive' | 'normal' | 'defensive' = 'normal') {
    this.withReadyContext((ctx, output, now) => {
      // Short percussive woody body thwack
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
        intensity === 'serve'
          ? 0.24
          : intensity === 'aggressive'
            ? 0.22
            : intensity === 'defensive'
              ? 0.12
              : 0.17;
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
    });
  }

  public playBounce() {
    this.withReadyContext((ctx, output, now) => {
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
    });
  }

  public playTick(urgent = false) {
    this.withReadyContext((ctx, output, now) => {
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
    });
  }

  public playPointResult(playerWon: boolean) {
    this.withReadyContext((ctx, output, now) => {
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
    });
  }
}

export const soundEngine = new TennisSoundEngine();
