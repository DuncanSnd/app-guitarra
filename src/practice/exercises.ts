/** Exercícios das fases 0 e 1. Módulo puro: escala, caminho e ritmo viram partitura por cálculo. */

import { STANDARD_TUNING } from '../audio/note';
import { findPattern, tonality, tonalityName, type Tonality } from '../theory/catalog';
import { degreeName, pitchClass, type NoteNaming } from '../theory/notes';
import { allNotes, positions, type FretNote } from '../theory/positions';
import { openVoicing, powerVoicing, type Voicing } from './chords';
import {
  betweenTonics,
  fromTonic,
  groups,
  linkedPairs,
  linkedTriplets,
  pairsByString,
  positionFingers,
  repeated,
  singleStringFingers,
  skips,
  slides,
  strum,
  upDown,
  write,
  type Link,
  type Move,
  type Score,
  type StepNote,
} from './score';

/** O que o diagnóstico mede. */
export const SKILLS = ['palhetada', 'pentatonica', 'maior', 'acordes'] as const;
export type Skill = (typeof SKILLS)[number];

export type ExerciseBlock = 'aquecimento' | 'escala' | 'tecnica' | 'diagnostico';

export interface Exercise {
  id: string;
  block: ExerciseBlock;
  name: string;
  goal: string;
  mistake: string;
  skill: Skill | null;
  /** Aquecimento não se avalia nem muda de velocidade. */
  rated: boolean;
  bpm: { start: number; target: number };
  /** Notas por tempo, para comparar velocidades entre exercícios. */
  perBeat: number;
  score: Score;
  /** Escala e posição usadas, quando há uma. */
  scale: { tonality: Tonality; position: number | null } | null;
  /** Exercício de acordes: um por compasso. */
  voicings: readonly Voicing[] | null;
}

const NECK = { tuning: STANDARD_TUNING, frets: 22 };
const EIGHTHS = [1 / 2];
const TRIPLETS = [1 / 3];
const SHUFFLE = [2 / 3, 1 / 3];

interface Region {
  tonality: Tonality;
  position: number | null;
  list: FretNote[];
  notes: StepNote[];
}

function region(scaleId: string, pitch: number, position: number): Region {
  const pattern = findPattern(scaleId)!;
  const tone = tonality(pattern, pitch);
  const found = positions({ root: tone.root, formula: pattern.formula, host: pattern.host, system: 'caged', neck: NECK });
  const list = found[position - 1]!.notes;
  return { tonality: tone, position, list, notes: positionFingers(list) };
}

/** As notas da escala em uma corda só, a partir de uma casa. */
function oneString(scaleId: string, pitch: number, string: number, from: number, count: number): Region {
  const pattern = findPattern(scaleId)!;
  const tone = tonality(pattern, pitch);
  const list = allNotes(tone.root, pattern.formula, NECK)
    .filter((note) => note.string === string && note.fret >= from)
    .slice(0, count);
  return { tonality: tone, position: null, list, notes: singleStringFingers(list) };
}

const tonicsOf = ({ list, tonality: { root } }: Region): number[] =>
  list.flatMap((note, index) => (note.midi % 12 === pitchClass(root) ? [index] : []));

/**
 * Frase escrita em `corda:grau`, com duração opcional em tempos (`*2`) e `~` para nota ligada.
 * A corda vai de 1 (aguda) a 6 (grave).
 */
function phrase({ list }: Region, text: string): Move[] {
  let previous: FretNote | null = null;
  return text.split(' ').map((token) => {
    const match = /^(~?)([1-6]):([b#]?\d)(?:\*([\d.]+))?$/.exec(token);
    if (!match) throw new Error(`Frase inválida: ${token}`);
    const string = 6 - Number(match[2]);
    const index = list.findIndex((note) => note.string === string && degreeName(note.interval) === match[3]);
    if (index < 0) throw new Error(`Fora da posição: ${token}`);
    const note = list[index]!;
    const link: Link = match[1] ? (note.midi > previous!.midi ? 'h' : 'p') : null;
    previous = note;
    return { index, link, ...(match[4] && { beats: Number(match[4]) }) };
  });
}

type Base = Pick<Exercise, 'id' | 'name' | 'goal' | 'mistake'> & { bpm: [start: number, target: number] };

interface Line extends Base {
  block: ExerciseBlock;
  skill: Skill | null;
  on: Region;
  moves: readonly Move[];
  rhythm?: readonly number[];
}

function line({ bpm: [start, target], on, moves, rhythm = EIGHTHS, ...rest }: Line): Exercise {
  return {
    ...rest,
    rated: rest.block !== 'aquecimento',
    bpm: { start, target },
    perBeat: Math.round(rhythm.length / rhythm.reduce((sum, beats) => sum + beats, 0)),
    score: write({ notes: on.notes, moves, rhythm }),
    scale: { tonality: on.tonality, position: on.position },
    voicings: null,
  };
}

const chord = (type: string, pitch: number): Tonality => tonality(findPattern(type)!, pitch);

interface Chords extends Base {
  block?: ExerciseBlock;
  voicings: readonly Voicing[];
  patterns: readonly string[];
}

function chords({ bpm: [start, target], patterns, voicings, block = 'tecnica', ...rest }: Chords): Exercise {
  return {
    ...rest,
    block,
    skill: 'acordes',
    rated: true,
    bpm: { start, target },
    perBeat: 1,
    score: strum(voicings.map((voicing) => voicing.notes), patterns),
    scale: null,
    voicings,
  };
}

const open = (type: string, pitch: number): Voicing => openVoicing(chord(type, pitch))!;
const power = (pitch: number): Voicing => powerVoicing(chord('5', pitch));

/** Cromático: dedos em ordem, uma casa por dedo, a partir da casa 5. */
function fingers(order: readonly number[], back: readonly number[] | null, dead = false): Score {
  const at = (string: number, finger: number): StepNote => {
    const fret = 4 + finger;
    return { string, fret, midi: STANDARD_TUNING[string]! + fret, finger };
  };
  const strings = [0, 1, 2, 3, 4, 5];
  const notes = [
    ...strings.flatMap((string) => order.map((finger) => at(string, finger))),
    ...(back ? [...strings].reverse().flatMap((string) => back.map((finger) => at(string, finger))) : []),
  ];
  return write({ notes, moves: notes.map((_, index) => ({ index })), rhythm: EIGHTHS, dead });
}

const warmup = (rest: Omit<Base, 'bpm'> & { bpm: number; score: Score }): Exercise => ({
  ...rest,
  block: 'aquecimento',
  skill: null,
  rated: false,
  bpm: { start: rest.bpm, target: rest.bpm },
  perBeat: 2,
  scale: null,
  voicings: null,
});

const A = 9;
const C = 0;
const D = 2;
const E = 4;
const F = 5;
const G = 7;

const minor = [1, 2, 3, 4, 5].map((position) => region('pent-menor', A, position));
const major = [1, 2, 3, 4, 5].map((position) => region('pent-maior', A, position));
const blues = region('blues', A, 1);
const ionian = [1, 2, 3, 4, 5].map((position) => region('maior', G, position));
const [minor1, minor2, minor3, minor4, minor5] = minor as [Region, Region, Region, Region, Region];

const MISTAKES = {
  pinky: 'Trocar o dedo 4 pelo 3 na casa mais aguda. Mantenha um dedo por casa.',
  pressure: 'Apertar mais que o necessário. Use só a força que faz a nota soar limpa.',
  ringing: 'Deixar a corda anterior soando. Encoste nela a ponta do dedo que acabou de tocar.',
  stroke: 'Repetir a palhetada para baixo ao trocar de corda. Siga o sentido marcado na tablatura.',
  rush: 'Acelerar na descida. As duas metades têm a mesma duração.',
};

/** Escala de 7 notas: parte da tônica e termina nela. */
const fromRoot = (on: Region): Move[] => fromTonic(on.list.length, tonicsOf(on)[0]!);
/** Só as notas a partir da tônica mais grave. */
function aboveRoot(on: Region): Region {
  const first = tonicsOf(on)[0]!;
  return { ...on, list: on.list.slice(first), notes: on.notes.slice(first) };
}

const climb = (id: string, name: string, on: Region, goal: string, mistake: string, bpm: [number, number], skill: Skill = 'pentatonica'): Exercise =>
  line({ id, block: 'escala', skill, name, goal, mistake, bpm, on, moves: skill === 'maior' ? fromRoot(on) : upDown(on.list.length) });

export const EXERCISES: readonly Exercise[] = [
  // Aquecimento
  warmup({
    id: 'aq-cromatico',
    name: 'Cromático 1-2-3-4',
    goal: 'Acordar os quatro dedos, um por casa, com som igual em todas as notas.',
    mistake: 'Levantar demais os dedos que já tocaram. Deixe-os perto das cordas.',
    bpm: 60,
    score: fingers([1, 2, 3, 4], null),
  }),
  warmup({
    id: 'aq-vai-e-volta',
    name: 'Cromático com volta',
    goal: 'Subir com 1-2-3-4 e voltar com 4-3-2-1, sem mudar o volume.',
    mistake: MISTAKES.pressure,
    bpm: 66,
    score: fingers([1, 2, 3, 4], [4, 3, 2, 1]),
  }),
  warmup({
    id: 'aq-aranha',
    name: 'Aranha 1-3-2-4',
    goal: 'Dar independência aos dedos 3 e 4, sem pressa.',
    mistake: 'Mover a mão inteira para alcançar a nota. Só os dedos se mexem.',
    bpm: 56,
    score: fingers([1, 3, 2, 4], [4, 2, 3, 1]),
  }),
  warmup({
    id: 'aq-abafado',
    name: 'Palhetada com cordas abafadas',
    goal: 'Encostar a mão esquerda nas cordas, sem apertar, e ouvir só a palhetada regular.',
    mistake: 'Apertar as cordas: se sair nota, alivie a mão esquerda.',
    bpm: 70,
    score: fingers([1, 1, 1, 1], [1, 1, 1, 1], true),
  }),

  // Fase 0: pentatônica menor, posição 1
  climb('e-menor-1', 'Posição 1, subindo e descendo', minor1, 'Tocar a posição inteira sem olhar para o braço.', MISTAKES.pinky, [60, 84]),
  line({
    id: 'e-menor-1-tonicas',
    block: 'escala',
    skill: 'pentatonica',
    name: 'De tônica a tônica',
    goal: 'Achar as três notas A da posição e usar cada uma como partida e chegada.',
    mistake: 'Passar direto pela tônica. A nota longa precisa cair no tempo.',
    bpm: [60, 84],
    on: minor1,
    moves: betweenTonics(tonicsOf(minor1)),
  }),
  line({
    id: 'e-menor-1-grupos4',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Grupos de 4, subindo',
    goal: 'Sair do sobe e desce: cada grupo começa na nota seguinte da escala.',
    mistake: 'Perder o começo do grupo. Acentue a primeira nota de cada quatro.',
    bpm: [56, 80],
    on: minor1,
    moves: groups(12, 4, false),
  }),
  line({
    id: 'e-menor-1-ritmo',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Duas colcheias e uma semínima',
    goal: 'Dar ritmo à escala: curta, curta, longa.',
    mistake: 'Encurtar a nota longa. Ela dura o tempo inteiro.',
    bpm: [66, 92],
    on: minor1,
    moves: upDown(12),
    rhythm: [1 / 2, 1 / 2, 1],
  }),
  line({
    id: 'e-menor-1-saltos',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Pulando uma nota',
    goal: 'Ouvir a escala em saltos e firmar a troca de cordas.',
    mistake: MISTAKES.ringing,
    bpm: [52, 76],
    on: minor1,
    moves: skips(12),
  }),
  line({
    id: 't-palhetada',
    block: 'tecnica',
    skill: 'palhetada',
    name: 'Palhetada alternada em uma corda',
    goal: 'Alternar baixo e cima com movimento curto, enquanto a mão esquerda troca de nota.',
    mistake: 'Palhetar com o braço inteiro. O movimento sai do punho.',
    bpm: [70, 100],
    on: minor1,
    moves: repeated(10, 11),
  }),
  line({
    id: 't-troca-corda',
    block: 'tecnica',
    skill: 'palhetada',
    name: 'Palhetada com troca de corda',
    goal: 'Trocar entre a 3ª e a 2ª corda sem quebrar a alternância.',
    mistake: MISTAKES.stroke,
    bpm: [60, 88],
    on: minor1,
    moves: [6, 7, 8, 9, 9, 8, 7, 6, 6, 8, 7, 9, 8, 6, 9, 7].map((index) => ({ index })),
  }),
  chords({
    id: 't-power',
    name: 'Power chords A5, F5 e G5',
    goal: 'Deslizar a forma inteira pelo braço, sem desmontar a mão.',
    mistake: 'Deixar as cordas agudas soando. Deite o dedo 1 para abafá-las.',
    bpm: [70, 104],
    voicings: [power(A), power(A), power(F), power(G)],
    patterns: ['B.B.B.B.'],
  }),
  chords({
    id: 't-palma',
    name: 'Abafamento com a palma',
    goal: 'Contrastar o acorde aberto com as colcheias abafadas perto da ponte.',
    mistake: 'Abafar longe da ponte: a nota morre. Aproxime a palma dos carrinhos.',
    bpm: [64, 96],
    voicings: [power(A), power(A), power(G), power(A)],
    patterns: ['BMMMBMMM', 'BMMBMMBM'],
  }),
  chords({
    id: 't-abertos-sol',
    name: 'Troca G, D, Em e C',
    goal: 'Trocar de acorde no tempo, com todas as cordas soando.',
    mistake: 'Parar a mão direita para montar o acorde. Ela não para, mesmo que o acorde atrase.',
    bpm: [60, 92],
    voicings: [open('M', G), open('M', D), open('m', E), open('M', C)],
    patterns: ['B.B.B.B.'],
  }),
  chords({
    id: 't-abertos-la',
    name: 'Troca Am, Dm e E com batida',
    goal: 'Manter a batida baixo, baixo-cima, cima-baixo-cima durante as trocas.',
    mistake: 'Travar o punho nas batidas para cima. Toque só as três cordas agudas nelas.',
    bpm: [60, 92],
    voicings: [open('m', A), open('m', D), open('M', E), open('m', A)],
    patterns: ['B.BC.CBC'],
  }),

  // Fase 1: pentatônica menor nas outras posições
  climb('e-menor-2', 'Posição 2, subindo e descendo', minor2, 'Fixar o desenho da posição 2 e achar as tônicas nela.', MISTAKES.pinky, [66, 96]),
  line({
    id: 'e-menor-1-grupos3',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Posição 1 em grupos de 3',
    goal: 'Tocar tercinas regulares, com o grupo começando sempre no tempo.',
    mistake: 'Transformar a tercina em duas rápidas e uma lenta.',
    bpm: [50, 76],
    on: minor1,
    moves: groups(12, 3, true),
    rhythm: TRIPLETS,
  }),
  climb('e-menor-3', 'Posição 3, subindo e descendo', minor3, 'Fixar o desenho da posição 3, com a mudança da mão entre a 3ª e a 2ª corda.', MISTAKES.rush, [66, 96]),
  line({
    id: 'e-menor-2-grupos4',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Posição 2 em grupos de 4',
    goal: 'Conhecer a posição 2 por dentro, e não só de ponta a ponta.',
    mistake: 'Perder o começo do grupo. Acentue a primeira nota de cada quatro.',
    bpm: [60, 88],
    on: minor2,
    moves: groups(12, 4, false),
  }),
  climb('e-menor-4', 'Posição 4, subindo e descendo', minor4, 'Fixar o desenho da posição 4, com a tônica na 5ª corda.', MISTAKES.ringing, [66, 96]),
  line({
    id: 'e-menor-3-saltos',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Posição 3 pulando uma nota',
    goal: 'Ligar o desenho da posição 3 ao som dos saltos.',
    mistake: MISTAKES.ringing,
    bpm: [56, 84],
    on: minor3,
    moves: skips(12),
  }),
  climb('e-menor-5', 'Posição 5, subindo e descendo', minor5, 'Fixar o desenho da posição 5, que termina onde a posição 1 recomeça.', MISTAKES.rush, [66, 96]),
  line({
    id: 'e-menor-4-grupos3',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Posição 4 em grupos de 3',
    goal: 'Levar as tercinas para a posição 4.',
    mistake: 'Transformar a tercina em duas rápidas e uma lenta.',
    bpm: [50, 76],
    on: minor4,
    moves: groups(12, 3, true),
    rhythm: TRIPLETS,
  }),
  line({
    id: 't-hammer',
    block: 'tecnica',
    skill: null,
    name: 'Hammer-on na pentatônica',
    goal: 'Fazer a segunda nota soar só com a batida do dedo, no mesmo volume da primeira.',
    mistake: 'Atrasar a batida do dedo. As duas notas têm a mesma duração.',
    bpm: [60, 88],
    on: minor1,
    moves: linkedPairs(pairsByString(minor1.list), true),
  }),
  line({
    id: 't-pull',
    block: 'tecnica',
    skill: null,
    name: 'Pull-off na pentatônica',
    goal: 'Puxar a corda de leve ao soltar o dedo, para a nota de baixo soar.',
    mistake: 'Só levantar o dedo. Puxe para baixo, em direção ao chão.',
    bpm: [56, 84],
    on: minor1,
    moves: linkedPairs(pairsByString(minor1.list), false),
  }),
  line({
    id: 't-ligado',
    block: 'tecnica',
    skill: null,
    name: 'Ligado de três notas',
    goal: 'Juntar hammer-on e pull-off em uma só palhetada por tempo.',
    mistake: 'Correr no pull-off. Conte a tercina em voz alta.',
    bpm: [50, 76],
    on: minor2,
    moves: linkedTriplets(pairsByString(minor2.list)),
    rhythm: TRIPLETS,
  }),
  (() => {
    const on = oneString('pent-menor', A, 3, 5, 5);
    const sliding = slides(5);
    const exercise = line({
      id: 't-slide',
      block: 'tecnica',
      skill: null,
      name: 'Slide na 3ª corda',
      goal: 'Chegar à casa certa sem palhetar de novo e sem perder o som no caminho.',
      mistake: 'Aliviar a pressão no meio do slide. A nota some antes de chegar.',
      bpm: [56, 84],
      on,
      moves: sliding,
    });
    // O mesmo dedo desliza: 3 subindo, 1 descendo.
    exercise.score.steps.forEach((step, index) => {
      step.notes = [{ ...step.notes[0]!, finger: index < sliding.length / 2 ? 3 : 1 }];
    });
    return exercise;
  })(),

  // Fase 1: pentatônica maior
  climb('e-maior5-1', 'Pentatônica maior, posição 1', major[0]!, 'Ouvir a tônica A como casa, agora com a terça maior.', MISTAKES.pinky, [66, 96]),
  climb('e-maior5-2', 'Pentatônica maior, posição 2', major[1]!, 'Reconhecer um desenho que você já toca, com a tônica em outro lugar.', MISTAKES.rush, [66, 96]),
  climb('e-maior5-3', 'Pentatônica maior, posição 3', major[2]!, 'Achar a tônica na 5ª corda antes de começar.', MISTAKES.ringing, [66, 96]),
  climb('e-maior5-4', 'Pentatônica maior, posição 4', major[3]!, 'Levar a escala para cima da casa 11, onde o espaço entre os trastes é menor.', MISTAKES.pressure, [66, 96]),
  climb('e-maior5-5', 'Pentatônica maior, posição 5', major[4]!, 'Fechar as cinco posições da pentatônica maior.', MISTAKES.rush, [66, 96]),
  line({
    id: 'e-maior5-corda',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Pentatônica maior em uma corda',
    goal: 'Ver a escala ao longo da 2ª corda, e não só na vertical.',
    mistake: 'Olhar para a mão em vez da casa de destino.',
    bpm: [60, 88],
    ...(() => {
      const on = oneString('pent-maior', A, 4, 2, 7);
      return { on, moves: [...upDown(7), ...upDown(7).slice(1)] };
    })(),
  }),
  line({
    id: 't-frase-maior',
    block: 'tecnica',
    skill: null,
    name: 'Frase curta: pentatônica maior',
    goal: 'Tocar uma frase com começo e fim, e respirar na nota longa.',
    mistake: 'Tocar tudo no mesmo volume. Dê destaque à última nota.',
    bpm: [66, 96],
    on: major[0]!,
    moves: phrase(major[0]!, '4:6 4:1 3:2 ~3:3 2:5 2:6 2:5*1 3:3 ~3:2 4:1 4:6 4:1*2'),
  }),

  // Fase 1: blues
  climb('e-blues-1', 'Escala blues, posição 1', blues, 'Incluir a b5 (Eb) sem tratá-la como nota de repouso.', 'Parar na b5. Ela é passagem entre a quarta e a quinta.', [60, 92]),
  line({
    id: 'e-blues-shuffle',
    block: 'escala',
    skill: 'pentatonica',
    name: 'Escala blues em shuffle',
    goal: 'Tocar com o balanço do shuffle: longa no tempo, curta fora dele.',
    mistake: 'Endireitar o ritmo em colcheias iguais na descida.',
    bpm: [66, 100],
    on: blues,
    moves: upDown(blues.list.length),
    rhythm: SHUFFLE,
  }),
  line({
    id: 't-frase-blues',
    block: 'tecnica',
    skill: null,
    name: 'Frase curta: pergunta e resposta',
    goal: 'Tocar a pergunta no primeiro compasso e resolver em A no segundo.',
    mistake: 'Emendar as duas metades. A nota longa separa a pergunta da resposta.',
    bpm: [60, 92],
    on: blues,
    moves: phrase(blues, '3:4 ~3:b5 ~3:4 3:b3 4:1 4:b7 4:1*1 2:5 2:b7 2:5 3:b5 3:4 3:b3 4:1*1'),
  }),
  line({
    id: 't-frase-menor',
    block: 'tecnica',
    skill: null,
    name: 'Frase curta: pentatônica menor',
    goal: 'Ligar as 3ª e 4ª cordas em uma frase que cabe em qualquer rock em Am.',
    mistake: MISTAKES.ringing,
    bpm: [66, 96],
    on: minor1,
    moves: phrase(minor1, '4:b7 4:1 3:b3 ~3:4 ~3:b3 4:1 4:1*1 3:b3 ~3:4 2:5 3:4 3:b3 4:b7 4:1*1'),
  }),

  // Fase 1: escala maior
  climb('e-maior-1', 'Escala maior, posição 1', ionian[0]!, 'Tocar G maior com três notas em quase todas as cordas, sem esticar a mão.', 'Trocar 1-2-4 por 1-3-4. Confira os dedos nas cordas com semitom.', [60, 92], 'maior'),
  line({
    id: 'e-maior-1-tercas',
    block: 'escala',
    skill: 'maior',
    name: 'Escala maior em terças',
    goal: 'Ouvir a harmonia dentro da escala: cada par é um pedaço de acorde.',
    mistake: MISTAKES.ringing,
    bpm: [50, 80],
    on: aboveRoot(ionian[0]!),
    moves: skips(aboveRoot(ionian[0]!).list.length),
  }),
  climb('e-maior-4', 'Escala maior, posição 4', ionian[3]!, 'Levar a escala para a tônica na 5ª corda.', MISTAKES.rush, [60, 92], 'maior'),
  line({
    id: 'e-maior-1-grupos3',
    block: 'escala',
    skill: 'maior',
    name: 'Escala maior em grupos de 3',
    goal: 'Tocar tercinas regulares com três notas por corda.',
    mistake: 'Acentuar a troca de corda em vez do tempo.',
    bpm: [46, 72],
    on: aboveRoot(ionian[0]!),
    moves: groups(aboveRoot(ionian[0]!).list.length, 3, false),
    rhythm: TRIPLETS,
  }),
  line({
    id: 't-tercinas',
    block: 'tecnica',
    skill: 'palhetada',
    name: 'Palhetada alternada em tercinas',
    goal: 'Aceitar que o tempo cai ora para baixo, ora para cima.',
    mistake: 'Recomeçar para baixo a cada tempo. A alternância não para.',
    bpm: [56, 84],
    on: ionian[0]!,
    moves: [0, 1, 2, 0, 1, 2, 2, 1, 0, 2, 1, 0, 3, 4, 5, 3, 4, 5, 5, 4, 3, 5, 4, 3].map((index) => ({ index })),
    rhythm: TRIPLETS,
  }),

  // Diagnóstico
  line({
    id: 'd-palhetada',
    block: 'diagnostico',
    skill: 'palhetada',
    name: 'Palhetada alternada',
    goal: 'Medir a velocidade da mão direita em uma corda.',
    mistake: 'Palhetar com o braço inteiro. O movimento sai do punho.',
    bpm: [60, 140],
    on: minor1,
    moves: repeated(10, 11),
  }),
  line({
    id: 'd-pentatonica',
    block: 'diagnostico',
    skill: 'pentatonica',
    name: 'Pentatônica menor, posição 1',
    goal: 'Medir o quanto o desenho já está na mão.',
    mistake: MISTAKES.pinky,
    bpm: [60, 140],
    on: minor1,
    moves: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 10, 9, 8, 7].map((index) => ({ index })),
  }),
  line({
    id: 'd-maior',
    block: 'diagnostico',
    skill: 'maior',
    name: 'Escala maior, posição 1',
    goal: 'Medir a coordenação com três notas por corda.',
    mistake: 'Trocar 1-2-4 por 1-3-4 nas cordas com semitom.',
    bpm: [60, 140],
    on: aboveRoot(ionian[0]!),
    moves: Array.from({ length: 16 }, (_, index) => ({ index })),
  }),
  chords({
    id: 'd-acordes',
    block: 'diagnostico',
    name: 'Troca de acordes abertos',
    goal: 'Medir a troca entre G e C, um por compasso.',
    mistake: 'Parar a mão direita para montar o acorde.',
    bpm: [60, 140],
    voicings: [open('M', G), open('M', C)],
    patterns: ['B.B.B.B.'],
  }),
];

const BY_ID = new Map(EXERCISES.map((item) => [item.id, item]));
export const findExercise = (id: string): Exercise | undefined => BY_ID.get(id);

/** `A pentatônica menor, posição 1 (CAGED)`. */
export function scaleText({ scale }: Exercise, naming: NoteNaming): string | null {
  if (!scale) return null;
  const name = tonalityName(scale.tonality, naming);
  return scale.position === null ? `${name}, em uma corda` : `${name}, posição ${scale.position} (CAGED)`;
}
