/**
 * Nivelamento: testa um nível inteiro de uma vez. Se passar, pula o nível; se não, testa os passos
 * dele em ordem até o primeiro que falta aprender. Módulo puro.
 */

import { EAR } from '../practice/config';
import { LEVEL_NAMES, STEPS, type Step } from './items';
import type { Random } from './question';

export interface PlacementAnswer {
  key: string;
  correct: boolean;
}

export interface PlacementStage {
  kind: 'nivel' | 'passo';
  level: Step['level'];
  steps: readonly Step[];
  questions: number;
  errors: number;
}

const levelStage = (level: Step['level']): PlacementStage => ({
  kind: 'nivel',
  level,
  steps: STEPS.filter((step) => step.level === level),
  questions: EAR.placement.levelQuestions,
  errors: EAR.placement.levelErrors,
});
const stepStage = (step: Step): PlacementStage => ({
  kind: 'passo',
  level: step.level,
  steps: [step],
  questions: EAR.placement.stepQuestions,
  errors: EAR.placement.stepErrors,
});

export class Placement {
  stage: PlacementStage = levelStage(1);
  answers: PlacementAnswer[] = [];
  readonly passed: string[] = [];
  finished = false;
  private order: string[];

  constructor(private readonly random: Random) {
    this.order = this.deal();
  }

  /** Pergunta atual. */
  get key(): string {
    return this.order[this.answers.length]!;
  }

  get title(): string {
    const { kind, level, steps } = this.stage;
    return kind === 'nivel' ? `Nível ${level}: ${LEVEL_NAMES[level]}` : `Nível ${level}: ${steps[0]!.name}`;
  }

  answer(correct: boolean): void {
    this.answers.push({ key: this.key, correct });
    const { stage, answers } = this;
    const wrong = answers.filter((item) => !item.correct).length;
    if (wrong > stage.errors) return this.fail();
    if (answers.length < stage.questions) return;
    this.passed.push(...stage.steps.map((step) => step.id));
    this.advance(STEPS.indexOf(stage.steps.at(-1)!) + 1);
  }

  private fail(): void {
    const { stage } = this;
    const first = stage.steps[0]!;
    if (stage.kind === 'passo') this.finished = true;
    else this.begin(stepStage(first));
  }

  /** Depois de um nível, outro nível; depois de um passo, o passo seguinte do mesmo nível. */
  private advance(index: number): void {
    const next = STEPS[index];
    if (!next) this.finished = true;
    else this.begin(this.stage.kind === 'nivel' || next.level !== this.stage.level ? levelStage(next.level) : stepStage(next));
  }

  private begin(stage: PlacementStage): void {
    this.stage = stage;
    this.answers = [];
    this.order = this.deal();
  }

  /** Cada som da fase aparece antes de algum se repetir. */
  private deal(): string[] {
    const { steps, questions } = this.stage;
    const own = steps.flatMap((step) => step.items);
    const pool = own.length > 0 ? own : STEPS.flatMap((step) => step.items).filter((key) => steps[0]!.mix!.some((format) => key.startsWith(`${format}/`)));
    const order: string[] = [];
    while (order.length < questions) {
      const round = [...pool];
      for (let i = round.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [round[i], round[j]] = [round[j]!, round[i]!];
      }
      order.push(...round);
    }
    return order.slice(0, questions);
  }
}
