/** Histórico por dia e situação de cada exercício. */

import { useMemo, useState } from 'react';
import { useRecords } from '../data/store';
import { loadState } from '../explorer/state';
import { findProgression, progressionName } from '../music/progressions';
import { dayDate, dayNumber, minutesText, secondsByDay, weekStart } from './calendar';
import { ExerciseSheet } from './ExerciseSheet';
import { findExercise, type Exercise } from './exercises';
import { allLevels, openUnits, singlePlan, unitDone, unitExercises, type Levels, type SessionPlan } from './plan';
import { SessionPlayer } from './SessionPlayer';
import { RATING_NAMES } from './text';
import { PHASE_NAMES, UNITS } from './units';

const longDay = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const SINGLE_MINUTES = 3;
const DAYS_SHOWN = 30;
/** Topo mínimo do gráfico: poucos minutos não enchem a barra. */
const CHART_TOP_SECONDS = 30 * 60;

function levelText(exercise: Exercise, levels: Levels, today: number): string {
  const level = levels.get(exercise.id)!;
  if (level.mastery) {
    const wait = level.mastery.dueDay - today;
    return `Dominado. ${wait <= 0 ? 'Revisão pendente.' : wait === 1 ? 'Revisão amanhã.' : `Revisão em ${wait} dias.`}`;
  }
  if (level.runs === 0) return `Começa em ${level.bpm} BPM. Alvo: ${exercise.bpm.target}.`;
  return `${level.bestClean ? `Limpo até ${level.bestClean} BPM` : 'Ainda sem execução limpa'}. Alvo: ${exercise.bpm.target}.`;
}

export function ProgressPage() {
  const { ready, records } = useRecords();
  const [{ naming }] = useState(loadState);
  const [opened, setOpened] = useState<string | null>(null);
  const [active, setActive] = useState<SessionPlan | null>(null);
  const levels = useMemo(() => allLevels(records), [records]);
  const seconds = useMemo(() => secondsByDay(records), [records]);

  if (active) {
    return <SessionPlayer key={active.id} plan={active} startAt={0} onExit={() => setActive(null)} />;
  }

  const exercise = opened ? findExercise(opened)! : null;
  if (exercise) {
    return (
      <main className="play-page">
        <button type="button" className="quiet back-button" onClick={() => setOpened(null)}>
          ◀ Voltar ao progresso
        </button>
        <h1>{exercise.name}</h1>
        <p>{levelText(exercise, levels, dayNumber(Date.now()))}</p>
        <button type="button" className="primary main-action" onClick={() => setActive(singlePlan(crypto.randomUUID(), exercise, SINGLE_MINUTES))}>
          Praticar {SINGLE_MINUTES} minutos
        </button>
        <ExerciseSheet exercise={exercise} naming={naming} />
      </main>
    );
  }

  const today = dayNumber(Date.now());
  const weeks = Array.from({ length: 6 }, (_, back) => {
    const start = weekStart(today) - back * 7;
    const total = Array.from({ length: 7 }, (_, day) => seconds.get(start + day) ?? 0).reduce((sum, item) => sum + item, 0);
    return { start, total };
  }).reverse();
  const most = Math.max(CHART_TOP_SECONDS, ...weeks.map((week) => week.total));
  const open = openUnits(levels);
  const days = [...new Set(records.map((record) => dayNumber(record.at)))].sort((a, b) => b - a).slice(0, DAYS_SHOWN);

  return (
    <main className="play-page progress-page">
      <h1>Progresso</h1>
      {ready && records.length === 0 ? (
        <p className="hint">Nada registrado ainda. A primeira sessão aparece aqui assim que você tocar.</p>
      ) : (
        <section aria-label="Minutos por semana">
          <h2>Minutos por semana</h2>
          <ol className="weeks">
            {weeks.map((week) => (
              <li key={week.start}>
                <b>{Math.round(week.total / 60)}</b>
                <i style={{ height: `${(week.total / most) * 100}%` }} />
                <span>{shortDay.format(dayDate(week.start))}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Currículo">
        <h2>Currículo</h2>
        <p className="hint">Resultados pela sua própria avaliação. Toque em um exercício para ver ou praticar só ele.</p>
        {UNITS.map((unit) => (
          <details key={unit.id} open={open.includes(unit)}>
            <summary>
              {unitDone(unit, levels) ? '✓ ' : ''}
              {unit.name} <small>Fase {unit.phase}, {PHASE_NAMES[unit.phase].toLowerCase()}</small>
            </summary>
            <ul className="results">
              {unitExercises(unit).map((id) => {
                const item = findExercise(id)!;
                return (
                  <li key={id}>
                    <button type="button" onClick={() => setOpened(id)}>
                      <strong>{item.name}</strong>
                      <span>{levelText(item, levels, today)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </section>

      {days.length > 0 && (
        <section aria-label="Dias">
          <h2>Dias</h2>
          {days.map((day) => {
            const own = records.filter((record) => dayNumber(record.at) === day);
            const exercises = [...new Set(own.flatMap((record) => (record.type === 'execucao' ? [record.exercise] : [])))];
            const jams = own.filter((record) => record.type === 'autoavaliacao');
            const ear = own.filter((record) => record.type === 'ouvido');
            return (
              <details key={day}>
                <summary>
                  {longDay.format(dayDate(day))} <small>{minutesText(seconds.get(day) ?? 0)}</small>
                </summary>
                <ul className="results">
                  {exercises.map((id) => {
                    const runs = own.flatMap((record) => (record.type === 'execucao' && record.exercise === id ? [record] : []));
                    const count = (rating: keyof typeof RATING_NAMES): number => runs.filter((run) => run.rating === rating).length;
                    return (
                      <li key={id}>
                        <strong>{findExercise(id)?.name ?? id}</strong>
                        <span>
                          {(['limpa', 'quase', 'nao-saiu'] as const)
                            .filter((rating) => count(rating) > 0)
                            .map((rating) => `${RATING_NAMES[rating]}: ${count(rating)}`)
                            .join(', ')}
                          . Até {Math.max(...runs.map((run) => run.bpm))} BPM.
                        </span>
                      </li>
                    );
                  })}
                  {jams.map((jam) => {
                    const progression = findProgression(jam.item);
                    return (
                      <li key={jam.id}>
                        <strong>Banda{progression ? `: ${progressionName(progression, progression.tonic, naming)}` : ''}</strong>
                        <span>Autoavaliação {jam.score} de 5</span>
                      </li>
                    );
                  })}
                  {ear.length > 0 && (
                    <li>
                      <strong>Ouvido</strong>
                      <span>
                        {ear.filter((item) => item.item.split('/')[1] === item.answer).length} de {ear.length} certas
                      </span>
                    </li>
                  )}
                  {exercises.length + jams.length + ear.length === 0 && <li>Sem avaliações neste dia.</li>}
                </ul>
              </details>
            );
          })}
        </section>
      )}
    </main>
  );
}
