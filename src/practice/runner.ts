/**
 * Conduz um bloco no relógio da banda: leitura, contagem, execuções e pausas. Módulo puro.
 * Como tudo são compassos, pausar o som também para a contagem do tempo.
 */

import { cyclesFor, songBar, songPlace, type Song, type SongPlace } from '../music/arrange';
import type { BandEvent, Sound } from '../music/events';
import { metronomeBar, type Accent, type Subdivision } from '../music/metronome';
import type { Progression } from '../music/progressions';
import type { BarPlan, BarSource, Place } from '../music/scheduler';
import { DIAGNOSIS, PAUSE_BARS, PREPARE_SECONDS } from './config';
import type { Exercise } from './exercises';
import { BEATS, type Step } from './score';

export type Phase = 'preparar' | 'contagem' | 'tocar' | 'pausa';

interface Bar {
  phase: Phase;
  /** A partir de 0. */
  run: number;
  /** Compasso dentro da fase. */
  index: number;
  beats: number;
  bpm: number;
  /** Segundos desde o começo do bloco. */
  start: number;
}

export interface Moment extends Bar {
  beat: number;
  elapsed: number;
}

export interface Block {
  source: BarSource<BandEvent>;
  bpm: number;
  sounds: readonly Sound[];
  /** Segundos já usados do bloco no lugar tocado. */
  elapsedAt: (place: Place) => number;
  /** Duração em segundos do que já foi planejado; ao fim, é a duração do bloco. */
  planned: () => number;
  /** Quanto falta ler antes de tocar; 0 depois disso. */
  prepareLeft: (place: Place) => number;
}

export function prepareSeconds(blockSeconds: number, firstTime: boolean): number {
  const wanted = firstTime ? PREPARE_SECONDS.first : PREPARE_SECONDS.known;
  return Math.min(wanted, blockSeconds * PREPARE_SECONDS.maxShare);
}

const bell = (beat: number, midi: number): { beat: number; event: BandEvent } => ({
  beat,
  event: { track: 'contagem', sound: { timbre: 'eletrico', midi }, velocity: 1, beats: null },
});
/** Aviso sonoro de bloco novo. */
const CHIME = [76, 81];

function prepareBar(seconds: number, bpm: number): BarPlan<BandEvent> {
  const beats = (seconds * bpm) / 60;
  return { beats, bpm, events: CHIME.map((midi, index) => bell((index * 0.18 * bpm) / 60, midi)) };
}

/** Dois toques graves: a sessão acabou. */
export const closingBar = (): BarPlan<BandEvent> => ({ beats: 3, events: [bell(0, 81), bell(0.4, 76), bell(0.8, 69)] });
/** O mesmo aviso, para um bloco que não é conduzido por compassos. */
export const openingBar = (): BarPlan<BandEvent> => ({ beats: 2, events: CHIME.map((midi, index) => bell(index * 0.4, midi)) });
export const SIGNAL_SOUNDS: readonly Sound[] = [
  ...[...CHIME, 69].map((midi): Sound => ({ timbre: 'eletrico', midi })),
  'clique-forte',
  'clique',
  'clique-fraco',
  'baqueta',
];

export interface ExerciseBlockOptions {
  exercise: Exercise;
  /** Segundos de leitura; 0 começa já na contagem. */
  prepare: number;
  /** BPM da primeira execução, lido só quando a contagem começa. */
  bpm: () => number;
  /** BPM da próxima execução, ou `null` para encerrar. Chamado no último compasso de pausa. */
  next: (elapsed: number, secondsPerRun: number, runs: number) => number | null;
}

const ACCENTS: Accent[] = ['forte', 'normal', 'normal', 'normal'];

export class ExerciseBlock implements Block {
  private readonly bars: Bar[] = [];
  private elapsed = 0;
  private upcoming: number | null = null;
  readonly sounds = SIGNAL_SOUNDS;
  readonly bpm: number;

  constructor(private readonly options: ExerciseBlockOptions) {
    this.bpm = options.bpm();
  }

  readonly source: BarSource<BandEvent> = () => {
    const bar = this.advance();
    if (!bar) return null;
    this.bars.push({ ...bar, start: this.elapsed });
    this.elapsed += (bar.beats * 60) / bar.bpm;
    if (bar.phase === 'preparar') return prepareBar(this.options.prepare, bar.bpm);
    if (bar.phase === 'pausa' && (bar.index < PAUSE_BARS - 1 || this.upcoming === null)) {
      return { beats: BEATS, bpm: bar.bpm, events: [] };
    }
    const counting = bar.phase !== 'tocar';
    // Na contagem, as subdivisões ajudam a sentir o ritmo antes de tocar.
    const subdivision: Subdivision = counting && this.options.exercise.perBeat === 3 ? 'tercinas' : 'nenhuma';
    const plan = metronomeBar({ accents: ACCENTS, subdivision });
    return {
      beats: BEATS,
      bpm: bar.bpm,
      events: plan.events.map(({ beat, event }) => ({
        beat,
        event: counting && beat % 1 === 0 ? { ...event, track: 'contagem', sound: 'baqueta' } : event,
      })),
    };
  };

  private advance(): Omit<Bar, 'start'> | null {
    const { exercise, prepare, next } = this.options;
    const last = this.bars.at(-1);
    if (!last && prepare > 0) {
      return { phase: 'preparar', run: 0, index: 0, beats: (prepare * this.bpm) / 60, bpm: this.bpm };
    }
    if (!last || last.phase === 'preparar') {
      return { phase: 'contagem', run: 0, index: 0, beats: BEATS, bpm: this.options.bpm() };
    }

    const { phase, run, index, bpm } = last;
    const bar = { run, index: index + 1, beats: BEATS, bpm };
    const playing = exercise.score.bars;
    if (phase === 'contagem') return { ...bar, phase: 'tocar', index: 0 };
    if (phase === 'tocar' && index + 1 < playing) return { ...bar, phase };

    const barSeconds = (BEATS * 60) / bpm;
    if (!exercise.rated) {
      const again = next(this.elapsed, playing * barSeconds, run + 1);
      return again === null ? null : { ...bar, phase: 'tocar', run: run + 1, index: 0, bpm: again };
    }
    if (phase === 'tocar') return { ...bar, phase: 'pausa', index: 0 };
    if (index + 1 < PAUSE_BARS - 1) return { ...bar, phase };
    if (index + 1 === PAUSE_BARS - 1) {
      // Este compasso já faz parte da pausa: entra na conta do tempo usado.
      this.upcoming = next(this.elapsed + barSeconds, (playing + PAUSE_BARS) * barSeconds, run + 1);
      return { ...bar, phase, bpm: this.upcoming ?? bpm };
    }
    return this.upcoming === null ? null : { ...bar, phase: 'tocar', run: run + 1, index: 0 };
  }

  moment({ bar, beat }: Place): Moment | null {
    const found = this.bars[bar];
    return found ? { ...found, beat, elapsed: found.start + (beat * 60) / found.bpm } : null;
  }

  elapsedAt = (place: Place): number => this.moment(place)?.elapsed ?? 0;
  planned = (): number => this.elapsed;
  prepareLeft = (place: Place): number => {
    const now = this.moment(place);
    return now?.phase === 'preparar' ? this.options.prepare - now.elapsed : 0;
  };
  /** Velocidade em que uma execução foi tocada. */
  runBpm(run: number): number {
    return this.bars.find((bar) => bar.phase === 'tocar' && bar.run === run)?.bpm ?? this.bpm;
  }

  /** Depois desta pausa vem outra execução? */
  get hasNext(): boolean {
    return this.upcoming !== null;
  }
}

/** Toca o exercício uma vez, com uma guitarra sintetizada, para mostrar como soa. */
export class DemoBlock implements Block {
  readonly sounds: readonly Sound[];

  constructor(
    private readonly exercise: Exercise,
    readonly bpm: number,
  ) {
    this.sounds = [...SIGNAL_SOUNDS, ...exercise.score.steps.flatMap((step) => step.notes.map(({ midi }) => this.soundOf(step, midi)))];
  }

  private soundOf(step: Step, midi: number): Sound {
    return { timbre: 'guitarra', midi, ...((step.palm || step.dead) && { muted: true }) };
  }

  readonly source: BarSource<BandEvent> = (bar) => {
    const click = metronomeBar({ accents: ACCENTS, subdivision: 'nenhuma' });
    if (bar === 0) {
      return {
        beats: BEATS,
        events: click.events.map(({ beat, event }) => ({ beat, event: { ...event, track: 'contagem', sound: 'baqueta' } })),
      };
    }
    const from = (bar - 1) * BEATS;
    const { steps, bars } = this.exercise.score;
    if (bar > bars) return null;
    const notes = steps
      .filter((step) => step.beat >= from && step.beat < from + BEATS)
      .flatMap((step) => {
        const order = step.stroke === 'cima' ? [...step.notes].reverse() : step.notes;
        return order.map(({ midi }, index) => ({
          beat: step.beat - from,
          event: {
            track: 'harmonia',
            sound: this.soundOf(step, midi),
            velocity: step.link ? 0.75 : 1,
            beats: step.beats * 0.95,
            delay: index * 0.012,
          } satisfies BandEvent,
        }));
      });
    return { beats: BEATS, events: [...click.events, ...notes] };
  };

  elapsedAt = ({ bar, beat }: Place): number => ((bar * BEATS + beat) * 60) / this.bpm;
  planned = (): number => ((this.exercise.score.bars + 1) * BEATS * 60) / this.bpm;
  prepareLeft = (): number => 0;
}

/** Tempo de um bloco, descontado o que os anteriores passaram do previsto. */
export const budgetFor = (seconds: number, drift: number): number => Math.max(seconds * 0.6, seconds - drift);

/** Outra execução cabe se ao menos metade dela ficar dentro do tempo do bloco. */
export const fits = (budget: number, elapsed: number, secondsPerRun: number): boolean =>
  budget - elapsed >= secondsPerRun / 2;

interface SongBlockOptions {
  song: Omit<Song, 'cycles'>;
  progression: Progression;
  bpm: number;
  prepare: number;
  budget: number;
  sounds: readonly Sound[];
}

/** Leitura seguida da música, com o número de voltas que cabe no tempo. */
export class SongBlock implements Block {
  readonly bpm: number;
  readonly sounds: readonly Sound[];
  readonly song: Song;
  private readonly prepare: number;
  private readonly barSeconds: number;

  constructor({ song, progression, bpm, prepare, budget, sounds }: SongBlockOptions) {
    this.bpm = bpm;
    this.sounds = [...SIGNAL_SOUNDS, ...sounds];
    this.prepare = prepare;
    this.barSeconds = (BEATS * 60) / bpm;
    const minutes = (budget - prepare - 2 * this.barSeconds) / 60; // contagem e compasso final
    this.song = { ...song, cycles: cyclesFor(progression, bpm, minutes) };
  }

  private get offset(): number {
    return this.prepare > 0 ? 1 : 0;
  }

  readonly source: BarSource<BandEvent> = (bar) =>
    bar < this.offset ? prepareBar(this.prepare, this.bpm) : songBar(this.song, bar - this.offset);

  place({ bar, beat }: Place): SongPlace | null {
    return bar < this.offset ? null : songPlace(this.song, { bar: bar - this.offset, beat });
  }

  elapsedAt = ({ bar, beat }: Place): number => {
    const seconds = (beat * 60) / this.bpm;
    return bar < this.offset ? seconds : this.prepare + (bar - this.offset) * this.barSeconds + seconds;
  };
  planned = (): number => this.prepare + (this.song.cycles! * this.song.chords.length + 2) * this.barSeconds;
  prepareLeft = (place: Place): number => (place.bar < this.offset ? this.prepare - this.elapsedAt(place) : 0);
}

/** Próximo degrau do diagnóstico, a partir do que já foi respondido; `null` encerra. */
export function nextDiagnosisTempo(
  current: number,
  ratings: readonly { bpm: number; clean: boolean }[],
  unansweredInARow: number,
): number | null {
  if (unansweredInARow >= DIAGNOSIS.unanswered) return null;
  const last = ratings.at(-1);
  if (!last || unansweredInARow > 0) return current;
  if (!last.clean) return null;
  return DIAGNOSIS.tempos.find((tempo) => tempo > last.bpm) ?? null;
}
