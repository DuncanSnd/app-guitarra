/** Fim da sessão: o que foi feito, a nota da parte com a banda e o próximo foco. */

import { useState } from 'react';
import { record, useRecords } from '../data/store';
import type { DiagnosisRecord } from '../data/records';
import { EarScore } from '../ear/EarPage';
import { daysSinceStart, minutesText } from './calendar';
import { EASY_DAYS } from './config';
import { findExercise, SKILLS } from './exercises';
import { levelOf } from './level';
import { allLevels, chooseFocus, type SessionPlan } from './plan';
import { CARE_TEXT, JAM_CRITERIA, SKILL_NAMES } from './text';

interface SummaryProps {
  plan: SessionPlan;
  onClose: () => void;
}

export function Summary({ plan, onClose }: SummaryProps) {
  const { records, failed } = useRecords();
  const [score, setScore] = useState<number | null>(null);
  const own = records.filter((item) => item.session === plan.id);
  const before = records.filter((item) => item.session !== plan.id);
  const seconds = own.reduce((sum, item) => sum + (item.type === 'tempo' ? item.seconds : 0), 0);
  const played = [...new Set(own.flatMap((item) => (item.type === 'execucao' ? [item.exercise] : [])))];
  const diagnosis = own.find((item): item is DiagnosisRecord => item.type === 'diagnostico');
  const jamPlayed = own.find((item) => item.type === 'tempo' && item.block === 'backing');
  const jam = jamPlayed ? plan.items.find((item) => item.jam)?.jam : undefined;
  const focus = chooseFocus(allLevels(records));

  const rate = (value: number): void => {
    if (score !== null || !jam) return;
    setScore(value);
    record({ type: 'autoavaliacao', session: plan.id, item: jam.progressionId, score: value });
  };

  return (
    <main className="play-page summary">
      <header>
        <h1>{plan.kind === 'diagnostico' ? 'Diagnóstico encerrado' : 'Sessão encerrada'}</h1>
        <p data-testid="total">{seconds > 0 ? `Você praticou ${minutesText(seconds)}.` : 'Nada foi tocado, então nada foi registrado.'}</p>
      </header>
      {failed && (
        <p className="error" role="alert">
          O navegador não deixou gravar. O que você fez agora se perde ao fechar o app.
        </p>
      )}

      {plan.kind === 'diagnostico' && (
        <section aria-label="Resultado">
          <dl className="facts">
            {SKILLS.map((skill) => (
              <div key={skill}>
                <dt>{SKILL_NAMES[skill]}</dt>
                <dd>{diagnosis?.best[skill] ? `limpo até ${diagnosis.best[skill]} BPM` : 'não foi possível avaliar'}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            {diagnosis
              ? 'Os exercícios começam um pouco abaixo disso. O que já está acima do alvo conta como dominado e volta em revisão.'
              : 'Sem respostas, o app começa pelas velocidades mais baixas.'}
          </p>
        </section>
      )}

      {played.length > 0 && (
        <section aria-label="Exercícios">
          <ul className="results">
            {played.map((id) => {
              const exercise = findExercise(id)!;
              const runs = own.filter((item) => item.type === 'execucao' && item.exercise === id);
              const clean = runs.filter((item) => item.type === 'execucao' && item.rating === 'limpa').length;
              const was = levelOf(exercise, before);
              const is = levelOf(exercise, records);
              return (
                <li key={id}>
                  <strong>{exercise.name}</strong>
                  <span>
                    {clean} de {runs.length} limpas.{' '}
                    {is.mastery && !was.mastery
                      ? 'Dominado! Volta em revisão amanhã.'
                      : is.bpm === was.bpm
                        ? `Segue em ${is.bpm} BPM.`
                        : `De ${was.bpm} para ${is.bpm} BPM.`}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <EarScore session={plan.id} />

      {jam && (
        <section className="criteria" aria-label="Autoavaliação">
          <h2>{jam.mode === 'base' ? 'Como foi o acompanhamento?' : 'Como foi o improviso?'}</h2>
          {JAM_CRITERIA[jam.mode].map((text, index) => (
            <button key={index} type="button" aria-pressed={score === index + 1} disabled={score !== null && score !== index + 1} onClick={() => rate(index + 1)}>
              <b>{index + 1}</b> {text}
            </button>
          ))}
          <p className="hint">{score === null ? 'Opcional. É a sua avaliação, não uma medida do app.' : 'Anotado.'}</p>
        </section>
      )}

      <p>
        Próximo foco sugerido: <strong>{focus.unit.name}</strong>. {focus.reason}
      </p>
      {daysSinceStart(records, Date.now()) < EASY_DAYS && <p className="hint">{CARE_TEXT}</p>}
      <button type="button" className="primary main-action" onClick={onClose}>
        Concluir
      </button>
    </main>
  );
}
