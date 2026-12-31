/**
 * Catálogo dos timbres. Tudo é sintetizado em `synth/`, sem samples. Módulo puro: devolve
 * amostras prontas para tocar.
 */

import type { Channel, Hit, Sound, TimbreId } from '../music/events';
import { midiToFrequency } from './note';
import { renderHit } from './synth/drums';
import { electricPiano, organ, piano } from './synth/keys';
import { bassGuitar, cleanGuitar, drivenGuitar, nylonGuitar } from './synth/strings';

interface Timbre {
  name: string;
  /** Versões da mesma nota. Alternar evita o som de máquina quando ela se repete. */
  variants: number;
  /** Compensa a sonoridade: o violão, por exemplo, some mais depressa que o órgão. */
  level: number;
  render: (frequency: number, sampleRate: number, variant: number, muted: boolean) => Float32Array;
}

export const TIMBRES: Record<TimbreId, Timbre> = {
  baixo: { name: 'Baixo', variants: 2, level: 1, render: bassGuitar },
  distorcida: { name: 'Guitarra com distorção', variants: 2, level: 1.15, render: drivenGuitar },
  guitarra: { name: 'Guitarra limpa', variants: 2, level: 1.3, render: cleanGuitar },
  violao: { name: 'Violão de náilon', variants: 2, level: 2, render: nylonGuitar },
  piano: { name: 'Piano', variants: 1, level: 1.1, render: piano },
  eletrico: { name: 'Piano elétrico', variants: 1, level: 0.9, render: electricPiano },
  orgao: { name: 'Órgão', variants: 1, level: 1, render: organ },
};

export const HARMONY_TIMBRES: readonly TimbreId[] = ['distorcida', 'guitarra', 'violao', 'piano', 'eletrico', 'orgao'];

const HIT_VARIANTS: Partial<Record<Hit, number>> = { bumbo: 2, caixa: 3, chimbal: 4, aro: 2 };

export const variantsOf = (sound: Sound): number =>
  typeof sound === 'string'
    ? (HIT_VARIANTS[sound] ?? 1)
    : TIMBRES[sound.timbre].variants * (sound.muted ? 2 : 1); // a nota abafada se repete muito

export const renderNote = (
  id: TimbreId,
  midi: number,
  sampleRate: number,
  variant = 0,
  muted = false,
): Float32Array => TIMBRES[id].render(midiToFrequency(midi), sampleRate, variant, muted);

export const soundKey = (sound: Sound): string =>
  typeof sound === 'string' ? sound : `${sound.timbre}-${sound.midi}${sound.muted ? '-abafada' : ''}`;

export const renderSound = (sound: Sound, sampleRate: number, variant = 0): Float32Array =>
  typeof sound === 'string'
    ? renderHit(sound, sampleRate, variant)
    : renderNote(sound.timbre, sound.midi, sampleRate, variant, sound.muted);

/** Equilíbrio entre os canais com todos os volumes iguais. */
export const CHANNEL_GAINS: Record<Channel, number> = {
  bateria: 0.64,
  baixo: 0.5,
  harmonia: 0.32,
  metronomo: 0.7,
  contagem: 0.5,
};

/** Quanto de cada canal vai para a sala. O baixo, a contagem e o metrônomo ficam secos. */
export const ROOM_SENDS: Partial<Record<Channel, number>> = { bateria: 0.22, harmonia: 0.28 };

export const levelOf = (sound: Sound): number => (typeof sound === 'string' ? 1 : TIMBRES[sound.timbre].level);

/** Volume da tela (0 a 100) em ganho. A curva quadrada acompanha melhor o ouvido. */
export const volumeToGain = (volume: number): number => (volume / 100) ** 2;

/** Tocar mais fraco também escurece o som: atenuação dos agudos, em dB. */
export const softness = (velocity: number): number => -14 * (1 - Math.min(1, velocity));
