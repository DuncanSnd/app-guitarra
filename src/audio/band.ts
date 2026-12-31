/**
 * Toca eventos no relógio do AudioContext. O temporizador só acorda o agendador: quem
 * decide o instante de cada som é o `Scheduler`.
 */

import { TRACKS, type BandEvent, type Channel, type Sound, type Track, type Volumes } from '../music/events';
import { Scheduler, type BarSource, type Place, type Scheduled } from '../music/scheduler';
import { CHANNEL_GAINS, renderSound, soundKey, volumeToGain } from './instruments';

const WAKE_MS = 40;
const AHEAD_SECONDS = 0.3;
/** Com a página escondida, o navegador só acorda uma vez por segundo. */
const AHEAD_HIDDEN_SECONDS = 2.5;
const RELEASE_SECONDS = 0.03;

interface Session {
  scheduler: Scheduler<BandEvent>;
  bus: GainNode;
  nodes: Set<AudioBufferSourceNode>;
  timer: ReturnType<typeof setInterval>;
  onEnd: () => void;
}

export class Band {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly output: AudioNode;
  private volumes: Volumes = { bateria: 80, baixo: 80, harmonia: 80, metronomo: 80 };
  private channels: Partial<Record<Channel, GainNode>> = {};
  private session: Session | null = null;
  private pausedByUser = false;
  /** O sistema interrompeu o som: uma ligação, por exemplo. */
  onInterrupted: (() => void) | null = null;

  private constructor(private readonly context: AudioContext) {
    // Segura os picos quando os volumes estão altos.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(context.destination);
    this.output = limiter;
    document.addEventListener('visibilitychange', this.wake);
    context.addEventListener('statechange', () => {
      if (this.session && !this.pausedByUser && context.state !== 'running') this.onInterrupted?.();
    });
  }

  /** Chamar dentro de um toque. `playback` troca resposta imediata por som sem falhas. */
  static async create(): Promise<Band> {
    const context = new AudioContext({ latencyHint: 'playback' });
    await context.resume();
    return new Band(context);
  }

  async dispose(): Promise<void> {
    this.stop();
    document.removeEventListener('visibilitychange', this.wake);
    if (this.context.state !== 'closed') await this.context.close();
  }

  /** Sintetiza o que falta, cedendo a vez à tela entre um som e outro. */
  async prepare(sounds: readonly Sound[]): Promise<void> {
    let yielded = performance.now();
    for (const sound of sounds) {
      if (this.buffers.has(soundKey(sound))) continue;
      this.bufferOf(sound);
      if (performance.now() - yielded > 30) {
        await new Promise((resolve) => setTimeout(resolve));
        yielded = performance.now();
      }
    }
  }

  async start(source: BarSource<BandEvent>, bpm: number, onEnd: () => void): Promise<void> {
    this.stop();
    this.pausedByUser = false;
    await this.context.resume();
    const bus = this.context.createGain();
    bus.connect(this.output);
    this.channels = {};
    for (const channel of [...TRACKS, 'contagem'] as const) {
      const gain = this.context.createGain();
      gain.gain.value = this.gainOf(channel);
      gain.connect(bus);
      this.channels[channel] = gain;
    }
    this.session = {
      scheduler: new Scheduler(source, bpm, this.context.currentTime + 0.15),
      bus,
      nodes: new Set(),
      timer: setInterval(this.wake, WAKE_MS),
      onEnd,
    };
    this.wake();
  }

  stop(): void {
    const { session, context } = this;
    if (!session) return;
    this.session = null;
    clearInterval(session.timer);
    const finish = (): void => {
      for (const node of session.nodes) node.stop();
      session.bus.disconnect();
    };
    if (context.state !== 'running') return finish();
    session.bus.gain.setTargetAtTime(0, context.currentTime, 0.012); // sem estalo
    setTimeout(finish, 120);
  }

  /** Para o próprio relógio de áudio: ao continuar, nada sai do lugar. */
  async pause(): Promise<void> {
    this.pausedByUser = true;
    await this.context.suspend();
  }

  async resume(): Promise<void> {
    await this.context.resume();
    this.pausedByUser = false;
    this.wake();
  }

  setBpm(bpm: number): void {
    this.session?.scheduler.setBpm(bpm);
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    for (const track of TRACKS) {
      this.channels[track]?.gain.setTargetAtTime(this.gainOf(track), this.context.currentTime, 0.02);
    }
  }

  /** O que está soando agora, descontado o atraso que o navegador informa. */
  place(): Place | null {
    const latency = this.context.outputLatency || this.context.baseLatency || 0;
    return this.session?.scheduler.place(this.context.currentTime - latency) ?? null;
  }

  private gainOf(channel: Channel): number {
    const volume = channel === 'contagem' ? 80 : this.volumes[channel as Track];
    return CHANNEL_GAINS[channel] * volumeToGain(volume);
  }

  private bufferOf(sound: Sound): AudioBuffer {
    const key = soundKey(sound);
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const samples = renderSound(sound, this.context.sampleRate);
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(key, buffer);
    }
    return buffer;
  }

  private readonly wake = (): void => {
    const { session, context } = this;
    if (!session || context.state !== 'running') return;
    const now = context.currentTime;
    const ahead = document.hidden ? AHEAD_HIDDEN_SECONDS : AHEAD_SECONDS;
    for (const item of session.scheduler.collect(now, now + ahead)) this.schedule(session, item);
    const end = session.scheduler.endTime;
    if (end !== null && now >= end) {
      this.stop();
      session.onEnd();
    }
  };

  private schedule(session: Session, { time, event, secondsPerBeat }: Scheduled<BandEvent>): void {
    const { context } = this;
    const node = context.createBufferSource();
    node.buffer = this.bufferOf(event.sound);
    const gain = context.createGain();
    gain.gain.value = event.velocity;
    node.connect(gain).connect(this.channels[event.track]!);
    const start = Math.max(time, context.currentTime);
    node.start(start);
    if (event.beats !== null) {
      const end = start + event.beats * secondsPerBeat;
      gain.gain.setTargetAtTime(0, end, RELEASE_SECONDS);
      node.stop(end + RELEASE_SECONDS * 8);
    }
    session.nodes.add(node);
    node.onended = () => {
      session.nodes.delete(node);
      gain.disconnect();
    };
  }
}
