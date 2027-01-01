/**
 * Relógio musical. Módulo puro: recebe o instante do AudioContext e devolve o que agendar.
 *
 * Cada instante é calculado a partir da âncora (`início + tempos × duração`), nunca somando
 * intervalos. Por isso, o erro não se acumula, por mais irregular que seja quem o chama.
 */

export interface BarPlan<E> {
  /** Duração do compasso, em tempos. */
  beats: number;
  /** `beat` conta a partir do início do compasso. */
  events: readonly { beat: number; event: E }[];
  /** Velocidade a partir deste compasso. */
  bpm?: number;
}

/** Devolve `null` quando a música acaba. */
export type BarSource<E> = (bar: number) => BarPlan<E> | null;

export interface Scheduled<E> {
  time: number;
  event: E;
  secondsPerBeat: number;
}

export interface Place {
  bar: number;
  /** Tempo dentro do compasso, a partir de 0, com fração. */
  beat: number;
}

interface Segment {
  beat: number;
  time: number;
  secondsPerBeat: number;
}

/** Atraso a partir do qual é melhor pular a nota do que tocá-la fora do lugar. */
const LATE_SECONDS = 0.02;

export class Scheduler<E> {
  private segments: Segment[];
  private bars: { bar: number; start: number; beats: number }[] = [];
  private pending: { beat: number; event: E }[] = [];
  private nextBar = 0;
  private nextStart = 0;
  private finished = false;
  private horizon: number;

  constructor(
    private readonly source: BarSource<E>,
    bpm: number,
    startTime: number,
  ) {
    this.segments = [{ beat: 0, time: startTime, secondsPerBeat: 60 / bpm }];
    this.horizon = startTime;
  }

  /** Eventos que começam antes de `until` e ainda não foram entregues. */
  collect(now: number, until: number): Scheduled<E>[] {
    while (!this.finished && this.timeOf(this.nextStart) < until) {
      const plan = this.source(this.nextBar);
      if (!plan) {
        this.finished = true;
        break;
      }
      const start = this.nextStart;
      if (plan.bpm) this.segments.push({ beat: start, time: this.timeOf(start), secondsPerBeat: 60 / plan.bpm });
      this.bars.push({ bar: this.nextBar, start, beats: plan.beats });
      for (const { beat, event } of plan.events) this.pending.push({ beat: start + beat, event });
      this.nextBar++;
      this.nextStart += plan.beats;
    }
    this.pending.sort((a, b) => a.beat - b.beat);

    const due: Scheduled<E>[] = [];
    while (this.pending.length > 0 && this.timeOf(this.pending[0]!.beat) < until) {
      const { beat, event } = this.pending.shift()!;
      const time = this.timeOf(beat);
      if (time >= now - LATE_SECONDS) {
        due.push({ time, event, secondsPerBeat: this.segmentAtBeat(beat).secondsPerBeat });
      }
    }
    this.horizon = Math.max(this.horizon, until);
    this.forget(now);
    return due;
  }

  /** Vale a partir do que ainda não foi agendado. */
  setBpm(bpm: number): void {
    const beat = this.beatAt(this.horizon);
    this.segments.push({ beat, time: this.horizon, secondsPerBeat: 60 / bpm });
  }

  /** Instante em que o último compasso termina; `null` enquanto houver música. */
  get endTime(): number | null {
    return this.finished ? this.timeOf(this.nextStart) : null;
  }

  place(time: number): Place | null {
    const beat = this.beatAt(time);
    const found = this.bars.findLast((item) => item.start <= beat + 1e-9);
    if (!found || beat >= found.start + found.beats) return null; // antes do começo ou depois do fim
    return { bar: found.bar, beat: Math.max(0, beat - found.start) };
  }

  private timeOf(beat: number): number {
    const segment = this.segmentAtBeat(beat);
    return segment.time + (beat - segment.beat) * segment.secondsPerBeat;
  }

  private beatAt(time: number): number {
    const segment = this.segments.findLast((item) => item.time <= time) ?? this.segments[0]!;
    return segment.beat + (time - segment.time) / segment.secondsPerBeat;
  }

  private segmentAtBeat(beat: number): Segment {
    return this.segments.findLast((item) => item.beat <= beat) ?? this.segments[0]!;
  }

  /** Guarda só o passado recente, que a tela ainda pode pedir. */
  private forget(now: number): void {
    const old = this.beatAt(now - 5);
    while (this.bars.length > 1 && this.bars[0]!.start + this.bars[0]!.beats < old) this.bars.shift();
    while (this.segments.length > 1 && this.segments[1]!.time < now - 5) this.segments.shift();
  }
}
