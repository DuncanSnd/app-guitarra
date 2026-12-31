/**
 * Levadas, escritas em grade. Módulo puro.
 *
 * Cada texto é um compasso de 4 tempos: 16 casas em semicolcheias ou 12 em tercinas.
 * Uma lista com dois textos alterna os compassos.
 * Bateria e harmonia: X forte, x normal, o fraco. Na harmonia, m é corda abafada (só guitarra).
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
  /** Virada: o último tempo da volta. Nele, só o bumbo da levada continua. */
  fill: Partial<Record<Hit, string>> | null;
  bass: readonly string[];
  harmony: readonly string[];
  /** Acordes curtos ou sustentados até o próximo ataque. */
  short: boolean;
}

export const STYLES: readonly Style[] = [
  {
    id: 'rock',
    name: 'Rock',
    bpm: 116,
    timbre: 'distorcida',
    drums: {
      bumbo: ['X.....X...x.....', 'X.....X...x...x.'],
      caixa: ['....X.......X...'],
      chimbal: ['X.x.X.x.X.x.X.x.', 'X.x.X.x.X.x.X...'],
      aberto: ['................', '..............x.'],
    },
    fill: { caixa: 'Xx..', tom: '..X.', surdo: '...X' },
    bass: ['R.R.R.R.R.R.R.R.', 'R.R.R.R.R.R.5.A.'],
    harmony: ['X.....X.m.m.X.m.', 'X.....X.m.m.X.X.'],
    short: false,
  },
  {
    id: 'shuffle',
    name: 'Blues em shuffle',
    bpm: 92,
    timbre: 'orgao',
    drums: {
      bumbo: ['X.....x....o'],
      caixa: ['...X.o...X..', '...X.....X.o'],
      chimbal: ['X.oX.oX.oX.o'],
    },
    fill: { caixa: 'xX.', surdo: '..X' },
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
    fill: { caixa: 'x...', tom: '..x.', surdo: '...x' },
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
      chimbal: ['X.xoX.xoX.xoX.xo'],
    },
    fill: { caixa: 'ooxX' },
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
