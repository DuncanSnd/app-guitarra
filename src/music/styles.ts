/**
 * Levadas, escritas em grade. Módulo puro.
 *
 * Cada texto é um compasso de 4 tempos: 16 casas em semicolcheias ou 12 em tercinas.
 * Uma lista com dois textos alterna os compassos.
 * Bateria e harmonia: X forte, x normal, o fraco.
 * Baixo: R fundamental, 3 terça, 5 quinta, 6 sexta (7ª menor em acorde menor), 8 oitava,
 *        N fundamental do próximo acorde, A aproximação por semitom.
 */

import type { Hit, TimbreId } from './events';

export type StyleId = 'rock' | 'shuffle' | 'balada' | 'funk' | 'bossa';

export interface Style {
  id: StyleId;
  name: string;
  bpm: number;
  timbre: TimbreId;
  drums: Partial<Record<Hit, readonly string[]>>;
  /** Último tempo da caixa no fim da volta. */
  fill: string | null;
  bass: readonly string[];
  harmony: readonly string[];
  /** Acordes curtos ou sustentados até o próximo ataque. */
  short: boolean;
}

export const STYLES: readonly Style[] = [
  {
    id: 'rock',
    name: 'Rock',
    bpm: 96,
    timbre: 'guitarra',
    drums: {
      bumbo: ['X.......x.x.....'],
      caixa: ['....X.......X...'],
      chimbal: ['x.o.x.o.x.o.x.o.'],
    },
    fill: 'x.xX',
    bass: ['R.R.R.R.R.R.R.R.', 'R.R.R.R.R.R.5.A.'],
    harmony: ['X.......x.x.....'],
    short: false,
  },
  {
    id: 'shuffle',
    name: 'Blues em shuffle',
    bpm: 92,
    timbre: 'orgao',
    drums: {
      bumbo: ['X.....x.....'],
      caixa: ['...X.....X..'],
      chimbal: ['x.ox.ox.ox.o'],
    },
    fill: 'xxX',
    bass: ['R..3..5..6..', 'R..3..5..A..'],
    harmony: ['x....x......', '..x..x......'],
    short: true,
  },
  {
    id: 'balada',
    name: 'Balada pop',
    bpm: 72,
    timbre: 'piano',
    drums: {
      bumbo: ['X.....x.x.......'],
      caixa: ['....x.......x...'],
      chimbal: ['x.o.x.o.x.o.x.o.'],
    },
    fill: '..xx',
    bass: ['R.....R.5.......', 'R.....R.5.....A.'],
    harmony: ['X...o...x...o...'],
    short: false,
  },
  {
    id: 'funk',
    name: 'Funk leve',
    bpm: 92,
    timbre: 'eletrico',
    drums: {
      bumbo: ['X..x......x.....'],
      caixa: ['....X..o.o..X..o'],
      chimbal: ['x.xox.xox.xox.xo'],
    },
    fill: 'ooxX',
    bass: ['R..R..8...R.5.A.'],
    harmony: ['..x..x....x..x..'],
    short: true,
  },
  {
    id: 'bossa',
    name: 'Bossa',
    bpm: 120,
    timbre: 'violao',
    drums: {
      bumbo: ['x.....o.x.....o.'],
      aro: ['x.....x.....x...', '....x.....x.....'],
      chimbal: ['o.o.o.o.o.o.o.o.'],
    },
    fill: null,
    bass: ['R.....5.5.....N.'],
    harmony: ['x.....x.....x...', '....x.....x.....'],
    short: false,
  },
];

export const findStyle = (id: string): Style | undefined => STYLES.find((item) => item.id === id);
