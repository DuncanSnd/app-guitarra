/** Tela inicial: um toque começa a sessão do dia. */

import { useMemo, useState } from 'react';
import { askToPersist, useRecords } from '../data/store';
import { findProgression, progressionName } from '../music/progressions';
import { Choice } from '../ui/controls';
import { currentStep, earProgress } from '../ear/progress';
import { UpdateNotice } from '../pwa/UpdateNotice';
import { dayDate, daysSinceStart, minutesText, secondsByDay, weekOf } from './calendar';
import { BACKUP_REMINDER_DAYS, DAY, EASY_DAYS, MINUTE_OPTIONS, type Minutes } from './config';
import { findExercise } from './exercises';
import { allLevels, buildSession, chooseFocus, diagnosisPlan, focusReason, unitDone, type PlanItem, type SessionPlan } from './plan';
import { changePreferences, clearProgress, loadPreferences, loadProgress } from './prefs';
import { SessionPlayer } from './SessionPlayer';
import { BLOCK_NAMES, CARE_TEXT } from './text';
import { findUnit, PHASE_NAMES, UNITS } from './units';

const MINUTE_CHOICES = MINUTE_OPTIONS.map((value) => [String(value), String(value)] as const);

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

function itemName(item: PlanItem, earStep: string): string {
  if (item.block === 'ouvido') return earStep;
  if (item.exercise) return findExercise(item.exercise)!.name;
  const progression = findProgression(item.jam!.progressionId)!;
  return `${item.jam!.mode === 'base' ? 'Acompanhar' : 'Improvisar em'} ${progressionName(progression, progression.tonic)}`;
}

const lengthText = (seconds: number): string => {
  const minutes = seconds / 60;
  return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1).replace('.', ',')} min`;
};

export function TodayPage() {
  const { ready, records, failed } = useRecords();
  const [preferences, setPreferences] = useState(loadPreferences);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [active, setActive] = useState<{ plan: SessionPlan; index: number } | null>(null);
  const [progress, setProgress] = useState(loadProgress);
  const [now, setNow] = useState(Date.now);

  const levels = useMemo(() => allLevels(records), [records]);
  const suggested = useMemo(() => chooseFocus(levels), [levels]);
  const chosen = unitId ? findUnit(unitId)! : null;
  const focus = chosen ? { unit: chosen, reason: focusReason(chosen, levels) } : suggested;
  const { minutes, goal, backupAt } = preferences;
  const plan = useMemo(
    () => buildSession({ id: 'previa', minutes, unit: focus.unit, records, levels, now }),
    [minutes, focus.unit, records, levels, now],
  );

  const start = (next: SessionPlan, index = 0): void => {
    void askToPersist();
    setActive({ plan: next, index });
  };

  if (active) {
    return (
      <SessionPlayer
        key={active.plan.id}
        plan={active.plan}
        startAt={active.index}
        onExit={() => {
          setActive(null);
          setUnitId(null);
          setProgress(loadProgress());
          setNow(Date.now());
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  const earStep = currentStep(earProgress(records))?.name ?? 'Revisão geral';
  const week = weekOf(records, now);
  const practiced = week.filter((day) => day.practiced).length;
  const todaySeconds = week.find((day) => day.today)!.seconds;
  const hasDiagnosis = records.some((record) => record.type === 'diagnostico');
  const age = daysSinceStart(records, now);
  const practicedDays = secondsByDay(records).size;
  const backupAge = backupAt === null ? age : Math.floor((now - backupAt) / 86_400_000);

  return (
    <main className="play-page today">
      <UpdateNotice />
      <section className="week" aria-label="Esta semana">
        <h1>
          {practiced} de {goal} dias
        </h1>
        <ol>
          {week.map((day) => (
            <li key={day.day} data-state={day.practiced ? 'feito' : day.seconds > 0 ? 'pouco' : 'vazio'} aria-current={day.today ? 'date' : undefined}>
              <span>{weekday.format(dayDate(day.day)).replace('.', '')}</span>
              <b>{day.seconds === 0 ? '·' : day.seconds < 60 ? '<1' : Math.round(day.seconds / 60)}</b>
              <span className="sr-only">
                {day.seconds > 0 ? minutesText(day.seconds) : 'sem prática'}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {failed && (
        <p className="error" role="alert">
          O navegador não deixou gravar os dados. Dá para praticar, mas nada ficará salvo.
        </p>
      )}
      {todaySeconds >= DAY.limitMinutes * 60 && (
        <p className="notice" role="status">
          Hoje já são {minutesText(todaySeconds)}. O melhor agora é descansar a mão e voltar amanhã.
        </p>
      )}

      {progress && (
        <section className="notice">
          <p>
            Sessão interrompida no bloco {progress.index + 1} de {progress.plan.items.length}. O que você já tocou está salvo.
          </p>
          <div className="choices-row">
            <button type="button" className="primary" onClick={() => start(progress.plan, progress.index)}>
              Continuar
            </button>
            <button
              type="button"
              onClick={() => {
                clearProgress();
                setProgress(null);
              }}
            >
              Descartar
            </button>
          </div>
        </section>
      )}

      <Choice
        label="Minutos"
        options={MINUTE_CHOICES}
        value={String(minutes)}
        onChange={(value) => setPreferences(changePreferences({ minutes: Number(value) as Minutes }))}
      />
      <button
        type="button"
        className={progress ? 'main-action' : 'primary main-action'}
        disabled={!ready}
        onClick={() => start({ ...plan, id: crypto.randomUUID() })}
      >
        {progress ? 'Começar outra' : 'Começar'}
      </button>

      <section aria-label="Sessão de hoje">
        <h2>{focus.unit.name}</h2>
        <p className="hint">{focus.reason}</p>
        <ol className="plan" data-testid="plano">
          {plan.items.map((item, index) => (
            <li key={index}>
              <span>{BLOCK_NAMES[item.block]}</span>
              <strong>{itemName(item, earStep)}</strong>
              <span>{lengthText(item.seconds)}</span>
            </li>
          ))}
        </ol>
      </section>

      <label className="field">
        Foco
        <select value={unitId ?? ''} onChange={(event) => setUnitId(event.target.value || null)}>
          <option value="">Sugerido: {suggested.unit.name}</option>
          {([0, 1] as const).map((phase) => (
            <optgroup key={phase} label={`Fase ${phase}: ${PHASE_NAMES[phase]}`}>
              {UNITS.filter((unit) => unit.phase === phase).map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unitDone(unit, levels) ? '✓ ' : ''}
                  {unit.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      <section className="side-card">
        <h2>Ouvido</h2>
        <p className="hint">Sem guitarra, só com o fone, de 3 a 10 minutos. Próximo passo: {earStep.charAt(0).toLowerCase() + earStep.slice(1)}.</p>
        <a className="link-button" href="#ouvido">
          Treinar só o ouvido
        </a>
      </section>

      <section className="side-card">
        <h2>Diagnóstico</h2>
        <p className="hint">
          {hasDiagnosis
            ? 'Refaça quando sentir que as velocidades estão fáceis demais.'
            : 'Cerca de 5 minutos. Define o BPM inicial de cada exercício. É opcional: sem ele, tudo começa devagar.'}
        </p>
        <button type="button" onClick={() => start(diagnosisPlan(crypto.randomUUID()))}>
          {hasDiagnosis ? 'Refazer o diagnóstico' : 'Fazer o diagnóstico'}
        </button>
      </section>

      {age < EASY_DAYS && (
        <p className="hint">Nas duas primeiras semanas, prefira sessões de 5 a 15 minutos. {CARE_TEXT}</p>
      )}
      {practicedDays > 0 && backupAge >= BACKUP_REMINDER_DAYS && (
        <p className="hint">
          {backupAt === null ? 'Você ainda não fez backup.' : `O último backup foi há ${backupAge} dias.`} <a href="#ajustes">Fazer agora</a>
        </p>
      )}
    </main>
  );
}
