/** Currículo das fases 0 e 1: cada unidade é um foco de sessão. Módulo puro. */

export interface Jam {
  progressionId: string;
  /** Improvisar com a escala ou acompanhar com os acordes. */
  mode: 'improviso' | 'base';
  scaleId: string;
  position: number;
  /** Para acompanhar: acordes abertos ou power chords. */
  shapes?: 'abertos' | 'power';
  bpm?: number;
  tip: string;
}

export interface Unit {
  id: string;
  phase: 0 | 1;
  name: string;
  warmups: readonly string[];
  scales: readonly string[];
  techniques: readonly string[];
  jams: readonly Jam[];
}

export const PHASE_NAMES: Record<Unit['phase'], string> = { 0: 'Reativação', 1: 'Base' };

const improvise = (progressionId: string, scaleId: string, position: number, tip: string, bpm?: number): Jam => ({
  progressionId,
  mode: 'improviso',
  scaleId,
  position,
  tip,
  ...(bpm && { bpm }),
});

export const UNITS: readonly Unit[] = [
  {
    id: 'posicao-1',
    phase: 0,
    name: 'Posição 1 e palhetada alternada',
    warmups: ['aq-cromatico', 'aq-vai-e-volta'],
    scales: ['e-menor-1', 'e-menor-1-tonicas'],
    techniques: ['t-palhetada', 't-troca-corda'],
    jams: [
      improvise('am-g', 'pent-menor', 1, 'Use só três notas: A, C e D. Deixe silêncio entre as frases.', 92),
      improvise('am-g', 'pent-menor', 1, 'Comece cada frase em uma tônica diferente.', 92),
    ],
  },
  {
    id: 'power-chords',
    phase: 0,
    name: 'Power chords e abafamento',
    warmups: ['aq-abafado', 'aq-cromatico'],
    scales: ['e-menor-1-grupos4', 'e-menor-1-ritmo'],
    techniques: ['t-power', 't-palma'],
    jams: [
      {
        progressionId: 'am-f-g',
        mode: 'base',
        shapes: 'power',
        scaleId: 'pent-menor',
        position: 1,
        bpm: 96,
        tip: 'Toque junto com a banda: um power chord longo por compasso. Depois, ponha as abafadas.',
      },
      improvise('am-f-g', 'pent-menor', 1, 'Repita a mesma frase sobre os três acordes e ouça como ela muda.', 96),
    ],
  },
  {
    id: 'acordes-abertos',
    phase: 0,
    name: 'Acordes abertos',
    warmups: ['aq-vai-e-volta', 'aq-aranha'],
    scales: ['e-menor-1-saltos', 'e-menor-1-tonicas'],
    techniques: ['t-abertos-sol', 't-abertos-la'],
    jams: [
      {
        progressionId: 'g-d-em-c',
        mode: 'base',
        shapes: 'abertos',
        scaleId: 'pent-maior',
        position: 1,
        tip: 'Acompanhe a banda com uma batida por tempo. Antecipe a troca no quarto tempo.',
      },
      improvise('am-g', 'pent-menor', 1, 'Improvise dois compassos e descanse dois.', 92),
    ],
  },
  {
    id: 'posicao-2',
    phase: 1,
    name: 'Posição 2 e hammer-on',
    warmups: ['aq-aranha', 'aq-vai-e-volta'],
    scales: ['e-menor-2', 'e-menor-1-grupos3'],
    techniques: ['t-hammer', 't-frase-menor'],
    jams: [improvise('am-g', 'pent-menor', 2, 'Fique só na posição 2. Use hammer-on no começo das frases.')],
  },
  {
    id: 'posicao-3',
    phase: 1,
    name: 'Posição 3 e pull-off',
    warmups: ['aq-vai-e-volta', 'aq-aranha'],
    scales: ['e-menor-3', 'e-menor-2-grupos4'],
    techniques: ['t-pull', 't-frase-menor'],
    jams: [improvise('am-f-g', 'pent-menor', 3, 'Termine as frases descendo, com pull-off.')],
  },
  {
    id: 'pent-maior',
    phase: 1,
    name: 'Pentatônica maior',
    warmups: ['aq-aranha', 'aq-cromatico'],
    scales: ['e-maior5-1', 'e-maior5-2', 'e-maior5-corda'],
    techniques: ['t-frase-maior', 't-troca-corda'],
    jams: [improvise('g-d-em-c', 'pent-maior', 1, 'Busque a terça maior (B) quando o acorde for G.')],
  },
  {
    id: 'posicao-4',
    phase: 1,
    name: 'Posição 4 e ligados',
    warmups: ['aq-aranha', 'aq-vai-e-volta'],
    scales: ['e-menor-4', 'e-menor-3-saltos'],
    techniques: ['t-ligado', 't-hammer'],
    jams: [improvise('am-g', 'pent-menor', 4, 'Use a tônica na 5ª corda como ponto de partida.')],
  },
  {
    id: 'blues',
    phase: 1,
    name: 'Escala blues e shuffle',
    warmups: ['aq-vai-e-volta', 'aq-abafado'],
    scales: ['e-blues-1', 'e-blues-shuffle'],
    techniques: ['t-frase-blues', 't-pull'],
    jams: [improvise('blues', 'blues', 1, 'Pergunte em dois compassos e responda nos dois seguintes.')],
  },
  {
    id: 'posicao-5',
    phase: 1,
    name: 'Posição 5 e slides',
    warmups: ['aq-aranha', 'aq-cromatico'],
    scales: ['e-menor-5', 'e-menor-4-grupos3'],
    techniques: ['t-slide', 't-ligado'],
    jams: [improvise('am-f-g', 'pent-menor', 5, 'Chegue às notas longas com slide.')],
  },
  {
    id: 'escala-maior',
    phase: 1,
    name: 'Escala maior',
    warmups: ['aq-aranha', 'aq-vai-e-volta'],
    scales: ['e-maior-1', 'e-maior-1-tercas'],
    techniques: ['t-tercinas', 't-frase-maior'],
    jams: [improvise('g-d-em-c', 'maior', 1, 'Mire uma nota do acorde no primeiro tempo de cada compasso.')],
  },
  {
    id: 'maior-completa',
    phase: 1,
    name: 'Maiores no braço todo',
    warmups: ['aq-vai-e-volta', 'aq-aranha'],
    scales: ['e-maior5-3', 'e-maior5-4', 'e-maior5-5', 'e-maior-4', 'e-maior-1-grupos3'],
    techniques: ['t-tercinas', 't-slide'],
    jams: [
      improvise('g-d-em-c', 'pent-maior', 3, 'Improvise na posição 3, com poucas notas.'),
      improvise('g-d-em-c', 'maior', 4, 'Use a quarta e a sétima só de passagem.'),
    ],
  },
];

export const findUnit = (id: string): Unit | undefined => UNITS.find((unit) => unit.id === id);
