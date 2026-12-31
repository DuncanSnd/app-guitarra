/**
 * Toca eventos no relógio do AudioContext. O temporizador só acorda o agendador: quem
 * decide o instante de cada som é o `Scheduler`.
 */

import type { BandEvent, Sound, Volumes } from '../music/events';
import { Scheduler, type BarSource, type Place, type Scheduled } from '../music/scheduler';
import { renderSound, soundKey, variantsOf } from './instruments';
import { createLimiter, createRoom, Mixer } from './mixer';

const WAKE_MS = 40;
const AHEAD_SECONDS = 0.3;
/** Com a página escondida, o navegador só acorda uma vez por segundo. */
const AHEAD_HIDDEN_SECONDS = 2.5;

interface Session {
  scheduler: Scheduler<BandEvent>;
  mixer: Mixer;
  timer: ReturnType<typeof setInterval>;
  onEnd: () => void;
}

export class Band {
  /** Cada som tem uma ou mais versões, tocadas em rodízio. */
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly turns = new Map<string, number>();
  private readonly output: AudioNode;
  private readonly room: AudioBuffer;
  private volumes: Volumes = { bateria: 80, baixo: 80, harmonia: 80, metronomo: 80 };
  private session: Session | null = null;
  private pausedByUser = false;
  /** O sistema interrompeu o som: uma ligação, por exemplo. */
  onInterrupted: (() => void) | null = null;

  private constructor(private readonly context: AudioContext) {
    this.output = createLimiter(context);
    this.room = createRoom(context);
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

  /** Sintetiza a primeira versão de cada som, cedendo a vez à tela entre um e outro. */
  async prepare(sounds: readonly Sound[]): Promise<void> {
    let yielded = performance.now();
    for (const sound of sounds) {
      if (this.buffers.has(soundKey(sound))) continue;
      this.renderNext(sound);
      if (performance.now() - yielded > 30) {
        await new Promise((resolve) => setTimeout(resolve));
        yielded = performance.now();
      }
    }
  }

  /** As outras versões ficam prontas com a música já tocando, uma por vez, para começar logo. */
  async enrich(sounds: readonly Sound[]): Promise<void> {
    const { session } = this;
    for (const sound of sounds) {
      while (this.session === session && this.renderNext(sound)) {
        await new Promise((resolve) => setTimeout(resolve, WAKE_MS));
      }
    }
  }

  async start(source: BarSource<BandEvent>, bpm: number, onEnd: () => void): Promise<void> {
    this.stop();
    this.pausedByUser = false;
    await this.context.resume();
    this.session = {
      scheduler: new Scheduler(source, bpm, this.context.currentTime + 0.15),
      mixer: new Mixer(this.context, this.output, this.room, this.volumes),
      timer: setInterval(this.wake, WAKE_MS),
      onEnd,
    };
    this.wake();
  }

  stop(): void {
    const { session } = this;
    if (!session) return;
    this.session = null;
    clearInterval(session.timer);
    session.mixer.close();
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
    this.session?.mixer.setVolumes(volumes);
  }

  /** O que está soando agora, descontado o atraso que o navegador informa. */
  place(): Place | null {
    const latency = this.context.outputLatency || this.context.baseLatency || 0;
    return this.session?.scheduler.place(this.context.currentTime - latency) ?? null;
  }

  /** Sintetiza a próxima versão que falta; `false` quando o som está completo. */
  private renderNext(sound: Sound): boolean {
    const key = soundKey(sound);
    const ready = this.buffers.get(key) ?? [];
    if (ready.length >= variantsOf(sound)) return false;
    const samples = renderSound(sound, this.context.sampleRate, ready.length);
    const buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
    buffer.getChannelData(0).set(samples);
    this.buffers.set(key, [...ready, buffer]);
    return true;
  }

  private bufferOf(sound: Sound): AudioBuffer {
    const key = soundKey(sound);
    if (!this.buffers.has(key)) this.renderNext(sound);
    const versions = this.buffers.get(key)!;
    const turn = this.turns.get(key) ?? 0;
    this.turns.set(key, turn + 1);
    return versions[turn % versions.length]!;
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

  private schedule({ mixer }: Session, { time, event, secondsPerBeat }: Scheduled<BandEvent>): void {
    const start = Math.max(time + (event.delay ?? 0), this.context.currentTime);
    mixer.play(this.bufferOf(event.sound), event, start, secondsPerBeat);
  }
}
