import type { MusicGenre } from '../../shared/types';

type Channel = 'soundtrack' | 'gallery';
type TrackGenre = MusicGenre | 'soundtrack';
type Percussion = 'none' | 'pop' | 'techno' | 'jazz';

interface TrackConfig {
  bpm: number;
  root: number;
  scale: number[];
  pattern: (number | null)[];
  wave: OscillatorType;
  melodyEvery: number;
  melodyVolume: number;
  duration: number;
  bassEvery: number;
  pad: boolean;
  percussion: Percussion;
}

interface ChannelState {
  enabled: boolean;
  volume: number;
  genre: TrackGenre;
  gain: GainNode | null;
  nextTime: number;
  step: number;
}

export const MUSIC_CONFIGS: Record<TrackGenre, TrackConfig> = {
  classical: { bpm: 72, root: 220, scale: [0, 2, 4, 5, 7, 9, 11], pattern: [0, 2, 4, 6, 4, 2, 1, 3], wave: 'sine', melodyEvery: 2, melodyVolume: 0.11, duration: 1.5, bassEvery: 8, pad: true, percussion: 'none' },
  'new-age': { bpm: 60, root: 196, scale: [0, 2, 4, 7, 9], pattern: [0, 2, 4, 3, 1, 4, 2, 0], wave: 'sine', melodyEvery: 4, melodyVolume: 0.1, duration: 2.8, bassEvery: 8, pad: true, percussion: 'none' },
  pop: { bpm: 104, root: 261.63, scale: [0, 2, 4, 5, 7, 9, 11], pattern: [0, 4, 2, 5, 4, 2, 1, 4], wave: 'triangle', melodyEvery: 2, melodyVolume: 0.09, duration: 0.42, bassEvery: 4, pad: false, percussion: 'pop' },
  techno: { bpm: 128, root: 110, scale: [0, 3, 5, 7, 10], pattern: [0, null, 2, null, 1, null, 3, 2], wave: 'sawtooth', melodyEvery: 2, melodyVolume: 0.035, duration: 0.24, bassEvery: 2, pad: false, percussion: 'techno' },
  jazz: { bpm: 92, root: 233.08, scale: [0, 2, 3, 5, 7, 9, 10], pattern: [0, null, 3, 4, null, 2, 5, 4, 1, null, 3, null], wave: 'triangle', melodyEvery: 2, melodyVolume: 0.075, duration: 0.55, bassEvery: 4, pad: false, percussion: 'jazz' },
  ambient: { bpm: 50, root: 174.61, scale: [0, 2, 5, 7, 9], pattern: [0, 3, 1, 4, 2, null], wave: 'sine', melodyEvery: 8, melodyVolume: 0.075, duration: 3.8, bassEvery: 16, pad: true, percussion: 'none' },
  soundtrack: { bpm: 66, root: 174.61, scale: [0, 2, 3, 5, 7, 8, 10], pattern: [0, 2, 4, 3, 1, 5, 4, 2], wave: 'triangle', melodyEvery: 4, melodyVolume: 0.065, duration: 2.2, bassEvery: 8, pad: true, percussion: 'none' },
};

export class GameAudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private soundtrack: ChannelState = { enabled: false, volume: 0.35, genre: 'soundtrack', gain: null, nextTime: 0, step: 0 };
  private gallery: ChannelState = { enabled: false, volume: 0.5, genre: 'classical', gain: null, nextTime: 0, step: 0 };

  get contextState(): string {
    return this.context?.state ?? 'not-initialized';
  }

  configureSoundtrack(enabled: boolean, volume: number): void {
    this.soundtrack.enabled = enabled;
    this.soundtrack.volume = Math.max(0, Math.min(1, volume));
    this.afterConfigure('soundtrack');
  }

  async setSoundtrack(enabled: boolean, volume: number): Promise<void> {
    this.configureSoundtrack(enabled, volume);
    if (enabled) await this.unlock();
  }

  configureGallery(enabled: boolean, genre: MusicGenre, volume = 0.5): void {
    this.gallery.enabled = enabled;
    this.gallery.genre = genre;
    this.gallery.volume = Math.max(0, Math.min(1, volume));
    this.afterConfigure('gallery');
  }

  async setGallery(enabled: boolean, genre: MusicGenre, volume = 0.5): Promise<void> {
    this.configureGallery(enabled, genre, volume);
    if (enabled) await this.unlock();
  }

  async unlock(): Promise<void> {
    if (!this.soundtrack.enabled && !this.gallery.enabled) return;
    const context = this.ensureContext();
    if (context.state === 'suspended') await context.resume();
    this.applyVolume('soundtrack');
    this.applyVolume('gallery');
    this.startScheduler();
  }

  private ensureContext(): AudioContext {
    if (this.context) return this.context;
    if (typeof window === 'undefined' || !window.AudioContext) throw new Error('Web Audio non è supportato da questo browser');
    const context = new window.AudioContext();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(context.destination);
    for (const state of [this.soundtrack, this.gallery]) {
      state.gain = context.createGain();
      state.gain.gain.value = 0;
      state.gain.connect(this.master);
    }
    this.noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    return context;
  }

  private afterConfigure(channel: Channel): void {
    this.applyVolume(channel);
    if (this.context?.state === 'running' && (this.soundtrack.enabled || this.gallery.enabled)) this.startScheduler();
    else this.stopSchedulerIfIdle();
  }

  private applyVolume(channel: Channel): void {
    const state = this.channel(channel);
    if (!this.context || !state.gain) return;
    state.gain.gain.setTargetAtTime(state.enabled ? state.volume : 0, this.context.currentTime, 0.04);
  }

  private channel(channel: Channel): ChannelState {
    return channel === 'soundtrack' ? this.soundtrack : this.gallery;
  }

  private startScheduler(): void {
    if (this.timer !== null || !this.context || (!this.soundtrack.enabled && !this.gallery.enabled)) return;
    const now = this.context.currentTime;
    for (const state of [this.soundtrack, this.gallery]) {
      if (state.nextTime < now) state.nextTime = now + 0.05;
    }
    this.timer = window.setInterval(() => this.schedule(), 80);
    this.schedule();
  }

  private stopSchedulerIfIdle(): void {
    if (this.soundtrack.enabled || this.gallery.enabled || this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const horizon = context.currentTime + 0.25;
    this.scheduleChannel('soundtrack', horizon);
    this.scheduleChannel('gallery', horizon);
  }

  private scheduleChannel(channel: Channel, horizon: number): void {
    const context = this.context;
    const state = this.channel(channel);
    if (!context || !state.enabled || !state.gain) return;
    const config = MUSIC_CONFIGS[state.genre];
    const stepDuration = 60 / config.bpm / 2;
    if (state.nextTime < context.currentTime) state.nextTime = context.currentTime + 0.03;
    while (state.nextTime < horizon) {
      this.scheduleStep(channel, state.genre, state.step, state.nextTime, stepDuration);
      state.nextTime += stepDuration;
      state.step = (state.step + 1) % 64;
    }
  }

  private scheduleStep(channel: Channel, genre: TrackGenre, step: number, time: number, stepDuration: number): void {
    const config = MUSIC_CONFIGS[genre];
    if (step % config.melodyEvery === 0) {
      const degree = config.pattern[Math.floor(step / config.melodyEvery) % config.pattern.length];
      if (degree !== null) {
        const octave = step % 32 >= 16 ? 12 : 0;
        const semitones = config.scale[degree % config.scale.length] + Math.floor(degree / config.scale.length) * 12 + octave;
        this.tone(channel, config.root * 2 ** (semitones / 12), time, config.duration, config.melodyVolume, config.wave, 0.025);
      }
    }
    if (step % config.bassEvery === 0) {
      this.tone(channel, config.root / 2, time, stepDuration * Math.min(config.bassEvery, 8) * 0.9, 0.075, 'sine', 0.04);
    }
    if (config.pad && step % 16 === 0) {
      const duration = stepDuration * 15;
      this.tone(channel, config.root / 2, time, duration, 0.025, 'sine', 0.4);
      this.tone(channel, config.root * 2 ** (7 / 12) / 2, time, duration, 0.018, 'sine', 0.5);
    }
    if (config.percussion === 'techno') {
      if (step % 2 === 0) this.kick(channel, time, 0.16);
      this.noise(channel, time, 0.045, step % 2 === 0 ? 0.018 : 0.032, 6500);
    } else if (config.percussion === 'pop') {
      if (step % 4 === 0) this.kick(channel, time, 0.11);
      if (step % 2 === 1) this.noise(channel, time, 0.055, 0.025, 7000);
    } else if (config.percussion === 'jazz' && step % 4 === 2) {
      this.noise(channel, time, 0.12, 0.014, 4800);
    }
  }

  private tone(channel: Channel, frequency: number, time: number, duration: number, volume: number, wave: OscillatorType, attack: number): void {
    const context = this.context;
    const destination = this.channel(channel).gain;
    if (!context || !destination) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.05);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  private kick(channel: Channel, time: number, volume: number): void {
    const context = this.context;
    const destination = this.channel(channel).gain;
    if (!context || !destination) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(135, time);
    oscillator.frequency.exponentialRampToValueAtTime(45, time + 0.16);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(time);
    oscillator.stop(time + 0.22);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  private noise(channel: Channel, time: number, duration: number, volume: number, frequency: number): void {
    const context = this.context;
    const destination = this.channel(channel).gain;
    if (!context || !destination || !this.noiseBuffer) return;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'highpass';
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    source.start(time);
    source.stop(time + duration + 0.02);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
}

export const audioEngine = new GameAudioEngine();
