import { MUSIC_TRACKS, indexTrack, type MusicId, type MusicStepEvent, type MusicTrackDef } from './music';

export type SfxId =
  | 'shootN'
  | 'shootM'
  | 'shootS'
  | 'shootL'
  | 'shootF'
  | 'enemyShoot'
  | 'hit'
  | 'metal'
  | 'explosion'
  | 'explosionBig'
  | 'bossHit'
  | 'bossAlarm'
  | 'bossDie'
  | 'jump'
  | 'land'
  | 'pickup'
  | 'weapon'
  | 'oneUp'
  | 'playerDie'
  | 'splash'
  | 'crate'
  | 'clear'
  | 'gameOver'
  | 'menuMove'
  | 'menuSelect'
  | 'pause'
  | 'resume'
  | 'tick'
  | 'deny'
  | 'shield'
  | 'warning'
  | 'checkpoint'
  | 'continue';

interface MusicSession {
  id: MusicId;
  gain: GainNode;
  step: number;
  nextTime: number;
  stepDuration: number;
  stepEvents: MusicStepEvent[][];
  steps: number;
}

const MUSIC_FADE_TIME = 0.18;
const MUSIC_LOOKAHEAD = 0.12;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private session: MusicSession | null = null;
  private timer: number | null = null;
  private currentTrack: MusicId | null = null;
  private pendingTrack: MusicId | null = null;
  private musicPaused = false;
  private musicVolume = 55;
  private sfxVolume = 80;
  private muted = false;

  constructor() {
    window.addEventListener('pointerdown', this.unlock, { passive: true });
    window.addEventListener('keydown', this.unlock);
    window.addEventListener('touchstart', this.unlock, { passive: true });
  }

  unlock = (): void => {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 22;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(compressor);
      compressor.connect(ctx.destination);
      this.noiseBuffer = this.makeNoiseBuffer(ctx);
      this.applyGains();
      void ctx.resume();
      if (this.pendingTrack) {
        const pending = this.pendingTrack;
        this.pendingTrack = null;
        this.currentTrack = pending;
        this.startSession(pending, MUSIC_FADE_TIME);
      }
    } catch {
      this.ctx = null;
    }
  };

  setVolumes(musicVolume: number, sfxVolume: number): void {
    this.musicVolume = Math.max(0, Math.min(100, musicVolume));
    this.sfxVolume = Math.max(0, Math.min(100, sfxVolume));
    this.applyGains();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const music = Math.pow(this.musicVolume / 100, 1.22) * 0.95;
    const sfx = Math.pow(this.sfxVolume / 100, 1.2) * 0.9;
    this.musicBus.gain.setTargetAtTime(music, now, 0.02);
    this.sfxBus.gain.setTargetAtTime(sfx, now, 0.02);
    this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 1, now, 0.015);
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /* ------------------------------------------------------------------ */
  /*  Music                                                              */
  /* ------------------------------------------------------------------ */

  playMusic(id: MusicId): void {
    if (!this.ctx) {
      this.pendingTrack = id;
      this.currentTrack = id;
      return;
    }
    if (this.currentTrack === id && this.session) return;
    this.currentTrack = id;
    this.startSession(id, MUSIC_FADE_TIME);
  }

  stopMusic(fade = 0.2): void {
    this.pendingTrack = null;
    this.currentTrack = null;
    this.stopSession(fade);
  }

  pauseMusic(): void {
    this.musicPaused = true;
    if (!this.session || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.session.gain.gain.cancelScheduledValues(now);
    this.session.gain.gain.setTargetAtTime(0.0001, now, 0.04);
  }

  resumeMusic(): void {
    this.musicPaused = false;
    if (!this.ctx || !this.session) {
      if (this.pendingTrack) this.unlock();
      return;
    }
    const now = this.ctx.currentTime;
    this.session.nextTime = Math.max(this.session.nextTime, now + 0.04);
    this.session.gain.gain.cancelScheduledValues(now);
    this.session.gain.gain.setTargetAtTime(1, now, 0.04);
    this.ensureTimer();
  }

  get isMusicPaused(): boolean {
    return this.musicPaused;
  }

  private startSession(id: MusicId, fadeTime: number): void {
    if (!this.ctx || !this.musicBus) {
      this.pendingTrack = id;
      return;
    }
    this.stopSession(0.12);
    const ctx = this.ctx;
    const track: MusicTrackDef = MUSIC_TRACKS[id];
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeTime);
    gain.connect(this.musicBus);
    const stepDuration = 60 / track.bpm / 4;
    this.session = {
      id,
      gain,
      step: 0,
      nextTime: ctx.currentTime + 0.05,
      stepDuration,
      stepEvents: indexTrack(track),
      steps: track.steps,
    };
    this.musicPaused = false;
    this.ensureTimer();
  }

  private ensureTimer(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(this.tick, 25);
  }

  private stopSession(fade: number): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    const old = this.session;
    this.session = null;
    if (!old || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fade / 3));
    window.setTimeout(() => {
      try {
        old.gain.disconnect();
      } catch {
        // already disconnected
      }
    }, Math.ceil((fade + 0.35) * 1000));
  }

  private tick = (): void => {
    const ctx = this.ctx;
    const session = this.session;
    if (!ctx || !session || this.musicPaused) return;
    const now = ctx.currentTime;
    if (session.nextTime < now - 0.35) {
      session.nextTime = now + 0.04;
    }
    let guard = 0;
    while (session.nextTime < now + MUSIC_LOOKAHEAD && guard < 24) {
      this.scheduleStep(session, session.step, session.nextTime);
      session.nextTime += session.stepDuration;
      session.step = (session.step + 1) % session.steps;
      guard++;
    }
  };

  private scheduleStep(session: MusicSession, step: number, time: number): void {
    const events = session.stepEvents[step];
    if (!events) return;
    for (const entry of events) this.scheduleMusicEvent(session, entry, time, session.stepDuration);
  }

  private scheduleMusicEvent(
    session: MusicSession,
    entry: MusicStepEvent,
    time: number,
    stepDuration: number,
  ): void {
    const { event, wave, gain } = entry;
    const ctx = this.ctx;
    if (!ctx) return;
    if (wave === 'noise' && event.drum) {
      this.playDrum(session.gain, event.drum, time, gain);
      return;
    }
    if (event.freq === undefined) return;
    const osc = ctx.createOscillator();
    osc.type = wave === 'noise' ? 'square' : wave;
    osc.frequency.setValueAtTime(event.freq, time);
    if (wave === 'square' || wave === 'sawtooth') {
      // tiny pitch drop gives the attack some bite
      osc.frequency.setValueAtTime(event.freq * 1.006, time);
      osc.frequency.exponentialRampToValueAtTime(event.freq, time + 0.025);
    }
    const env = ctx.createGain();
    const peak = Math.max(0.0002, gain);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(peak, time + 0.006);
    env.gain.setValueAtTime(peak, time + Math.max(0.012, stepDuration * event.duration * 0.55));
    env.gain.exponentialRampToValueAtTime(0.0001, time + stepDuration * event.duration + 0.04);
    osc.connect(env);
    env.connect(session.gain);
    const end = time + stepDuration * event.duration + 0.08;
    osc.start(time);
    osc.stop(end);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  private playDrum(destination: GainNode, drum: 'kick' | 'snare' | 'hat' | 'openhat', time: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const connectNoise = (start: number, duration: number, filterType: BiquadFilterType, freq: number, q: number, volume: number, freqEnd?: number): void => {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, start);
      if (freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);
      filter.Q.value = q;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(env);
      env.connect(destination);
      source.start(start);
      source.stop(start + duration + 0.03);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        env.disconnect();
      };
    };

    if (drum === 'kick') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 0.85), time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
      osc.connect(env);
      env.connect(destination);
      osc.start(time);
      osc.stop(time + 0.23);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
      // click transient
      connectNoise(time, 0.018, 'highpass', 1800, 0.7, gain * 0.16);
    } else if (drum === 'snare') {
      connectNoise(time, 0.14, 'bandpass', 1900, 0.8, gain * 0.5);
      connectNoise(time, 0.07, 'highpass', 3500, 0.7, gain * 0.2);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, time);
      osc.frequency.exponentialRampToValueAtTime(120, time + 0.08);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 0.3), time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
      osc.connect(env);
      env.connect(destination);
      osc.start(time);
      osc.stop(time + 0.14);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    } else if (drum === 'hat') {
      connectNoise(time, 0.032, 'highpass', 6200, 1.2, gain * 0.22);
    } else {
      connectNoise(time, 0.12, 'highpass', 5200, 1.1, gain * 0.2);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Sound effects                                                      */
  /* ------------------------------------------------------------------ */

  playSfx(id: SfxId): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    switch (id) {
      case 'shootN':
        this.tone('square', 820, 210, 0.09, 0.085);
        this.noise(0.045, 0.028, 'highpass', 1800, 2400);
        break;
      case 'shootM':
        this.tone('square', 1080, 340, 0.05, 0.06);
        this.noise(0.025, 0.02, 'highpass', 2200, 2800);
        break;
      case 'shootS':
        this.tone('sawtooth', 540, 180, 0.11, 0.065);
        this.noise(0.075, 0.045, 'lowpass', 1100, 360);
        break;
      case 'shootL':
        this.tone('sawtooth', 280, 1600, 0.14, 0.07);
        this.noise(0.04, 0.016, 'highpass', 2600, 3600);
        break;
      case 'shootF':
        this.noise(0.18, 0.075, 'lowpass', 800, 180);
        this.tone('triangle', 170, 70, 0.15, 0.06);
        break;
      case 'enemyShoot':
        this.tone('triangle', 440, 190, 0.1, 0.04);
        break;
      case 'hit':
        this.noise(0.035, 0.035, 'highpass', 1800, 2600);
        break;
      case 'metal':
        this.tone('square', 1700, 880, 0.055, 0.03);
        this.noise(0.03, 0.025, 'highpass', 2600, 3600);
        break;
      case 'explosion':
        this.noise(0.36, 0.17, 'lowpass', 1300, 260);
        this.tone('sine', 120, 34, 0.36, 0.11);
        break;
      case 'explosionBig':
        this.noise(0.75, 0.22, 'lowpass', 1100, 150);
        this.noise(0.34, 0.14, 'lowpass', 2000, 300, 0.08);
        this.tone('sine', 115, 28, 0.8, 0.14);
        this.tone('sawtooth', 70, 34, 0.5, 0.06);
        break;
      case 'bossHit':
        this.tone('square', 900, 520, 0.06, 0.025);
        this.noise(0.05, 0.03, 'bandpass', 1500, 800);
        break;
      case 'bossAlarm':
        for (let i = 0; i < 4; i++) {
          this.tone('square', i % 2 === 0 ? 490 : 660, i % 2 === 0 ? 490 : 660, 0.17, 0.055, i * 0.22, 0.02);
        }
        break;
      case 'warning':
        this.tone('square', 560, 560, 0.14, 0.05);
        this.tone('square', 560, 560, 0.14, 0.05, 0.26);
        break;
      case 'bossDie':
        this.noise(1.1, 0.22, 'lowpass', 1200, 120);
        this.tone('sine', 120, 25, 1.2, 0.16);
        for (let i = 0; i < 5; i++) {
          this.noise(0.2, 0.12, 'lowpass', 1600, 240, 0.18 + i * 0.16);
          this.tone('square', 420 - i * 50, 60, 0.16, 0.05, 0.18 + i * 0.16);
        }
        break;
      case 'jump':
        this.tone('square', 290, 540, 0.075, 0.028);
        break;
      case 'land':
        this.noise(0.045, 0.03, 'lowpass', 520, 180);
        break;
      case 'pickup':
        this.tone('square', 660, 660, 0.06, 0.045);
        this.tone('square', 880, 880, 0.06, 0.045, 0.055);
        this.tone('square', 1320, 1320, 0.09, 0.045, 0.11);
        break;
      case 'weapon':
        this.tone('square', 520, 780, 0.08, 0.04);
        this.tone('square', 780, 1170, 0.11, 0.035, 0.06);
        break;
      case 'oneUp':
        [523, 659, 784, 1046].forEach((f, i) => this.tone('square', f, f, 0.09, 0.05, i * 0.075));
        this.tone('triangle', 1046, 1046, 0.2, 0.04, 0.3);
        break;
      case 'playerDie':
        this.tone('square', 540, 70, 0.42, 0.1);
        this.noise(0.3, 0.12, 'lowpass', 1400, 200);
        this.tone('sawtooth', 220, 45, 0.35, 0.05, 0.1);
        break;
      case 'splash':
        this.noise(0.26, 0.07, 'bandpass', 950, 380, 0, 0.7);
        this.noise(0.1, 0.03, 'highpass', 2200, 1500, 0.03);
        break;
      case 'crate':
        this.noise(0.12, 0.075, 'lowpass', 700, 180);
        this.tone('square', 210, 100, 0.08, 0.03);
        break;
      case 'clear':
        this.jingle([
          [523, 0],
          [659, 0.09],
          [784, 0.18],
          [1046, 0.27],
          [1318, 0.39],
          [1568, 0.51],
        ]);
        break;
      case 'checkpoint':
        this.jingle([
          [659, 0],
          [880, 0.06],
          [1318, 0.12],
        ]);
        break;
      case 'continue':
        this.tone('triangle', 330, 660, 0.13, 0.05);
        this.tone('triangle', 660, 990, 0.15, 0.05, 0.12);
        break;
      case 'gameOver':
        this.jingle([
          [392, 0],
          [330, 0.2],
          [262, 0.4],
          [196, 0.66],
        ], 0.22);
        break;
      case 'menuMove':
        this.tone('square', 900, 900, 0.025, 0.025);
        break;
      case 'menuSelect':
        this.tone('square', 740, 740, 0.045, 0.035);
        this.tone('square', 1110, 1110, 0.07, 0.035, 0.05);
        break;
      case 'pause':
        this.tone('triangle', 620, 300, 0.1, 0.045);
        break;
      case 'resume':
        this.tone('triangle', 300, 620, 0.09, 0.04);
        break;
      case 'tick':
        this.tone('square', 820, 820, 0.035, 0.035);
        break;
      case 'deny':
        this.tone('square', 210, 120, 0.13, 0.05);
        break;
      case 'shield':
        this.tone('square', 1300, 620, 0.08, 0.03);
        this.noise(0.05, 0.02, 'highpass', 3000, 4000);
        break;
    }
  }

  private jingle(notes: Array<[number, number]>, duration = 0.085): void {
    for (const [freq, offset] of notes) {
      this.tone('square', freq, freq, duration, 0.055, offset, 0.01);
      this.tone('triangle', freq / 2, freq / 2, duration, 0.035, offset, 0.01);
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    delay = 0,
    attack = 0.005,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freqStart), t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + duration);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env);
    env.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  private noise(
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    delay = 0,
    q = 0.8,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(20, freqStart), t);
    if (freqEnd !== freqStart) filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.sfxBus);
    source.start(t);
    source.stop(t + duration + 0.03);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }
}
