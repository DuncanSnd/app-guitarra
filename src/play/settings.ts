/** O que as telas de metrônomo e backing track lembram entre uma visita e outra. */

import { HARMONY_TIMBRES } from '../audio/instruments';
import { KITS, type Kit } from '../audio/recordings';
import { TRACKS, type TimbreId, type Volumes } from '../music/events';
import { clampBpm, defaultAccents, SUBDIVISION_NAMES, type Accent, type Subdivision } from '../music/metronome';
import { findProgression, PROGRESSIONS } from '../music/progressions';
import { findStyle, type StyleId } from '../music/styles';

export interface MetronomeState {
  bpm: number;
  accents: Accent[];
  subdivision: Subdivision;
  volume: number;
}

export interface BackingState {
  progressionId: string;
  pitch: number;
  styleId: StyleId;
  bpm: number;
  /** 0 = sem fim. */
  minutes: number;
  scaleId: string;
  /** `null` = o timbre da levada. */
  timbre: TimbreId | null;
  kit: Kit;
  volumes: Volumes;
  position: number;
}

export const MINUTES = [1, 2, 3, 5, 10, 0];

const first = PROGRESSIONS[0]!;

export const initialMetronome: MetronomeState = {
  bpm: 80,
  accents: defaultAccents(4),
  subdivision: 'nenhuma',
  volume: 80,
};

export const initialBacking: BackingState = {
  progressionId: first.id,
  pitch: first.tonic,
  styleId: first.style,
  bpm: findStyle(first.style)!.bpm,
  minutes: 3,
  scaleId: first.scales[0]!,
  timbre: null,
  kit: 'gravados',
  volumes: { bateria: 80, baixo: 80, harmonia: 80, metronomo: 0 },
  position: 1,
};

export const oneOf = <T,>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const volume = (value: unknown, fallback: number): number =>
  typeof value === 'number' && value >= 0 && value <= 100 ? Math.round(value) : fallback;
const bpm = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? clampBpm(value) : fallback;

export function readObject(text: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function parseMetronome(text: string | null): MetronomeState {
  const raw = readObject(text);
  const { accents } = raw;
  const valid =
    Array.isArray(accents) &&
    accents.length >= 1 &&
    accents.length <= 7 &&
    accents.every((item) => ['forte', 'normal', 'mudo'].includes(item as string));
  return {
    bpm: bpm(raw.bpm, initialMetronome.bpm),
    accents: valid ? (accents as Accent[]) : initialMetronome.accents,
    subdivision: oneOf(
      raw.subdivision,
      Object.keys(SUBDIVISION_NAMES) as Subdivision[],
      initialMetronome.subdivision,
    ),
    volume: volume(raw.volume, initialMetronome.volume),
  };
}

export function parseBacking(text: string | null): BackingState {
  const raw = readObject(text);
  const progression = typeof raw.progressionId === 'string' ? findProgression(raw.progressionId) : undefined;
  if (!progression) return initialBacking;
  const style = (typeof raw.styleId === 'string' && findStyle(raw.styleId)) || findStyle(progression.style)!;
  const volumes = (raw.volumes ?? {}) as Partial<Volumes>;
  return {
    progressionId: progression.id,
    pitch: oneOf(raw.pitch, Array.from({ length: 12 }, (_, pitch) => pitch), progression.tonic),
    styleId: style.id,
    bpm: bpm(raw.bpm, style.bpm),
    minutes: oneOf(raw.minutes, MINUTES, initialBacking.minutes),
    scaleId: oneOf(raw.scaleId, progression.scales, progression.scales[0]!),
    timbre: oneOf<TimbreId | null>(raw.timbre, HARMONY_TIMBRES, null),
    kit: oneOf(raw.kit, KITS, initialBacking.kit),
    volumes: Object.fromEntries(
      TRACKS.map((track) => [track, volume(volumes[track], initialBacking.volumes[track])]),
    ) as Volumes,
    position: oneOf(raw.position, [1, 2, 3, 4, 5], initialBacking.position),
  };
}

export function load<T>(key: string, parse: (text: string | null) => T): T {
  try {
    return parse(localStorage.getItem(key));
  } catch {
    return parse(null);
  }
}

export function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sem armazenamento, a tela só não lembra a última escolha.
  }
}
