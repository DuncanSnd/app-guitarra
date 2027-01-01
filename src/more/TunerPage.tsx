import { useEffect, useRef, useState } from 'react';
import { AudioEngine, describeInputError } from '../audio/engine';
import { renderNote } from '../audio/instruments';
import { STANDARD_TUNING } from '../audio/note';
import { adviceFor, Tuner, type TunerReading } from '../audio/tuner';
import { loadState } from '../explorer/state';
import { noteName, plainNote } from '../theory/notes';
import { useWakeLock } from '../ui/useWakeLock';

const ADVICE = { afinada: 'Afinada', apertar: 'Aperte', afrouxar: 'Afrouxe' } as const;
/** A última leitura fica na tela por um instante depois que a corda para de soar. */
const HOLD_MS = 1500;
const REFERENCE_MS = 2200;
const NEEDLE_LIMIT = 50;

export function TunerPage() {
  const [{ naming }] = useState(loadState);
  const [on, setOn] = useState(false);
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [input, setInput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const engineRef = useRef<Promise<AudioEngine> | null>(null);
  const soundRef = useRef<{ stop: () => void } | null>(null);
  const muteUntilRef = useRef(0);
  useWakeLock(on);

  const close = (): void => {
    void engineRef.current?.then((engine) => engine.dispose()).catch(() => {});
    engineRef.current = null;
  };
  useEffect(() => close, []);

  const nameOf = (midi: number): string => noteName(plainNote(midi, false), naming);

  const listen = async (): Promise<void> => {
    setError(null);
    try {
      engineRef.current ??= AudioEngine.create();
      const engine = await engineRef.current;
      const info = await engine.openInput();
      setInput(info.label);
      setOn(true);
      engine.onInputEnded = () => {
        setOn(false);
        setError('A entrada de áudio foi desligada.');
      };
      const tuner = new Tuner();
      let heardAt = 0;
      engine.onFrame((frame) => {
        const now = performance.now();
        // A nota de referência também chega ao microfone: não serve como leitura.
        const next = now < muteUntilRef.current ? null : tuner.push(frame.pitch);
        if (next) {
          heardAt = now;
          setReading(next);
        } else if (now - heardAt > HOLD_MS) {
          setReading(null);
        }
      });
    } catch (reason) {
      setError(describeInputError(reason));
    }
  };

  const reference = async (midi: number): Promise<void> => {
    try {
      engineRef.current ??= AudioEngine.create();
      const engine = await engineRef.current;
      soundRef.current?.stop();
      muteUntilRef.current = performance.now() + REFERENCE_MS;
      const samples = renderNote('guitarra', midi, engine.context.sampleRate).slice(0, (REFERENCE_MS / 1000) * engine.context.sampleRate);
      soundRef.current = await engine.play([samples]);
    } catch {
      engineRef.current = null;
      setError('Não consegui tocar a nota de referência.');
    }
  };

  const string = reading?.string ?? null;
  const cents = Math.round(reading?.cents ?? 0);
  const advice = reading && string !== null ? adviceFor(reading.cents) : null;
  const needle = Math.max(-NEEDLE_LIMIT, Math.min(NEEDLE_LIMIT, cents));

  return (
    <main className="play-page tuner">
      <h1>Afinador</h1>
      {on ? (
        <section className="tuner-reading" data-advice={advice ?? 'nada'} aria-live="off">
          <p className="tuner-note" data-testid="corda">
            {string === null ? '–' : nameOf(STANDARD_TUNING[string]!)}
          </p>
          <p className="tuner-advice" data-testid="ajuste">
            {advice
              ? `${ADVICE[advice]}${advice === 'afinada' ? '' : ` (${cents > 0 ? '+' : ''}${cents} cents)`}`
              : reading
                ? 'Não parece uma corda solta'
                : 'Toque uma corda'}
          </p>
          <div className="tuner-scale" aria-hidden="true">
            <i className="tuner-center" />
            {string !== null && <i className="tuner-needle" style={{ left: `${50 + needle}%` }} />}
          </div>
          <p className="tuner-sides" aria-hidden="true">
            <span>◀ grave</span>
            <span>aguda ▶</span>
          </p>
          <p className="hint">Entrada: {input}</p>
        </section>
      ) : (
        <>
          <button type="button" className="primary main-action" onClick={() => void listen()}>
            Ligar o afinador
          </button>
          <p className="hint">
            Usa o microfone do celular. Deixe-o a até 20 cm das cordas, sem banda tocando. Se preferir, afine de ouvido pelas notas
            abaixo.
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section aria-label="Notas de referência">
        <h2>Ouvir a nota de cada corda</h2>
        <div className="tuner-strings">
          {STANDARD_TUNING.map((midi, index) => (
            <button key={midi} type="button" aria-current={string === index ? 'true' : undefined} onClick={() => void reference(midi)}>
              <b>{nameOf(midi)}</b>
              <span>{6 - index}ª</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
