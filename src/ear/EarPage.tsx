/** Treino de ouvido avulso: para o ônibus ou o sofá, só com o fone. */

import { useMemo, useState } from 'react';
import { askToPersist, currentRecords, record, useRecords } from '../data/store';
import { loadState } from '../explorer/state';
import type { Volumes } from '../music/events';
import { useBand } from '../play/useBand';
import { dayNumber, minutesText } from '../practice/calendar';
import { EAR } from '../practice/config';
import { clock } from '../practice/text';
import { Choice } from '../ui/controls';
import { EarTrainer } from './EarTrainer';
import { answerName, FORMATS, itemName, LEVEL_NAMES, STEPS, type Step } from './items';
import { Placement } from './placement';
import { confusions, currentStep, earProgress, stepDone, stepStatus } from './progress';

const MINUTE_CHOICES = EAR.minutes.map((value) => [String(value), String(value)] as const);
export const EAR_VOLUMES: Volumes = { bateria: 0, baixo: 0, harmonia: 100, metronomo: 0 };

interface Active {
  session: string;
  placement?: Placement;
}

export function EarPage() {
  const { ready, records } = useRecords();
  const [{ naming }] = useState(loadState);
  const [minutes, setMinutes] = useState('5');
  const [active, setActive] = useState<Active | null>(null);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState<Active | null>(null);
  const progress = useMemo(() => earProgress(records), [records]);
  const band = useBand(EAR_VOLUMES);

  const start = (placement?: Placement): void => {
    void askToPersist();
    setLeft(Number(minutes) * 60);
    setDone(null);
    setActive({ session: crypto.randomUUID(), placement });
    window.scrollTo(0, 0);
  };
  const finish = (): void => {
    if (active?.placement?.finished) record({ type: 'nivelamento', session: active.session, passed: active.placement.passed });
    band.stop();
    setDone(active);
    setActive(null);
    window.scrollTo(0, 0);
  };

  if (active) {
    return (
      <main className="play-page session">
        <header className="session-head">
          <p>
            <strong>{active.placement ? 'Nivelamento' : 'Ouvido'}</strong>
          </p>
          {!active.placement && (
            <p className="session-clock" aria-label="Tempo que falta" data-testid="resta">
              {clock(left)}
            </p>
          )}
        </header>
        <EarTrainer
          key={active.session}
          session={active.session}
          band={band}
          naming={naming}
          seconds={active.placement ? Infinity : Number(minutes) * 60}
          related={[]}
          placement={active.placement}
          onEnd={finish}
          onLeft={setLeft}
        />
        <button type="button" className="quiet" onClick={finish}>
          Encerrar
        </button>
      </main>
    );
  }

  if (done) return <EarResult active={done} onClose={() => setDone(null)} />;

  const step = currentStep(progress);
  const mistakes = confusions(records);
  const today = dayNumber(Date.now());
  const answered = records.some((item) => item.type === 'ouvido' || item.type === 'nivelamento');

  return (
    <main className="play-page progress-page">
      <h1>Treino de ouvido</h1>
      <section aria-label="Passo atual">
        <h2>{step ? step.name : 'Revisão geral'}</h2>
        <p className="hint">
          {step ? `Nível ${step.level}. ${stepStatus(step, progress)}` : 'Os quatro níveis estão dominados. Agora o treino é manter.'}
        </p>
      </section>
      <Choice label="Minutos" options={MINUTE_CHOICES} value={minutes} onChange={setMinutes} />
      <button type="button" className="primary main-action" disabled={!ready} onClick={() => start()}>
        Começar
      </button>

      {step && (
        <section className="side-card">
          <h2>Nivelamento</h2>
          <p className="hint">Pula o que você já domina. É opcional e leva de 1 a 6 minutos.</p>
          <button type="button" disabled={!ready} onClick={() => start(new Placement(Math.random))}>
            {answered ? 'Fazer de novo' : 'Fazer o nivelamento'}
          </button>
        </section>
      )}

      {mistakes.length > 0 && (
        <section aria-label="Trocas mais comuns">
          <h2>Trocas mais comuns</h2>
          <ul className="results">
            {mistakes.map(({ format, right, wrong, count }) => (
              <li key={`${format}${right}${wrong}`}>
                <strong>
                  {answerName(format, right)} por {answerName(format, wrong)}
                </strong>
                <span>
                  {FORMATS[format].name}, {count} vezes nas últimas respostas
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Trilha">
        <h2>Trilha</h2>
        <p className="hint">
          Medido pelo app. Um som está dominado com {Math.round(EAR.accuracy * 100)}% de acerto nas últimas {EAR.window} respostas, em{' '}
          {EAR.days} dias.
        </p>
        {([1, 2, 3, 4] as const).map((level) => (
          <details key={level} open={step?.level === level}>
            <summary>
              {STEPS.filter((item) => item.level === level).every((item) => stepDone(item, progress)) ? '✓ ' : ''}
              Nível {level} <small>{LEVEL_NAMES[level]}</small>
            </summary>
            {STEPS.filter((item) => item.level === level).map((item) => (
              <StepRow key={item.id} step={item} current={item === step} progress={progress} today={today} />
            ))}
          </details>
        ))}
      </section>
    </main>
  );
}

interface StepRowProps {
  step: Step;
  current: boolean;
  progress: ReturnType<typeof earProgress>;
  today: number;
}

const percent = (right: number, total: number): string => `${Math.round((right / total) * 100)}%`;

function StepRow({ step, current, progress, today }: StepRowProps) {
  const states = step.mix
    ? [{ name: step.name, state: progress.mixes.get(step.id)! }]
    : step.items.map((key) => ({ name: itemName(key), state: progress.items.get(key)! }));
  return (
    <div className="ear-step" aria-current={current ? 'step' : undefined}>
      <strong>
        {stepDone(step, progress) ? '✓ ' : ''}
        {step.name}
      </strong>
      <ul>
        {states
          .filter(({ state }) => state.asked > 0 || state.mastery)
          .map(({ name, state }) => (
            <li key={name}>
              <span>{name}</span>
              <span>
                {state.recent.length > 0 && `${percent(state.recent.filter(Boolean).length, state.recent.length)} em ${state.recent.length}`}
                {state.timed > 0 && `, ${(state.time / state.timed / 1000).toFixed(1).replace('.', ',')} s`}
                {state.mastery && (state.mastery.dueDay <= today ? ' ✓ revisar' : ' ✓')}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function EarResult({ active, onClose }: { active: Active; onClose: () => void }) {
  const { records } = useRecords();
  const own = records.filter((item) => item.session === active.session);
  const seconds = own.reduce((sum, item) => sum + (item.type === 'tempo' ? item.seconds : 0), 0);
  const progress = earProgress(currentRecords());
  const step = currentStep(progress);
  const { placement } = active;
  return (
    <main className="play-page summary">
      <header>
        <h1>{placement ? 'Nivelamento encerrado' : 'Treino encerrado'}</h1>
        <p data-testid="total">{seconds > 0 ? `Você praticou ${minutesText(seconds)}.` : 'Nada foi respondido, então nada foi registrado.'}</p>
      </header>
      {placement ? (
        !placement.finished ? (
          <p>O nivelamento foi interrompido, então nenhum passo foi pulado.</p>
        ) : placement.passed.length === 0 ? (
          <p>Você começa pelo primeiro passo.</p>
        ) : (
          <p>
            Você já domina {placement.passed.length} de {STEPS.length} passos. Eles voltam só em revisão.
          </p>
        )
      ) : (
        <EarScore session={active.session} />
      )}
      {step && (
        <p>
          Próximo passo: <strong>{step.name}</strong>. {stepStatus(step, progress)}
        </p>
      )}
      <button type="button" className="primary main-action" onClick={onClose}>
        Concluir
      </button>
    </main>
  );
}

/** Acertos de uma sessão, por som. Também aparece no resumo da sessão de guitarra. */
export function EarScore({ session }: { session: string }) {
  const { records } = useRecords();
  const own = records.flatMap((item) => (item.type === 'ouvido' && item.session === session ? [item] : []));
  if (own.length === 0) return null;
  const isRight = ({ item, answer }: (typeof own)[number]): boolean => item.split('/')[1] === answer;
  const keys = [...new Set(own.map(({ item }) => item))];
  return (
    <section aria-label="Ouvido">
      <h2>
        Ouvido: {own.filter(isRight).length} de {own.length} certas
      </h2>
      <ul className="results">
        {keys.map((key) => {
          const answers = own.filter(({ item }) => item === key);
          return (
            <li key={key}>
              <strong>{itemName(key)}</strong>
              <span>
                {answers.filter(isRight).length} de {answers.length}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
