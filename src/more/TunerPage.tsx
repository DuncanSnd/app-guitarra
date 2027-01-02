import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AudioEngine, describeInputError, listDevices } from '../audio/engine';
import { hiddenInputs, INPUT_KINDS, KIND_NAMES, kindOf, pickInput, realInputs, type InputChoice, type InputDevice, type InputKind } from '../audio/inputs';
import { renderNote } from '../audio/instruments';
import { adviceFor, clampReference, findTuning, readTuning, REFERENCE, shadeFor, targetFrequency, Tuner, TUNINGS } from '../audio/tuner';
import { loadState } from '../explorer/state';
import { noteName, plainNote } from '../theory/notes';
import { useWakeLock } from '../ui/useWakeLock';
import { loadTunerState, saveTunerState, type TunerState } from './tunerState';

const ADVICE = { afinada: 'Afinada', apertar: 'Aperte', afrouxar: 'Afrouxe' } as const;
/** A última leitura fica na tela por um instante depois que a corda para de soar. */
const HOLD_MS = 1500;
const REFERENCE_MS = 2200;
/** O som do app volta pelo cabo até 0,33 s depois de sair. */
const RETURN_MS = 400;
const NEEDLE_LIMIT = 50;
/** Faixa do medidor de sinal, em dBFS. */
const LEVEL = { min: -70, max: -10 } as const;

const MISSING = {
  microfone: 'Não encontrei o microfone do aparelho.',
  cabo: 'Não encontrei nenhuma entrada por cabo. Confira o cabo e se o aparelho está ligado, e toque em Cabo de novo.',
  bluetooth:
    'Não encontrei nenhum microfone Bluetooth. O MINI-X só recebe som por Bluetooth, não envia a guitarra: com ele, use o cabo ou o microfone.',
} as const;
const HINTS = {
  microfone: 'Deixe o aparelho a até 20 cm das cordas, sem banda tocando.',
  cabo: 'Para conferir, fale perto do aparelho sem tocar a guitarra: pelo cabo, o sinal não se mexe.',
  bluetooth: 'O Bluetooth comprime o som do microfone. Se a leitura falhar ou oscilar, use o cabo ou o microfone.',
} as const;

const decimal = (value: number): string => value.toFixed(1).replace('.', ',');

function Arrow({ up, on }: { up: boolean; on: boolean }) {
  return (
    <svg className="tuner-arrow" data-testid={up ? 'seta-subir' : 'seta-descer'} data-on={on} viewBox="0 0 40 56" aria-hidden="true">
      <path d="M20 3 38 26H27V53H13V26H2Z" transform={up ? undefined : 'rotate(180 20 28)'} />
    </svg>
  );
}

export function TunerPage() {
  const [{ naming }] = useState(loadState);
  const [state, setState] = useState(loadTunerState);
  const [locked, setLocked] = useState<number | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frequency, setFrequency] = useState<number | null>(null);
  const [devices, setDevices] = useState<InputDevice[]>([]);
  const [active, setActive] = useState<{ label: string; kind: InputKind | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const engineRef = useRef<Promise<AudioEngine> | null>(null);
  const soundRef = useRef<{ stop: () => void } | null>(null);
  const levelRef = useRef<HTMLElement>(null);
  const muteUntilRef = useRef(0);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  useWakeLock(on);

  const refresh = async (): Promise<InputDevice[]> => {
    // Sem permissão, os nomes vêm vazios e não dizem nada.
    const inputs = (await listDevices()).inputs.filter(({ label }) => label !== '');
    setDevices(inputs);
    return inputs;
  };
  useEffect(() => {
    const update = (): void => void refresh().catch(() => {});
    update();
    navigator.mediaDevices?.addEventListener('devicechange', update);
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', update);
      void engineRef.current?.then((engine) => engine.dispose()).catch(() => {});
      engineRef.current = null;
    };
  }, []);

  const change = (part: Partial<TunerState>): void => {
    const next = { ...state, ...part };
    setState(next);
    saveTunerState(next);
  };

  const tuning = findTuning(state.tuningId);
  const { reference } = state;
  const nameOf = (midi: number): string => noteName(plainNote(midi, tuning.flats), naming);

  const getEngine = (): Promise<AudioEngine> => {
    engineRef.current ??= AudioEngine.create().catch((reason: unknown) => {
      engineRef.current = null;
      throw reason;
    });
    return engineRef.current;
  };

  const listen = async (choice: InputChoice): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      const engine = await getEngine();
      const first = !engine.hasInput;
      let list = await refresh();
      let info = null;
      // A lista de entradas só tem nomes depois da permissão.
      if (list.length === 0) {
        info = await engine.openInput();
        list = await refresh();
      }
      let picked = pickInput(choice, list);
      if (!picked.found) {
        setError(MISSING[picked.kind ?? 'microfone']);
        if (!first) return;
        // Ao ligar, segue com o que houver; a tela mostra qual entrada está em uso.
        picked = pickInput({ kind: null, deviceId: null }, list);
      }
      const deviceId = picked.found ? picked.deviceId : undefined;
      if (!info || (deviceId && info.deviceId !== deviceId)) info = await engine.openInput(deviceId);
      if (info.differentFromRequested) setError('O navegador abriu uma entrada diferente da escolhida. Confira o nome abaixo.');
      setActive({ label: info.label, kind: kindOf(info.label) ?? picked.kind });
      setFrequency(null);
      setOn(true);
      if (!first) return;
      engine.onInputEnded = () => {
        setOn(false);
        setActive(null);
        setError('A entrada de áudio foi desligada.');
      };
      const tuner = new Tuner();
      let heardAt = 0;
      unsubscribeRef.current?.();
      unsubscribeRef.current = engine.onFrame((frame) => {
        const now = performance.now();
        const db = 20 * Math.log10(Math.max(...frame.rms, 1e-9));
        const level = Math.min(1, Math.max(0, (db - LEVEL.min) / (LEVEL.max - LEVEL.min)));
        levelRef.current?.style.setProperty('transform', `scaleX(${level.toFixed(3)})`);
        // A nota de referência também chega ao microfone: não serve como leitura.
        const next = tuner.push(now < muteUntilRef.current ? null : frame.pitch);
        if (next) {
          heardAt = now;
          setFrequency(next);
        } else if (now - heardAt > HOLD_MS) {
          setFrequency(null);
        }
      });
    } catch (reason) {
      setError(describeInputError(reason));
      const engine = await engineRef.current?.catch(() => null);
      if (!engine?.hasInput) {
        setOn(false);
        setActive(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseInput = (input: InputChoice): void => {
    change({ input });
    if (on) void listen(input);
  };

  const play = async (midi: number): Promise<void> => {
    try {
      const engine = await getEngine();
      soundRef.current?.stop();
      muteUntilRef.current = performance.now() + REFERENCE_MS + RETURN_MS;
      setFrequency(null);
      const { sampleRate } = engine.context;
      // Gerado para outra taxa, o som sai deslocado exatamente para a referência escolhida.
      const samples = renderNote('guitarra', midi, (sampleRate * REFERENCE.standard) / reference);
      soundRef.current = await engine.play([samples.slice(0, (REFERENCE_MS / 1000) * sampleRate)]);
    } catch {
      setError('Não consegui tocar a nota de referência.');
    }
  };

  const reading = frequency === null ? null : readTuning(frequency, { tuning, reference, locked });
  const midi = reading?.midi ?? null;
  const cents = Math.round(reading?.cents ?? 0);
  const advice = reading && midi !== null ? adviceFor(reading.cents) : null;
  const needle = Math.max(-NEEDLE_LIMIT, Math.min(NEEDLE_LIMIT, cents));
  const shade = reading && midi !== null ? shadeFor(reading.cents) : null;
  const string = reading?.string ?? locked;
  const shown = midi ?? (locked === null ? null : tuning.strings[locked]!);

  const used = active?.kind ?? null;
  const selected = on ? used : state.input.kind;
  const hidden = hiddenInputs(devices);

  return (
    <main
      className="play-page tuner"
      data-shade={shade ? 'sim' : undefined}
      style={shade ? ({ '--tuner-ground': shade.ground, '--tuner-accent': shade.accent } as CSSProperties) : undefined}
    >
      <h1>Afinador</h1>
      {on ? (
        <section className="tuner-reading" data-advice={advice ?? 'nada'} aria-live="off">
          <div className="tuner-main">
            <Arrow up on={advice === 'apertar'} />
            <p className="tuner-note" data-testid="corda">
              {shown === null ? '–' : nameOf(shown)}
            </p>
            <Arrow up={false} on={advice === 'afrouxar'} />
          </div>
          <p className="tuner-advice" data-testid="ajuste">
            {advice
              ? `${ADVICE[advice]}${advice === 'afinada' ? '' : ` (${cents > 0 ? '+' : ''}${cents} cents)`}`
              : reading
                ? locked === null
                  ? 'Não parece uma corda solta'
                  : `Longe da ${6 - locked}ª corda`
                : locked === null
                  ? 'Toque uma corda'
                  : `Toque a ${6 - locked}ª corda`}
          </p>
          <div className="tuner-scale" aria-hidden="true">
            <i className="tuner-center" />
            {midi !== null && <i className="tuner-needle" style={{ left: `${50 + needle}%` }} />}
          </div>
          <p className="tuner-detail" data-testid="medida">
            {reading
              ? `${decimal(reading.frequency)} Hz${midi === null ? '' : `, alvo ${decimal(targetFrequency(midi, reference))} Hz`}`
              : '\u00a0'}
          </p>
        </section>
      ) : (
        <button type="button" className="primary main-action" disabled={busy} onClick={() => void listen(state.input)}>
          Ligar o afinador
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {tuning.strings.length > 0 && (
        <section aria-label="Cordas">
          <div className="tuner-strings">
            {tuning.strings.map((target, index) => (
              <button
                key={target}
                type="button"
                aria-label={`${6 - index}ª corda, ${nameOf(target)}`}
                aria-pressed={locked === index}
                aria-current={string === index ? 'true' : undefined}
                onClick={() => {
                  setLocked(index);
                  void play(target);
                }}
              >
                <b>{nameOf(target)}</b>
                <span>{6 - index}ª</span>
              </button>
            ))}
          </div>
          {locked === null ? (
            <p className="hint">Toque em uma corda para ouvir a nota e afinar só ela. Ajuda a mudar de afinação.</p>
          ) : (
            <button type="button" onClick={() => setLocked(null)}>
              Detectar a corda sozinho
            </button>
          )}
        </section>
      )}

      <section aria-label="Entrada" className="tuner-input">
        <div className="choice" role="group" aria-label="Entrada do som">
          <span>Entrada do som</span>
          <div className="segments" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {INPUT_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={busy}
                aria-pressed={selected === kind}
                onClick={() => chooseInput({ kind, deviceId: null })}
              >
                {KIND_NAMES[kind]}
              </button>
            ))}
          </div>
        </div>
        {hidden.length > 0 && (
          <label className="field">
            <span>Outras entradas</span>
            <select
              value={hidden.some(({ deviceId }) => deviceId === state.input.deviceId) ? state.input.deviceId! : ''}
              onChange={(event) => {
                const device = realInputs(devices).find(({ deviceId }) => deviceId === event.target.value);
                if (device) chooseInput({ kind: kindOf(device.label), deviceId: device.deviceId });
              }}
            >
              <option value="">Escolher pelo nome</option>
              {hidden.map(({ deviceId, label }) => (
                <option key={deviceId} value={deviceId}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {on && active && (
          <>
            <p className="tuner-signal">
              <span data-testid="entrada">Em uso: {active.label}</span>
              <span className="tuner-level" role="img" aria-label="Sinal da entrada">
                <i ref={levelRef} />
              </span>
            </p>
            {used && <p className="hint">{HINTS[used]}</p>}
          </>
        )}
      </section>

      <label className="field">
        <span>Afinação</span>
        <select
          value={tuning.id}
          onChange={(event) => {
            setLocked(null);
            change({ tuningId: event.target.value });
          }}
        >
          {TUNINGS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
              {item.strings.length > 0 &&
                `: ${item.strings.map((midi) => noteName(plainNote(midi, item.flats), naming)).join(' ')}`}
            </option>
          ))}
        </select>
      </label>
      {tuning.tighter && (
        <p className="hint">Algumas cordas ficam mais esticadas que o normal. Suba aos poucos, principalmente no violão.</p>
      )}

      <div className="choice" role="group" aria-label="Referência">
        <span>Referência do Lá (A4)</span>
        <div className="tuner-reference">
          <button type="button" aria-label="Menos 1 Hz" disabled={reference <= REFERENCE.min} onClick={() => change({ reference: reference - 1 })}>
            −
          </button>
          <output data-testid="referencia">{reference} Hz</output>
          <button type="button" aria-label="Mais 1 Hz" disabled={reference >= REFERENCE.max} onClick={() => change({ reference: reference + 1 })}>
            +
          </button>
        </div>
        <input
          type="range"
          aria-label="Referência em Hz"
          min={REFERENCE.min}
          max={REFERENCE.max}
          value={reference}
          onChange={(event) => change({ reference: clampReference(Number(event.target.value)) })}
        />
        {reference !== REFERENCE.standard && (
          <button type="button" onClick={() => change({ reference: REFERENCE.standard })}>
            Voltar a 440 Hz
          </button>
        )}
      </div>
      {(reference !== REFERENCE.standard || (tuning.id !== 'padrao' && tuning.strings.length > 0)) && (
        <p className="hint">Vale só para o afinador: o braço, os exercícios e as músicas continuam na afinação padrão, em 440 Hz.</p>
      )}
    </main>
  );
}
