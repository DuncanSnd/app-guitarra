/** Transforma progressão, tom e levada em eventos, compasso a compasso. Módulo puro. */

import type { Tonality } from '../theory/catalog';
import { mod, pitchClass } from '../theory/notes';
import type { BandEvent, Hit, Sound, TimbreId } from './events';
import { progressionChords, type Progression } from './progressions';
import type { BarPlan, Place } from './scheduler';
import type { Style } from './styles';

export const BEATS = 4;

export interface Song {
  chords: readonly Tonality[];
  /** Notas da harmonia em cada compasso da volta. */
  voicings: readonly number[][];
  style: Style;
  timbre: TimbreId;
  /** Quantas voltas da progressão; `null` = sem fim. */
  cycles: number | null;
}

export interface SongRequest {
  progression: Progression;
  pitch: number;
  style: Style;
  timbre: TimbreId;
  cycles: number | null;
}

/** Faixa em que a harmonia não embola com o baixo nem cobre a guitarra. */
const LOW = 52;
const HIGH = 72;
const CENTER = 61;

/** Todas as inversões fechadas do acorde dentro da faixa. */
function inversions(chord: Tonality): number[][] {
  const pitches = [...new Set(chord.notes.map(pitchClass))];
  const result: number[][] = [];
  for (let lowest = LOW; lowest <= HIGH; lowest++) {
    if (!pitches.includes(lowest % 12)) continue;
    const notes = pitches.map((pitch) => lowest + mod(pitch - lowest, 12)).sort((a, b) => a - b);
    if (notes.at(-1)! <= HIGH) result.push(notes);
  }
  return result;
}

/** Distância de cada nota à mais próxima do acorde anterior. */
const movement = (from: readonly number[], to: readonly number[]): number =>
  to.reduce((sum, note) => sum + Math.min(...from.map((other) => Math.abs(other - note))), 0);

const average = (notes: readonly number[]): number => notes.reduce((sum, note) => sum + note, 0) / notes.length;

/** Encadeia os acordes com o menor movimento, sem fugir do centro da faixa. */
export function voiceLead(chords: readonly Tonality[]): number[][] {
  let previous: number[] | null = null;
  return chords.map((chord) => {
    const cost = (notes: number[]): number =>
      (previous ? movement(previous, notes) : 0) + Math.abs(average(notes) - CENTER) * 0.4;
    previous = inversions(chord).reduce((best, next) => (cost(next) < cost(best) ? next : best));
    return previous;
  });
}

export function createSong({ progression, pitch, style, timbre, cycles }: SongRequest): Song {
  const chords = progressionChords(progression, pitch);
  return { chords, voicings: voiceLead(chords), style, timbre, cycles };
}

export const secondsPerCycle = (progression: Progression, bpm: number): number =>
  (progression.bars.length * BEATS * 60) / bpm;

/** Número de voltas inteiras mais próximo da duração pedida: a música nunca para no meio. */
export const cyclesFor = (progression: Progression, bpm: number, minutes: number): number =>
  Math.max(1, Math.round((minutes * 60) / secondsPerCycle(progression, bpm)));

const BASS_LOW = 28; // E mais grave do baixo
const bassRoot = (chord: Tonality): number => BASS_LOW + mod(pitchClass(chord.root) - BASS_LOW, 12);

function bassNote(token: string, chord: Tonality, next: Tonality): number {
  const root = bassRoot(chord);
  const { formula } = chord.pattern;
  const degree = (wanted: number, fallback: number): number =>
    formula.find((interval) => interval.degree === wanted)?.semitones ?? fallback;
  const minor = degree(3, 4) === 3;
  switch (token) {
    case 'R':
      return root;
    case '3':
      return root + degree(3, 7);
    case '5':
      return root + degree(5, 7);
    case '6':
      return root + (minor ? 10 : 9);
    case '8':
      return root + 12;
    case 'N':
      return bassRoot(next);
    case 'A': {
      const target = bassRoot(next);
      return target > BASS_LOW ? target - 1 : target + 1;
    }
    default:
      throw new Error(`Símbolo de baixo desconhecido: ${token}`);
  }
}

const VELOCITY: Record<string, number> = { X: 1, x: 0.75, o: 0.4 };

interface Step {
  beat: number;
  token: string;
  /** Até o próximo ataque, ou até o fim do compasso. */
  length: number;
}

function readPattern(patterns: readonly string[], bar: number): Step[] {
  const pattern = patterns[bar % patterns.length]!;
  const stepBeats = BEATS / pattern.length;
  const filled = [...pattern].flatMap((token, index) => (token === '.' ? [] : [{ token, index }]));
  return filled.map(({ token, index }, order) => ({
    token,
    beat: index * stepBeats,
    length: ((filled[order + 1]?.index ?? pattern.length) - index) * stepBeats,
  }));
}

type Timed = { beat: number; event: BandEvent };

const hit = (beat: number, sound: Sound, velocity: number, track: BandEvent['track'] = 'bateria'): Timed => ({
  beat,
  event: { track, sound, velocity, beats: null },
});

const clicks = (): Timed[] =>
  Array.from({ length: BEATS }, (_, beat) => hit(beat, beat === 0 ? 'clique-forte' : 'clique', 1, 'metronomo'));

/**
 * Compasso 0: contagem. Depois, as voltas. No fim, um compasso no acorde da tônica.
 */
export function songBar(song: Song, bar: number): BarPlan<BandEvent> | null {
  if (bar === 0) {
    return {
      beats: BEATS,
      events: Array.from({ length: BEATS }, (_, beat) => hit(beat, 'baqueta', beat === 0 ? 1 : 0.75, 'contagem')),
    };
  }
  const { chords, voicings, style, timbre, cycles } = song;
  const index = bar - 1;
  const total = cycles === null ? Infinity : cycles * chords.length;
  if (index > total) return null;

  if (index === total) {
    return {
      beats: BEATS,
      events: [
        hit(0, 'bumbo', 1),
        hit(0, 'prato', 1),
        { beat: 0, event: { track: 'baixo', sound: { timbre: 'baixo', midi: bassRoot(chords[0]!) }, velocity: 1, beats: 3.5 } },
        ...voicings[0]!.map((midi): Timed => ({
          beat: 0,
          event: { track: 'harmonia', sound: { timbre, midi }, velocity: 1, beats: 3.5 },
        })),
      ],
    };
  }

  const inCycle = index % chords.length;
  const chord = chords[inCycle]!;
  const next = index + 1 === total ? chords[0]! : chords[(inCycle + 1) % chords.length]!;
  const events: Timed[] = clicks();
  const isFill = style.fill !== null && inCycle === chords.length - 1;

  for (const [sound, patterns] of Object.entries(style.drums) as [Hit, readonly string[]][]) {
    for (const { beat, token } of readPattern(patterns, index)) {
      if (isFill && sound === 'caixa' && beat >= BEATS - 1) continue;
      events.push(hit(beat, sound, VELOCITY[token]!));
    }
  }
  if (isFill) {
    [...style.fill!].forEach((token, step) => {
      if (token !== '.') events.push(hit(BEATS - 1 + step / style.fill!.length, 'caixa', VELOCITY[token]!));
    });
  }
  if (inCycle === 0) events.push(hit(0, 'prato', 0.7));

  for (const { beat, token, length } of readPattern(style.bass, index)) {
    events.push({
      beat,
      event: {
        track: 'baixo',
        sound: { timbre: 'baixo', midi: bassNote(token, chord, next) },
        velocity: beat === 0 ? 1 : 0.85,
        beats: length * 0.92,
      },
    });
  }
  for (const { beat, token, length } of readPattern(style.harmony, index)) {
    for (const midi of voicings[inCycle]!) {
      events.push({
        beat,
        event: {
          track: 'harmonia',
          sound: { timbre, midi },
          velocity: VELOCITY[token]!,
          beats: style.short ? Math.min(length, 0.35) : length * 0.97,
        },
      });
    }
  }
  return { beats: BEATS, events };
}

/** Todos os sons da música, para prepará-los antes de começar. */
export function songSounds(song: Song): Sound[] {
  const last = song.chords.length * 2 + 1; // duas voltas cobrem os padrões alternados
  const sample = { ...song, cycles: 2 };
  return Array.from({ length: last + 1 }, (_, bar) => songBar(sample, bar)?.events ?? []).flatMap((events) =>
    events.map(({ event }) => event.sound),
  );
}

export interface SongPlace {
  phase: 'contagem' | 'musica' | 'final';
  /** Índice do acorde atual na volta. */
  chord: number;
  /** Próximo acorde diferente e quantos tempos faltam; `null` se não muda mais. */
  next: { chord: number; beats: number } | null;
  /** 0 a 3. */
  beat: number;
  cycle: number;
}

export function songPlace(song: Song, { bar, beat }: Place): SongPlace {
  const { chords, cycles } = song;
  const whole = Math.floor(beat + 1e-6);
  if (bar === 0) return { phase: 'contagem', chord: 0, next: null, beat: whole, cycle: 0 };

  const index = bar - 1;
  const total = cycles === null ? Infinity : cycles * chords.length;
  if (index >= total) return { phase: 'final', chord: 0, next: null, beat: whole, cycle: cycles ?? 0 };

  const same = (a: number, b: number): boolean =>
    chords[a]!.pattern === chords[b]!.pattern && pitchClass(chords[a]!.root) === pitchClass(chords[b]!.root);
  const current = index % chords.length;
  let next: SongPlace['next'] = null;
  for (let step = 1; step <= chords.length; step++) {
    const candidate = index + step >= total ? 0 : (index + step) % chords.length;
    if (!same(candidate, current)) {
      next = { chord: candidate, beats: step * BEATS - whole };
      break;
    }
    if (index + step >= total) break;
  }
  return { phase: 'musica', chord: current, next, beat: whole, cycle: Math.floor(index / chords.length) };
}
