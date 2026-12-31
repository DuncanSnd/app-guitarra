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

const VELOCITY: Record<string, number> = { X: 1, x: 0.75, o: 0.4, m: 0.7 };

/** Lugar de cada peça, visto por quem assiste. */
const PAN: Partial<Record<Hit, number>> = { chimbal: 0.25, aberto: 0.25, prato: -0.3, tom: 0.2, surdo: -0.3, aro: -0.1 };

const DRIVEN_LOW = 40; // E mais grave da guitarra
const GUITARS: readonly TimbreId[] = ['distorcida', 'guitarra'];
const STRUMMED: readonly TimbreId[] = ['guitarra', 'violao'];
const STRUM_SECONDS = 0.013;

/** Número de 0 a 1 que parece sorteado, mas é sempre o mesmo para o mesmo lugar da música. */
function chance(bar: number, beat: number, voice: number): number {
  const value = Math.sin(bar * 12.9898 + beat * 78.233 + voice * 37.719) * 43_758.5453;
  return value - Math.floor(value);
}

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

/** Harmonia de um ataque: acorde nota por nota ou, com distorção, power chord em duas guitarras. */
function strike(song: Song, inCycle: number, bar: number, { beat, token }: Pick<Step, 'beat' | 'token'>, beats: number): Timed[] {
  const { timbre } = song;
  const voicing = song.voicings[inCycle]!;
  const velocity = VELOCITY[token]! * (0.94 + 0.06 * chance(bar, beat, 1));
  const event = (sound: Sound, rest: Partial<BandEvent>): Timed => ({
    beat,
    event: { track: 'harmonia', sound, velocity, beats, ...rest },
  });
  const muted = token === 'm';

  if (timbre === 'distorcida') {
    const root = pitchClass(song.chords[inCycle]!.root);
    const sound: Sound = { timbre, midi: DRIVEN_LOW + mod(root - DRIVEN_LOW, 12), ...(muted && { muted }) };
    const takes = [-0.75, 0.75].map((pan, take) => event(sound, { pan, delay: 0.009 * chance(bar, beat, 2 + take) }));
    // O power chord não tem terça: uma guitarra limpa, ao fundo, diz se o acorde é maior ou menor.
    const color = token === 'X' ? voicing.map((midi) => event({ timbre: 'guitarra', midi }, { velocity: 0.4 })) : [];
    return [...takes, ...color];
  }

  // Para baixo nos tempos, para cima entre eles.
  const order = beat % 1 === 0 ? voicing : [...voicing].reverse();
  const gap = STRUMMED.includes(timbre) ? STRUM_SECONDS : 0.002;
  return order.map((midi, string) =>
    event({ timbre, midi, ...(muted && { muted }) }, { delay: gap * string + 0.004 * chance(bar, beat, 2) }),
  );
}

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
  const { chords, style, timbre, cycles } = song;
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
        ...strike(song, 0, bar, { beat: 0, token: 'X' }, 3.5),
      ],
    };
  }

  const inCycle = index % chords.length;
  const chord = chords[inCycle]!;
  const next = index + 1 === total ? chords[0]! : chords[(inCycle + 1) % chords.length]!;
  const events: Timed[] = clicks();
  const isFill = style.fill !== null && inCycle === chords.length - 1;

  const drum = (beat: number, sound: Hit, velocity: number): void => {
    const timed = hit(beat, sound, velocity * (0.9 + 0.1 * chance(index, beat, sound.length)));
    timed.event.pan = PAN[sound] ?? 0;
    if (sound === 'chimbal') timed.event.delay = 0.004 * chance(index, beat, 9);
    if (sound === 'aberto') timed.event.beats = 0.5; // o pedal fecha
    events.push(timed);
  };
  for (const [sound, patterns] of Object.entries(style.drums) as [Hit, readonly string[]][]) {
    for (const { beat, token } of readPattern(patterns, index)) {
      if (isFill && sound !== 'bumbo' && beat >= BEATS - 1) continue;
      drum(beat, sound, VELOCITY[token]!);
    }
  }
  if (isFill) {
    for (const [sound, pattern] of Object.entries(style.fill!) as [Hit, string][]) {
      [...pattern].forEach((token, step) => {
        if (token !== '.') drum(BEATS - 1 + step / pattern.length, sound, VELOCITY[token]!);
      });
    }
  }
  if (inCycle === 0) drum(0, 'prato', 0.8);

  for (const { beat, token, length } of readPattern(style.bass, index)) {
    events.push({
      beat,
      event: {
        track: 'baixo',
        sound: { timbre: 'baixo', midi: bassNote(token, chord, next) },
        velocity: (beat % 1 === 0 ? 1 : 0.82) * (0.94 + 0.06 * chance(index, beat, 5)),
        beats: length * 0.92,
      },
    });
  }
  // Notas abafadas só existem na guitarra; nos outros timbres, o acorde anterior continua.
  const rhythm = GUITARS.includes(timbre) ? style.harmony : style.harmony.map((bars) => bars.replaceAll('m', '.'));
  for (const step of readPattern(rhythm, index)) {
    const beats = style.short ? Math.min(step.length, 0.35) : step.length * 0.97;
    events.push(...strike(song, inCycle, index, step, beats));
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
