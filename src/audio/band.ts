/**
 * Toca eventos no relógio do AudioContext. O temporizador só acorda o agendador: quem
 * decide o instante de cada som é o `Scheduler`.
 */

import type { BandEvent, Sound, Volumes } from '../music/events';
import { Scheduler, type BarSource, type Place, type Scheduled } from '../music/scheduler';
import { renderSound, soundKey, variantsOf } from './instruments';
import { createLimiter, createRoom, Mixer, type Voice } from './mixer';
import { recordingsOf, type Kit } from './recordings';

const WAKE_MS = 40;
const AHEAD_SECONDS = 0.3;
/** Com a página escondida, o navegador só acorda uma vez por segundo. */
const AHEAD_HIDDEN_SECONDS = 2.5;
/** Rede lenta: melhor tocar com a síntese do que esperar. */
const LOAD_TIMEOUT_MS = 10_000;

interface Session {
  scheduler: Scheduler<BandEvent>;
  mixer: Mixer;
  timer: ReturnType<typeof setInterval>;
  onEnd: () => void;
}

export class Band {
  /** Cada som tem uma ou mais versões, tocadas em rodízio. */
  private readonly voices = new Map<string, Voice[]>();
  private readonly files = new Map<string, Promise<AudioBuffer>>();
  private kit: Kit = 'sintetizados';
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

  /**
   * Deixa cada som pronto para começar: carrega as gravações e sintetiza a primeira versão do que
   * não tem gravação, cedendo a vez à tela. Devolve o conjunto usado: se uma gravação falhar, todos
   * os sons são sintetizados, para a banda não misturar os dois.
   */
  async prepare(sounds: readonly Sound[], kit: Kit = 'sintetizados'): Promise<Kit> {
    this.kit = kit;
    if (kit === 'gravados') {
      try {
        await Promise.all(sounds.map((sound) => this.loadRecordings(sound)));
      } catch {
        this.kit = 'sintetizados';
      }
    }
    let yielded = performance.now();
    for (const sound of sounds) {
      if (this.voices.has(this.keyOf(sound))) continue;
      this.renderNext(sound);
      if (performance.now() - yielded > 30) {
        await new Promise((resolve) => setTimeout(resolve));
        yielded = performance.now();
      }
    }
    return this.kit;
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

  /** O que se ouve agora: desconta o atraso que o navegador informa e o do fone, em segundos. */
  place(extraDelay = 0): Place | null {
    const latency = this.context.outputLatency || this.context.baseLatency || 0;
    return this.session?.scheduler.place(this.context.currentTime - latency - extraDelay) ?? null;
  }

  private keyOf(sound: Sound): string {
    const recorded = this.kit === 'gravados' && recordingsOf(sound).length > 0;
    return `${recorded ? 'gravado' : 'sintese'}:${soundKey(sound)}`;
  }

  private async loadRecordings(sound: Sound): Promise<void> {
    const key = this.keyOf(sound);
    const recordings = recordingsOf(sound);
    if (recordings.length === 0 || this.voices.has(key)) return;
    const voices = await Promise.all(
      recordings.map(async ({ file, semitones }) => ({ buffer: await this.loadFile(file), semitones })),
    );
    this.voices.set(key, voices);
  }

  /** Várias notas usam o mesmo arquivo: cada um é baixado uma vez. Falha não fica guardada. */
  private loadFile(file: string): Promise<AudioBuffer> {
    let loading = this.files.get(file);
    if (!loading) {
      loading = (async () => {
        const response = await fetch(`${import.meta.env.BASE_URL}sons/${file}`, {
          signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        return this.context.decodeAudioData(await response.arrayBuffer());
      })();
      this.files.set(file, loading);
      loading.catch(() => this.files.delete(file));
    }
    return loading;
  }

  /** Sintetiza a próxima versão que falta; `false` quando o som está completo. */
  private renderNext(sound: Sound): boolean {
    const key = this.keyOf(sound);
    const ready = this.voices.get(key) ?? [];
    if (key.startsWith('gravado') || ready.length >= variantsOf(sound)) return false;
    const samples = renderSound(sound, this.context.sampleRate, ready.length);
    const buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
    buffer.getChannelData(0).set(samples);
    this.voices.set(key, [...ready, { buffer, semitones: 0 }]);
    return true;
  }

  private voiceOf(sound: Sound): Voice {
    const key = this.keyOf(sound);
    if (!this.voices.has(key)) this.renderNext(sound);
    const versions = this.voices.get(key)!;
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
    mixer.play(this.voiceOf(event.sound), event, start, secondsPerBeat);
  }
}
