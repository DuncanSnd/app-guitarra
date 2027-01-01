import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentRecords, record } from '../data/store';
import { RATINGS, type Rating } from '../data/records';
import { EAR_VOLUMES } from '../ear/EarPage';
import { EarTrainer } from '../ear/EarTrainer';
import { relatedTo } from '../ear/items';
import { loadState } from '../explorer/state';
import { createSong, songSounds, type Song } from '../music/arrange';
import type { Volumes } from '../music/events';
import { clampBpm } from '../music/metronome';
import { findProgression, progressionChords, progressionName, progressionRoot } from '../music/progressions';
import { findStyle } from '../music/styles';
import { ChordNow, Pulse, ScaleBoard } from '../play/JamView';
import { load, parseBacking, parseMetronome } from '../play/settings';
import { useBand } from '../play/useBand';
import { tonalityName } from '../theory/catalog';
import type { NoteNaming } from '../theory/notes';
import { ChordBox } from './ChordBox';
import { openVoicing, powerVoicing } from './chords';
import { DIAGNOSIS } from './config';
import { ExerciseSheet } from './ExerciseSheet';
import { findExercise, SKILLS, type Exercise, type Skill } from './exercises';
import { levelOf } from './level';
import type { PlanItem, SessionPlan } from './plan';
import { clearProgress, saveProgress } from './prefs';
import {
  budgetFor,
  closingBar,
  DemoBlock,
  ExerciseBlock,
  fits,
  nextDiagnosisTempo,
  prepareSeconds,
  SIGNAL_SOUNDS,
  SongBlock,
  type Block,
  type Moment,
} from './runner';
import { BEATS } from './score';
import { Summary } from './Summary';
import { Tab } from './Tab';
import { BLOCK_NAMES, clock, RATING_NAMES } from './text';
import type { Jam } from './units';

/** De quanto em quanto tempo o tempo praticado é gravado. */
const SAVE_EVERY_SECONDS = 30;
/** Depois de ouvir o exemplo, um instante para voltar à posição. */
const AFTER_DEMO_SECONDS = 6;

interface SessionPlayerProps {
  plan: SessionPlan;
  startAt: number;
  onExit: () => void;
}

interface Running {
  item: PlanItem;
  exercise: Exercise | null;
  block: Block;
  /** Segundos do bloco gastos antes deste trecho: leitura, exemplo. */
  used: number;
  budget: number;
}

const buildSong = (jam: Jam): { song: Omit<Song, 'cycles'>; bpm: number } => {
  const progression = findProgression(jam.progressionId)!;
  const style = findStyle(progression.style)!;
  const saved = load('backing-v1', parseBacking);
  const song = createSong({
    progression,
    pitch: progression.tonic,
    style,
    timbre: saved.timbre ?? style.timbre,
    cycles: null,
  });
  return { song, bpm: jam.bpm ?? style.bpm };
};

export function SessionPlayer({ plan, startAt, onExit }: SessionPlayerProps) {
  const [{ naming, labels, frets }] = useState(loadState);
  const [backing] = useState(() => load('backing-v1', parseBacking));
  const [clickVolume] = useState(() => load('metronomo-v1', parseMetronome).volume);
  const [index, setIndex] = useState(startAt);
  const [running, setRunning] = useState<Running | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [bpm, setBpm] = useState(0);
  const [finished, setFinished] = useState(false);
  /** Bloco de ouvido: quem conduz é o treino, não a banda. */
  const [ear, setEar] = useState<{ item: PlanItem; seconds: number } | null>(null);
  const [earLeft, setEarLeft] = useState(0);
  const isEar = ear !== null;
  const isJam = running?.item.jam != null;
  const volumes = useMemo<Volumes>(
    () => (isEar ? EAR_VOLUMES : isJam ? backing.volumes : { ...backing.volumes, metronomo: Math.max(20, clickVolume) }),
    [isEar, isJam, backing, clickVolume],
  );
  const band = useBand(volumes);

  const runningRef = useRef<Running | null>(null);
  /** Próxima velocidade: a banda lê daqui no último compasso da pausa. */
  const bpmRef = useRef(0);
  /** Resposta da pausa atual; só é gravada quando a pausa acaba, para dar tempo de corrigir. */
  const answerRef = useRef<{ run: number; bpm: number; rating: Rating } | null>(null);
  const closedRunRef = useRef(-1);
  /** Quanto os blocos já passaram do previsto; o seguinte compensa. */
  const driftRef = useRef(0);
  const savedRef = useRef(0);
  const elapsedRef = useRef(0);
  const ladderRef = useRef(new Map<number, { bpm: number; clean: boolean }>());
  const bestRef = useRef<Partial<Record<Skill, number>>>({});

  const changeBpm = (next: number): void => {
    bpmRef.current = next;
    setBpm(next);
  };

  const saveTime = useCallback(
    (elapsed: number): void => {
      const now = runningRef.current;
      const seconds = Math.round((elapsed - savedRef.current) * 10) / 10;
      if (!now || seconds < 1) return;
      savedRef.current = elapsed;
      record({
        type: 'tempo',
        session: plan.id,
        block: now.item.block,
        item: now.item.exercise ?? now.item.jam!.progressionId,
        seconds,
      });
    },
    [plan.id],
  );

  const closeAnswer = useCallback((): void => {
    const answer = answerRef.current;
    const exercise = runningRef.current?.exercise;
    answerRef.current = null;
    setRating(null);
    if (!answer || !exercise) return;
    closedRunRef.current = answer.run;
    if (plan.kind === 'diagnostico') return;
    record({ type: 'execucao', session: plan.id, exercise: exercise.id, bpm: answer.bpm, rating: answer.rating });
  }, [plan]);

  const saveAll = useCallback((): void => {
    closeAnswer();
    saveTime(elapsedRef.current);
  }, [closeAnswer, saveTime]);

  const play = (next: Running, kit?: typeof backing.kit, onEnd?: () => void): void => {
    runningRef.current = next;
    setRunning(next);
    answerRef.current = null;
    closedRunRef.current = -1;
    savedRef.current = 0;
    elapsedRef.current = 0;
    setRating(null);
    void band.start({
      source: next.block.source,
      bpm: next.block.bpm,
      sounds: next.block.sounds,
      kit,
      onEnd: () => {
        closeAnswer();
        saveTime(next.block.planned());
        onEnd?.();
      },
    });
  };

  const finish = (): void => {
    clearProgress();
    if (plan.kind === 'diagnostico') {
      const best = bestRef.current;
      if (Object.keys(best).length > 0) {
        record({
          type: 'diagnostico',
          session: plan.id,
          best: Object.fromEntries(SKILLS.map((skill) => [skill, best[skill] ?? null])) as Record<Skill, number | null>,
        });
      }
    }
    runningRef.current = null;
    setRunning(null);
    setEar(null);
    setFinished(true);
    window.scrollTo(0, 0);
  };

  /** Começa o item do zero ou, com `used`, continua dele depois de ler ou ouvir. */
  const begin = (at: number, { used = 0, prepare }: { used?: number; prepare?: number } = {}): void => {
    const item = plan.items[at];
    if (!item) {
      void band.start({
        source: (bar) => (bar === 0 ? closingBar() : null),
        bpm: 100,
        sounds: SIGNAL_SOUNDS,
      });
      return finish();
    }
    setIndex(at);
    saveProgress(plan, at);
    window.scrollTo(0, 0);
    const budget = budgetFor(item.seconds, driftRef.current) - used;
    setEar(null);
    if (item.block === 'ouvido') {
      band.stop();
      runningRef.current = null;
      setRunning(null);
      setEarLeft(budget);
      return setEar({ item, seconds: budget });
    }
    const onEnd = (): void => {
      driftRef.current += used + runningRef.current!.block.planned() - item.seconds;
      begin(at + 1);
    };

    if (item.jam) {
      const progression = findProgression(item.jam.progressionId)!;
      const { song, bpm: songBpm } = buildSong(item.jam);
      const block = new SongBlock({
        song,
        progression,
        bpm: songBpm,
        prepare: prepare ?? prepareSeconds(item.seconds, false),
        budget,
        sounds: songSounds({ ...song, cycles: null }),
      });
      changeBpm(songBpm);
      return play({ item, exercise: null, block, used, budget }, backing.kit, onEnd);
    }

    const exercise = findExercise(item.exercise!)!;
    const level = levelOf(exercise, currentRecords());
    const diagnosis = plan.kind === 'diagnostico';
    if (used === 0) {
      changeBpm(diagnosis ? DIAGNOSIS.tempos[0]! : exercise.rated ? level.bpm : exercise.bpm.start);
      ladderRef.current.clear();
    }
    const block = new ExerciseBlock({
      exercise,
      prepare: prepare ?? prepareSeconds(item.seconds, exercise.rated && level.runs === 0),
      bpm: () => bpmRef.current,
      next: (elapsed, seconds, runs) => {
        if (!diagnosis) return fits(budget, elapsed, seconds) ? bpmRef.current : null;
        const answers = ladderRef.current;
        let unanswered = 0;
        while (unanswered < runs && !answers.has(runs - 1 - unanswered)) unanswered++;
        const ladder = [...answers.entries()].sort(([a], [b]) => a - b).map(([, answer]) => answer);
        const next = nextDiagnosisTempo(bpmRef.current, ladder, unanswered);
        if (next !== null) changeBpm(next);
        return next;
      },
    });
    play({ item, exercise, block, used, budget }, undefined, onEnd);
  };

  // As funções acima leem só referências e o plano, que não muda durante a sessão.
  const beginRef = useRef(begin);
  beginRef.current = begin;
  const saveAllRef = useRef(saveAll);
  saveAllRef.current = saveAll;
  useEffect(() => {
    beginRef.current(startAt);
    const save = (): void => {
      if (document.visibilityState === 'hidden') saveAllRef.current();
    };
    const leave = (): void => saveAllRef.current();
    document.addEventListener('visibilitychange', save);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', save);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [startAt]);

  // Os sons das músicas ficam prontos durante o aquecimento.
  const preloaded = useRef(false);
  const { preload, status } = band;
  useEffect(() => {
    if (preloaded.current || status !== 'tocando') return;
    preloaded.current = true;
    const jams = plan.items.flatMap((item) => (item.jam ? [item.jam] : []));
    if (jams.length > 0) preload(jams.flatMap((jam) => songSounds({ ...buildSong(jam).song, cycles: null })), backing.kit);
  }, [status, preload, plan, backing.kit]);

  const block = running?.block ?? null;
  const place = band.place;
  const moment = block instanceof ExerciseBlock && place ? block.moment(place) : null;
  const elapsed = block && place ? block.elapsedAt(place) : 0;
  const preparing = !place || (block?.prepareLeft(place) ?? 0) > 0;
  elapsedRef.current = elapsed;

  useEffect(() => {
    if (elapsed - savedRef.current >= SAVE_EVERY_SECONDS) saveTime(elapsed);
  }, [elapsed, saveTime]);
  const pausedRun = moment?.phase === 'pausa' ? moment.run : null;
  useEffect(() => {
    if (pausedRun === null) closeAnswer();
  }, [pausedRun, closeAnswer]);

  if (finished) return <Summary plan={plan} onClose={onExit} />;
  if (ear) {
    return (
      <main className="play-page session" data-block="ouvido">
        <BlockHead name={BLOCK_NAMES.ouvido} index={index} total={plan.items.length} left={earLeft} />
        <EarTrainer
          key={index}
          session={plan.id}
          band={band}
          naming={naming}
          seconds={ear.seconds}
          related={relatedTo(plan.unit)}
          automatic
          onLeft={setEarLeft}
          onEnd={(elapsed) => {
            driftRef.current += elapsed - ear.item.seconds;
            begin(index + 1);
          }}
        />
        <div className="session-controls session-controls-two">
          <button type="button" onClick={() => begin(index + 1)}>
            Pular
          </button>
          <button
            type="button"
            onClick={() => {
              band.stop();
              finish();
            }}
          >
            Encerrar
          </button>
        </div>
      </main>
    );
  }
  if (!running || !block) return <main className="play-page session" />;
  const { item, exercise } = running;

  const answer = (next: Rating): void => {
    if (!moment || !exercise || !(block instanceof ExerciseBlock) || moment.run === closedRunRef.current) return;
    const played = block.runBpm(moment.run);
    answerRef.current = { run: moment.run, bpm: played, rating: next };
    setRating(next);
    if (plan.kind === 'diagnostico') {
      const clean = next === 'limpa';
      ladderRef.current.set(moment.run, { bpm: played, clean });
      const best = Math.max(0, ...[...ladderRef.current.values()].filter((run) => run.clean).map((run) => run.bpm));
      if (best > 0) bestRef.current[exercise.skill!] = best;
      else delete bestRef.current[exercise.skill!];
      return;
    }
    const draft = { type: 'execucao', id: 'rascunho', at: Date.now(), session: plan.id, exercise: exercise.id, bpm: played, rating: next } as const;
    changeBpm(levelOf(exercise, [...currentRecords(), draft]).bpm);
  };

  const leavePart = (go: () => void): void => {
    saveAll();
    go();
  };
  const startNow = (): void =>
    leavePart(() => begin(index, { used: running.used + elapsed, prepare: 0 }));
  const listen = (): void => {
    const demo = new DemoBlock(exercise!, bpmRef.current);
    const used = running.used + elapsed;
    leavePart(() =>
      play({ ...running, block: demo, used }, undefined, () =>
        beginRef.current(index, { used: used + demo.planned(), prepare: AFTER_DEMO_SECONDS }),
      ),
    );
  };

  const jam = item.jam;
  const progression = jam && findProgression(jam.progressionId)!;
  const title = exercise ? exercise.name : jam!.mode === 'base' ? 'Acompanhar a banda' : 'Improvisar com a banda';
  const isDemo = block instanceof DemoBlock;
  const total = running.used + Math.max(running.budget, block instanceof SongBlock ? block.planned() : 0);
  const remaining = Math.max(0, total - running.used - elapsed);
  const prepareLeft = place ? Math.ceil(block.prepareLeft(place)) : null;
  const showSheet = preparing || isDemo;

  return (
    <main className={`play-page session ${showSheet ? '' : 'session-playing'}`} data-block={item.block}>
      <BlockHead name={BLOCK_NAMES[item.block]} index={index} total={plan.items.length} left={remaining} />

      {showSheet ? (
        <>
          <h1>{title}</h1>
          <p className="session-status" data-testid="fase">
            {isDemo ? 'Ouvindo o exemplo' : prepareLeft === null ? 'Preparando os sons' : `Começa em ${prepareLeft} s`}
          </p>
          {isDemo ? (
            <button type="button" className="primary main-action" onClick={startNow}>
              Tocar agora
            </button>
          ) : (
            <div className={exercise ? 'session-go' : 'session-go session-go-single'}>
              <button type="button" className="primary" disabled={!place} onClick={startNow}>
                Tocar agora
              </button>
              {exercise && (
                <button type="button" disabled={!place} onClick={listen}>
                  Ouvir
                </button>
              )}
            </div>
          )}
          {exercise && plan.kind !== 'diagnostico' && (
            <div className="session-bpm" role="group" aria-label="Velocidade">
              <button type="button" aria-label="Menos 4 BPM" disabled={isDemo} onClick={() => changeBpm(clampBpm(bpm - 4))}>
                −4
              </button>
              <p>
                <strong data-testid="bpm">{bpm}</strong> BPM
              </p>
              <button type="button" aria-label="Mais 4 BPM" disabled={isDemo} onClick={() => changeBpm(clampBpm(bpm + 4))}>
                +4
              </button>
            </div>
          )}
          {plan.kind === 'diagnostico' && (
            <p className="hint">
              A velocidade sobe a cada execução limpa. Ao errar, o teste termina. Responda com honestidade: isso define o seu
              BPM inicial.
            </p>
          )}
          {exercise ? (
            <ExerciseSheet exercise={exercise} naming={naming} />
          ) : (
            <JamSheet jam={jam!} naming={naming} name={progressionName(progression!, progression!.tonic, naming)} />
          )}
        </>
      ) : exercise && moment ? (
        <ExerciseNow
          exercise={exercise}
          moment={moment}
          bpm={block instanceof ExerciseBlock && moment.phase === 'pausa' ? bpm : Math.round(moment.bpm)}
          last={moment.phase === 'pausa' && moment.index > 0 && block instanceof ExerciseBlock && !block.hasNext}
          naming={naming}
          rating={rating}
          onRate={answer}
        />
      ) : block instanceof SongBlock && place ? (
        <JamNow block={block} place={block.place(place)} jam={jam!} naming={naming} labels={labels} frets={frets} />
      ) : null}

      <div className="session-controls">
        {band.status === 'pausado' ? (
          <button type="button" className="primary" onClick={() => void band.resume()}>
            Continuar
          </button>
        ) : (
          <button type="button" disabled={band.status !== 'tocando'} onClick={() => void band.pause()}>
            Pausar
          </button>
        )}
        <button type="button" onClick={() => leavePart(() => begin(index))}>
          Repetir
        </button>
        <button type="button" onClick={() => leavePart(() => begin(index + 1))}>
          Pular
        </button>
        <button
          type="button"
          onClick={() =>
            leavePart(() => {
              band.stop();
              finish();
            })
          }
        >
          Encerrar
        </button>
      </div>
      {band.error && (
        <p className="error" role="alert">
          {band.error} Depois, toque em Repetir.
        </p>
      )}
      {band.fellBack && <p role="status">Os sons gravados não carregaram. Tocando com os sintetizados.</p>}
    </main>
  );
}

function BlockHead({ name, index, total, left }: { name: string; index: number; total: number; left: number }) {
  return (
    <header className="session-head">
      <p>
        <strong>{name}</strong>{' '}
        {total > 1 && (
          <span>
            {index + 1} de {total}
          </span>
        )}
      </p>
      <p className="session-clock" aria-label="Tempo que falta neste bloco" data-testid="resta">
        {clock(left)}
      </p>
    </header>
  );
}

interface ExerciseNowProps {
  exercise: Exercise;
  moment: Moment;
  bpm: number;
  /** Última pausa do bloco. */
  last: boolean;
  naming: NoteNaming;
  rating: Rating | null;
  onRate: (rating: Rating) => void;
}

function ExerciseNow({ exercise, moment, bpm, last, naming, rating, onRate }: ExerciseNowProps) {
  const { phase, run, index, beat } = moment;
  const { score, voicings } = exercise;
  const bar = phase === 'tocar' ? index : 0;
  const now = phase === 'tocar' ? index * BEATS + beat : null;
  const pause = phase === 'pausa';
  const status =
    phase === 'contagem' ? 'Contagem' : pause ? (last ? 'Fim do bloco' : index > 0 ? 'Prepare-se' : 'Pausa') : exercise.rated ? `Execução ${run + 1}` : 'Sem parar';
  return (
    <>
      <div className="session-now">
        <p className="session-status" data-testid="fase">
          {status}
        </p>
        <p className="session-tempo">
          <strong data-testid="bpm">{bpm}</strong> BPM
        </p>
      </div>
      <Pulse beat={pause && (index === 0 || last) ? undefined : beat} />
      {pause ? (
        <section className="ratings" aria-label="Como foi?">
          <h2>Como foi a execução {run + 1}?</h2>
          {RATINGS.map((item) => (
            <button key={item} type="button" className={`rating rating-${item}`} aria-pressed={rating === item} onClick={() => onRate(item)}>
              {RATING_NAMES[item]}
            </button>
          ))}
        </section>
      ) : voicings ? (
        <section className="chord-row chord-row-now" aria-label="Acorde atual e próximo">
          <ChordBox voicing={voicings[bar]!} naming={naming} current />
          <ChordBox voicing={voicings[(bar + 1) % voicings.length]!} naming={naming} />
        </section>
      ) : (
        <section className="tab-rows" aria-label="Tablatura">
          <Tab score={score} from={bar} bars={1} now={now} label={`Compasso ${bar + 1}`} />
          {score.bars > 1 && (
            <div className="tab-next">
              <Tab score={score} from={(bar + 1) % score.bars} bars={1} label={`Próximo: compasso ${((bar + 1) % score.bars) + 1}`} />
            </div>
          )}
        </section>
      )}
    </>
  );
}

function jamVoicings(jam: Jam) {
  const progression = findProgression(jam.progressionId)!;
  const chords = progressionChords(progression, progression.tonic);
  return chords.map((chord) => (jam.shapes === 'power' ? powerVoicing(chord) : openVoicing(chord)!));
}

function JamSheet({ jam, name, naming }: { jam: Jam; name: string; naming: NoteNaming }) {
  const progression = findProgression(jam.progressionId)!;
  const voicings = jam.mode === 'base' ? jamVoicings(jam) : null;
  const shapes = voicings && [...new Map(voicings.map((voicing) => [tonalityName(voicing.chord), voicing])).values()];
  return (
    <div className="sheet">
      <p className="sheet-goal">{jam.tip}</p>
      <p className="hint">{name}</p>
      <ol className="chart" aria-label="Acordes, um por compasso">
        {progressionChords(progression, progression.tonic).map((chord, index) => (
          <li key={index}>{tonalityName(chord, naming)}</li>
        ))}
      </ol>
      {shapes && (
        <div className="chord-row">
          {shapes.map((voicing, index) => (
            <ChordBox key={index} voicing={voicing} naming={naming} />
          ))}
        </div>
      )}
    </div>
  );
}

interface JamNowProps {
  block: SongBlock;
  place: ReturnType<SongBlock['place']>;
  jam: Jam;
  naming: NoteNaming;
  labels: ReturnType<typeof loadState>['labels'];
  frets: number;
}

function JamNow({ block, place, jam, naming, labels, frets }: JamNowProps) {
  const { chords } = block.song;
  const progression = findProgression(jam.progressionId)!;
  const chord = place?.chord ?? 0;
  const voicings = useMemo(() => (jam.mode === 'base' ? jamVoicings(jam) : null), [jam]);
  return (
    <>
      <ChordNow chords={chords} place={place} naming={naming} waiting={null} />
      {voicings ? (
        <section className="chord-row chord-row-now" aria-label="Acorde atual e próximo">
          <ChordBox voicing={voicings[chord]!} naming={naming} current />
          <ChordBox voicing={voicings[place?.next?.chord ?? 0]!} naming={naming} />
        </section>
      ) : (
        <ScaleBoard
          root={progressionRoot(progression, progression.tonic)}
          scaleId={jam.scaleId}
          positionNumber={jam.position}
          chord={chords[chord]!}
          frets={frets}
          labels={labels}
          naming={naming}
        />
      )}
    </>
  );
}
