/** Textos comuns às telas de prática. */

import type { Rating } from '../data/records';
import type { PlanItem } from './plan';
import type { Skill } from './exercises';
import type { Jam } from './units';

export const BLOCK_NAMES: Record<PlanItem['block'], string> = {
  aquecimento: 'Aquecimento',
  escala: 'Escala',
  tecnica: 'Técnica',
  backing: 'Backing track',
  ouvido: 'Ouvido',
  revisao: 'Revisão',
  diagnostico: 'Diagnóstico',
};

export const RATING_NAMES: Record<Rating, string> = { limpa: 'Limpa', quase: 'Quase', 'nao-saiu': 'Não saiu' };

export const SKILL_NAMES: Record<Skill, string> = {
  palhetada: 'Palhetada alternada',
  pentatonica: 'Pentatônica menor',
  maior: 'Escala maior',
  acordes: 'Troca de acordes',
};

/** Critério de cada nota, de 1 a 5. */
export const JAM_CRITERIA: Record<Jam['mode'], readonly string[]> = {
  improviso: [
    'Perdi o tempo ou a escala na maior parte.',
    'Fiquei na escala, mas sem acompanhar os acordes.',
    'Mantive o tempo, com frases soltas.',
    'Fiz frases com começo e fim, e silêncio entre elas.',
    'As frases responderam aos acordes, no tempo e com som limpo.',
  ],
  base: [
    'Parei várias vezes.',
    'Atrasei a maioria das trocas.',
    'Troquei no tempo, com cordas mudas.',
    'Troquei no tempo, com som limpo quase sempre.',
    'Mantive tempo firme, som limpo e dinâmica com a banda.',
  ],
};

export const clock = (seconds: number): string => {
  const whole = Math.ceil(seconds - 1e-6);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export const CARE_TEXT =
  'Ardência leve na ponta dos dedos é esperada. Dor na mão, no punho ou no antebraço é motivo para parar.';
