import { useEffect, useMemo, useRef, useState } from 'react';
import type { Volumes } from '../music/events';
import {
  defaultAccents,
  metronomeBar,
  NEXT_ACCENT,
  SUBDIVISION_NAMES,
  type Subdivision,
} from '../music/metronome';
import { Slider } from '../ui/controls';
import { BpmControl } from './BpmControl';
import { load, parseMetronome, store, type MetronomeState } from './settings';
import { useBand } from './useBand';

const KEY = 'metronomo-v1';

export function MetronomePage() {
  const [state, setState] = useState<MetronomeState>(() => load(KEY, parseMetronome));
  const volumes: Volumes = useMemo(
    () => ({ bateria: 0, baixo: 0, harmonia: 0, metronomo: state.volume }),
    [state.volume],
  );
  const band = useBand(volumes);
  // O compasso seguinte já sai com o que estiver escolhido na tela.
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => store(KEY, state), [state]);

  const change = (next: Partial<MetronomeState>): void => setState((current) => ({ ...current, ...next }));
  const running = band.status !== 'parado';

  const toggle = (): void => {
    if (running) return band.stop();
    void band.start({
      source: () => metronomeBar(stateRef.current),
      bpm: state.bpm,
      sounds: ['clique-forte', 'clique', 'clique-fraco'],
    });
  };

  return (
    <main className="play-page">
      <h1>Metrônomo</h1>
      <div className="beats" role="group" aria-label="Acento de cada tempo">
        {state.accents.map((accent, index) => (
          <button
            key={index}
            type="button"
            className={`beat beat-${accent}`}
            data-now={band.status === 'tocando' && band.place?.beat === index}
            aria-label={`Tempo ${index + 1}: ${accent}`}
            onClick={() =>
              change({ accents: state.accents.map((item, at) => (at === index ? NEXT_ACCENT[item] : item)) })
            }
          >
            {index + 1}
          </button>
        ))}
      </div>
      <p className="hint">Toque em um tempo para mudar: forte, normal ou mudo.</p>

      <BpmControl
        bpm={state.bpm}
        onChange={(bpm) => {
          change({ bpm });
          band.setBpm(bpm);
        }}
      />

      {band.status === 'pausado' ? (
        <button type="button" className="primary main-action" onClick={() => void band.resume()}>
          Continuar
        </button>
      ) : (
        <button type="button" className="primary main-action" onClick={toggle}>
          {running ? 'Parar' : 'Começar'}
        </button>
      )}
      {band.error && (
        <p className="error" role="alert">
          {band.error}
        </p>
      )}

      <label className="field">
        Tempos por compasso
        <select
          value={state.accents.length}
          onChange={(event) => change({ accents: defaultAccents(Number(event.target.value)) })}
        >
          {[1, 2, 3, 4, 5, 6, 7].map((beats) => (
            <option key={beats}>{beats}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Subdivisão
        <select
          value={state.subdivision}
          onChange={(event) => change({ subdivision: event.target.value as Subdivision })}
        >
          {Object.entries(SUBDIVISION_NAMES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <Slider label="Volume" min={0} max={100} value={state.volume} onChange={(volume) => change({ volume })} />
    </main>
  );
}
