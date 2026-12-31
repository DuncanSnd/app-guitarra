/** O que a banda pode tocar. Módulo puro, comum ao arranjo e ao áudio. */

export const TRACKS = ['bateria', 'baixo', 'harmonia', 'metronomo'] as const;
export type Track = (typeof TRACKS)[number];

/** `contagem` tem volume próprio: precisa soar mesmo com o metrônomo em zero. */
export type Channel = Track | 'contagem';

export const TRACK_NAMES: Record<Track, string> = {
  bateria: 'Bateria',
  baixo: 'Baixo',
  harmonia: 'Harmonia',
  metronomo: 'Metrônomo',
};

export type Hit =
  | 'bumbo'
  | 'caixa'
  | 'tom'
  | 'surdo'
  | 'chimbal'
  | 'aberto'
  | 'prato'
  | 'aro'
  | 'baqueta'
  | 'clique-forte'
  | 'clique'
  | 'clique-fraco';

export type TimbreId = 'baixo' | 'distorcida' | 'guitarra' | 'violao' | 'piano' | 'eletrico' | 'orgao';

/**
 * Um som percussivo, ou uma nota de um timbre. `muted`: cordas abafadas com a palma da mão.
 * Na guitarra com distorção, a nota é a fundamental de um power chord.
 */
export type Sound = Hit | { timbre: TimbreId; midi: number; muted?: boolean };

export interface BandEvent {
  track: Channel;
  sound: Sound;
  /** 0 a 1. */
  velocity: number;
  /** Duração em tempos; `null` deixa soar até o fim. */
  beats: number | null;
  /** Segundos depois do lugar exato: rasgueado e pequenas folgas de quem toca. */
  delay?: number;
  /** -1 (esquerda) a 1 (direita). */
  pan?: number;
}

export type Volumes = Record<Track, number>;
