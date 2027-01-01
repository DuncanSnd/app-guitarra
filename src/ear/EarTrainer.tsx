/** Pergunta, resposta e comparação. Serve ao treino, ao bloco da sessão e ao nivelamento. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { currentRecords, record } from '../data/store';
import type { BandEvent } from '../music/events';
import type { BarPlan } from '../music/scheduler';
import { loadDelay } from '../play/delay';
import { load, parseBacking } from '../play/settings';
import type { useBand } from '../play/useBand';
import { dayNumber } from '../practice/calendar';
import { EAR } from '../practice/config';
import type { NoteNaming } from '../theory/notes';
import { openingBar } from '../practice/runner';
import { useWakeLock } from '../ui/useWakeLock';
import { ALL_KEYS, answerName, answersFor, FORMATS, itemName, parseKey, STEPS, verdict, type Step } from './items';
import type { Placement } from './placement';
import { currentStep, earProgress, stepDone } from './progress';
import { createQuestion, exampleOf, lastOnset, notesText, pickItem, questionBar, soundsIn, type Question } from './question';

const LAST_STEP = STEPS.at(-1)!;
/** Quanto a resposta certa fica na tela antes da próxima pergunta. */
const RIGHT_MS = 900;
const TICK_MS = 250;
const AFTER_EXAMPLE_SECONDS = 8;
const SAVE_EVERY_SECONDS = 30;
/** O som começa esse tempo depois de `start`; ver `Band.start`. */
const START_SECONDS = 0.15;

type Phase = 'abertura' | 'pergunta' | 'certo' | 'errado';

interface EarTrainerProps {
  session: string;
  band: ReturnType<typeof useBand>;
  naming: NoteNaming;
  /** Duração pedida. */
  seconds: number;
  related: readonly string[];
  /** Na sessão, começa e termina sozinho. */
  automatic?: boolean;
  placement?: Placement;
  /** Recebe os segundos que passaram. */
  onEnd: (elapsed: number) => void;
  onLeft?: (seconds: number) => void;
}

export function EarTrainer({ session, band, naming, seconds, related, automatic = false, placement, onEnd, onLeft }: EarTrainerProps) {
  const [kit] = useState(() => load('backing-v1', parseBacking).kit);
  const [phase, setPhase] = useState<Phase>('abertura');
  const [step, setStep] = useState<Step | null>(() => currentStep(earProgress(currentRecords())));
  const [finishedStep, setFinishedStep] = useState<Step | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  useWakeLock(true);

  const historyRef = useRef<string[]>([]);
  const retriesRef = useRef<{ key: string; at: number }[]>([]);
  const questionRef = useRef<Question | null>(null);
  /** Instante em que se ouve a última nota; `null` enquanto não soou. */
  const heardRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const practicedRef = useRef(0);
  const savedRef = useRef(0);
  const touchedRef = useRef(performance.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const endedRef = useRef(false);
  const introLeftRef = useRef(0);
  const [delay] = useState(loadDelay);

  const fresh = useMemo(() => {
    const { items } = earProgress(currentRecords());
    return step ? step.items.filter((key) => items.get(key)!.asked === 0) : [];
  }, [step]);

  const play = (bars: readonly BarPlan<BandEvent>[], onEnd?: () => void): Promise<void> =>
    band.start({ source: (bar) => bars[bar] ?? null, bpm: 60, sounds: soundsIn(bars), kit, onEnd });

  const saveTime = (): void => {
    const now = Math.round((practicedRef.current - savedRef.current) * 10) / 10;
    if (now < 1) return;
    savedRef.current = practicedRef.current;
    record({ type: 'tempo', session, block: 'ouvido', item: placement ? 'nivelamento' : 'ouvido', seconds: now });
  };

  const end = (): void => {
    if (endedRef.current) return;
    endedRef.current = true;
    clearTimeout(timerRef.current);
    saveTime();
    band.stop();
    onEnd(elapsedRef.current);
  };

  const ask = (next: Question): void => {
    questionRef.current = next;
    heardRef.current = null;
    setQuestion(next);
    setChosen(null);
    setBroken(false);
    setPhase('pergunta');
    touchedRef.current = performance.now();
    void play([questionBar(next)]).then(() => {
      if (questionRef.current === next) heardRef.current = performance.now() + (START_SECONDS + lastOnset(next)) * 1000 + delay;
    });
  };

  const advance = (): void => {
    clearTimeout(timerRef.current);
    touchedRef.current = performance.now();
    if (placement) {
      if (placement.finished) return end();
      return ask(createQuestion(placement.key, questionRef.current, Math.random));
    }
    if (elapsedRef.current >= seconds) return end();
    const progress = earProgress(currentRecords());
    const now = currentStep(progress);
    if (now !== step) {
      // Passo concluído: apresenta o seguinte antes de perguntar por ele.
      setFinishedStep(step && stepDone(step, progress) ? step : null);
      setStep(now);
      setQuestion(null);
      questionRef.current = null;
      setPhase('abertura');
      band.stop();
      return;
    }
    const key = pickItem({
      step,
      progress,
      today: dayNumber(Date.now()),
      history: historyRef.current,
      retries: retriesRef.current,
      related,
      random: Math.random,
    });
    retriesRef.current = retriesRef.current.filter((retry) => retry.key !== key || retry.at > historyRef.current.length);
    historyRef.current.push(key);
    ask(createQuestion(key, questionRef.current, Math.random));
  };

  const compare = (asked: Question, answer: string | null, together?: boolean): void => {
    const bars = [answer, asked.id].filter((id) => id !== null).map((id) => questionBar(asked, id, together));
    void play(bars);
  };

  const answer = (id: string | null): void => {
    if (phase !== 'pergunta' || !question) return;
    const correct = id === question.id;
    const heard = heardRef.current;
    const ms = heard === null ? null : Math.max(0, Math.round(performance.now() - heard));
    touchedRef.current = performance.now();
    setChosen(id);
    setScore(({ right, total }) => ({ right: right + Number(correct), total: total + 1 }));
    if (placement) {
      placement.answer(correct);
      band.stop();
      setPhase('certo');
      timerRef.current = setTimeout(() => advanceRef.current(), 250);
      return;
    }
    record({ type: 'ouvido', session, step: step?.id ?? 'revisao', item: question.key, answer: id, ms });
    if (correct) {
      setPhase('certo');
      timerRef.current = setTimeout(() => advanceRef.current(), RIGHT_MS);
      return;
    }
    retriesRef.current.push({ key: question.key, at: historyRef.current.length + EAR.retryAfter - 1 });
    setPhase('errado');
    compare(question, id);
  };

  const playRef = useRef(play);
  playRef.current = play;
  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  const endRef = useRef(end);
  endRef.current = end;
  const saveRef = useRef(saveTime);
  saveRef.current = saveTime;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const onLeftRef = useRef(onLeft);
  onLeftRef.current = onLeft;

  // Tempo de parede: aqui quem dita o ritmo é a resposta, não a música.
  useEffect(() => {
    let before = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const passed = (now - before) / 1000;
      before = now;
      if (document.hidden) return;
      const idle = (now - touchedRef.current) / 1000;
      elapsedRef.current += passed;
      if (idle < EAR.idleSeconds) practicedRef.current += passed;
      if (practicedRef.current - savedRef.current >= SAVE_EVERY_SECONDS) saveRef.current();
      onLeftRef.current?.(Math.max(0, seconds - elapsedRef.current));
      if (automatic && elapsedRef.current >= seconds && idle >= EAR.moveOnSeconds) endRef.current();
    }, TICK_MS);
    const leave = (): void => saveRef.current();
    const hide = (): void => {
      if (document.hidden) leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(timer);
      clearTimeout(timerRef.current);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hide);
      leave();
    };
  }, [seconds, automatic]);

  // Na sessão, a abertura dá um instante para largar a palheta e segue sozinha.
  const freshCount = fresh.length;
  useEffect(() => {
    if (!automatic || phase !== 'abertura') return setCountdown(null);
    introLeftRef.current = freshCount > 0 ? EAR.introSeconds.fresh : EAR.introSeconds.known;
    setCountdown(introLeftRef.current);
    void playRef.current([openingBar()]);
    const timer = setInterval(() => {
      setCountdown(--introLeftRef.current);
      if (introLeftRef.current <= 0) advanceRef.current();
    }, 1000);
    return () => clearInterval(timer);
  }, [automatic, phase, freshCount]);

  const error = band.error && (
    <p className="error" role="alert">
      {band.error}
    </p>
  );

  if (phase === 'abertura' || !question) {
    const keys = step && !step.mix ? step.items : [];
    const contrast = step ? ALL_KEYS.filter((key) => !keys.includes(key) && step.items.some((item) => parseKey(item).format === parseKey(key).format) && ALL_KEYS.indexOf(key) < ALL_KEYS.indexOf(keys[0]!)) : [];
    return (
      <section className="ear ear-intro">
        {placement ? (
          <>
            <h1>Nivelamento</h1>
            <p>Responda sem pressa. Se não souber, toque em “Não sei”: chutar faria o app pular o que você ainda precisa treinar.</p>
            <p className="hint">Termina sozinho, no primeiro ponto em que houver o que aprender. Leva de 1 a 6 minutos.</p>
          </>
        ) : (
          <>
            {finishedStep && <p className="ear-done">Passo dominado: {finishedStep.name}.</p>}
            <h1>{step ? step.name : 'Revisão geral'}</h1>
            <p>{step ? step.tip : 'Os quatro níveis estão dominados. Agora o treino é manter.'}</p>
            {keys.length > 0 && (
              <>
                <p className="hint">{fresh.length > 0 ? 'Sons novos. Toque para conhecer:' : 'Toque para relembrar:'}</p>
                <div className="ear-answers" data-count={Math.min(keys.length, 4)}>
                  {[...keys, ...contrast].map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={contrast.includes(key) ? 'ear-known' : undefined}
                      aria-label={`Ouvir ${itemName(key)}`}
                      onClick={() => {
                        touchedRef.current = performance.now();
                        // Quem está ouvindo os exemplos não é interrompido pelo começo automático.
                        introLeftRef.current = Math.max(introLeftRef.current, AFTER_EXAMPLE_SECONDS);
                        void play([questionBar(exampleOf(key))]);
                      }}
                    >
                      {answerName(parseKey(key).format, parseKey(key).id)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        <button type="button" className="primary main-action" onClick={advance}>
          Começar{countdown !== null && ` (${countdown})`}
        </button>
        {error}
      </section>
    );
  }

  const { format, id: right } = question;
  const until = placement ? placement.stage.steps.at(-1)! : (step ?? LAST_STEP);
  const answers = answersFor(format, until);
  const reveal = !placement && phase !== 'pergunta';
  const wrong = phase === 'errado';
  // Na comparação, mostra de quem é o som que está tocando.
  const playing = wrong && band.place ? (chosen !== null && band.place.bar === 0 ? 'sua' : 'certa') : null;
  const stateOf = (id: string): string | undefined =>
    !reveal ? undefined : id === right ? 'certa' : id === chosen ? 'errada' : undefined;

  return (
    <section className="ear" data-phase={phase}>
      <p className="ear-format">
        <b data-testid="formato">{FORMATS[format].name}</b>
        <span data-testid="placar">{placement ? placement.title : `${score.right} de ${score.total}`}</span>
      </p>
      <h1 aria-live="polite">
        {!reveal ? FORMATS[format].question : wrong ? verdict(format, right) : 'Certo!'}
      </h1>
      <div className="ear-answers" data-count={answers.length}>
        {answers.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            data-state={stateOf(id)}
            data-playing={(playing === 'sua' && id === chosen) || (playing === 'certa' && id === right) || undefined}
            disabled={phase !== 'pergunta'}
            onClick={() => answer(id)}
          >
            {name}
          </button>
        ))}
      </div>
      {wrong ? (
        <>
          <p className="ear-compare" aria-live="polite">
            {chosen !== null && (
              <span data-playing={playing === 'sua' || undefined}>
                Sua resposta: {answerName(format, chosen)} {notesText(question, chosen, naming)}
              </span>
            )}
            <span data-playing={playing === 'certa' || undefined}>
              Certa: {answerName(format, right)} {notesText(question, right, naming)}
            </span>
          </p>
          <button type="button" className="primary main-action" onClick={advance}>
            Próxima
          </button>
          <div className="choices-row" data-single={!FORMATS[format].together || undefined}>
            <button
              type="button"
              onClick={() => {
                touchedRef.current = performance.now();
                setBroken(false);
                compare(question, chosen);
              }}
            >
              Comparar de novo
            </button>
            {FORMATS[format].together && (
              <button
                type="button"
                aria-pressed={broken}
                onClick={() => {
                  touchedRef.current = performance.now();
                  setBroken(true);
                  compare(question, chosen, false);
                }}
              >
                Uma nota por vez
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="choices-row">
          <button
            type="button"
            disabled={phase !== 'pergunta'}
            onClick={() => {
              touchedRef.current = performance.now();
              void play([questionBar(question)]);
            }}
          >
            Ouvir de novo
          </button>
          <button type="button" disabled={phase !== 'pergunta'} onClick={() => answer(null)}>
            Não sei
          </button>
        </div>
      )}
      {error}
      {band.fellBack && <p role="status">Os sons gravados não carregaram. Tocando com os sintetizados.</p>}
    </section>
  );
}
