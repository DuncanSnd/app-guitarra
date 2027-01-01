import { useEffect, useMemo, useState } from 'react';
import { HARMONY_TIMBRES, TIMBRES } from '../audio/instruments';
import type { Kit } from '../audio/recordings';
import { loadState } from '../explorer/state';
import { Legend } from '../fretboard/Legend';
import { createSong, cyclesFor, secondsPerCycle, songBar, songPlace, songSounds, type Song } from '../music/arrange';
import { TRACK_NAMES, TRACKS, type TimbreId } from '../music/events';
import { findProgression, progressionChords, progressionName, progressionRoot, PROGRESSIONS } from '../music/progressions';
import { findStyle, STYLES } from '../music/styles';
import { findPattern, tonalityName } from '../theory/catalog';
import { noteName } from '../theory/notes';
import { capitalize, Slider, Tonics } from '../ui/controls';
import { BpmControl } from './BpmControl';
import { ChordNow, ScaleBoard } from './JamView';
import { load, MINUTES, parseBacking, store, type BackingState } from './settings';
import { useBand } from './useBand';

const KEY = 'backing-v1';

const clock = (seconds: number): string => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function BackingPage() {
  const [state, setState] = useState<BackingState>(() => load(KEY, parseBacking));
  // Nomes, rótulos e número de casas seguem o que foi escolhido no braço.
  const [{ naming, labels, frets }] = useState(loadState);
  const [song, setSong] = useState<Song | null>(null);
  const band = useBand(state.volumes);

  useEffect(() => store(KEY, state), [state]);
  const change = (next: Partial<BackingState>): void => setState((current) => ({ ...current, ...next }));

  const progression = findProgression(state.progressionId)!;
  const style = findStyle(state.styleId)!;
  const root = useMemo(() => progressionRoot(progression, state.pitch), [progression, state.pitch]);
  const chords = useMemo(() => progressionChords(progression, state.pitch), [progression, state.pitch]);
  const cycles = state.minutes === 0 ? null : cyclesFor(progression, state.bpm, state.minutes);

  const start = (): void => {
    const next = createSong({
      progression,
      pitch: state.pitch,
      style,
      timbre: state.timbre ?? style.timbre,
      cycles,
    });
    setSong(next);
    window.scrollTo(0, 0);
    void band.start({
      source: (bar) => songBar(next, bar),
      bpm: state.bpm,
      sounds: songSounds(next),
      kit: state.kit,
    });
  };

  const playing = band.status !== 'parado' && song !== null;
  const place = playing && band.place ? songPlace(song, band.place) : null;
  const chord = chords[place?.chord ?? 0]!;

  const board = (
    <ScaleBoard
      root={root}
      scaleId={state.scaleId}
      positionNumber={state.position}
      chord={chord}
      frets={frets}
      labels={labels}
      naming={naming}
      onPosition={(position) => change({ position })}
    />
  );

  const mixer = (
    <div className="mixer">
      {TRACKS.map((track) => (
        <Slider
          key={track}
          label={TRACK_NAMES[track]}
          min={0}
          max={100}
          value={state.volumes[track]}
          onChange={(volume) => change({ volumes: { ...state.volumes, [track]: volume } })}
        />
      ))}
    </div>
  );

  if (playing) {
    return (
      <main className="play-page playing">
        <ChordNow
          chords={chords}
          place={place}
          naming={naming}
          waiting={band.status === 'preparando' ? 'Preparando os sons' : null}
        />
        {board}
        <div className="transport">
          {band.status === 'pausado' ? (
            <button type="button" className="primary" onClick={() => void band.resume()}>
              Continuar
            </button>
          ) : (
            <button type="button" disabled={band.status !== 'tocando'} onClick={() => void band.pause()}>
              Pausar
            </button>
          )}
          <button type="button" onClick={band.stop}>
            Parar
          </button>
        </div>
        {band.error && (
          <p className="error" role="alert">
            {band.error}
          </p>
        )}
        {band.fellBack && <p role="status">Os sons gravados não carregaram. Tocando com os sintetizados.</p>}
        <details>
          <summary>Volumes e legenda</summary>
          {mixer}
          <Legend chordName={tonalityName(chord, naming)} isScale />
        </details>
      </main>
    );
  }

  return (
    <main className="play-page">
      <header>
        <h1>{progressionName(progression, state.pitch, naming)}</h1>
        <p>
          {style.name}, {state.bpm} BPM,{' '}
          <span data-testid="duracao">
            {cycles === null
              ? 'sem fim'
              : `${clock(cycles * secondsPerCycle(progression, state.bpm))} (${cycles} ${cycles === 1 ? 'volta' : 'voltas'})`}
          </span>
        </p>
      </header>
      <button type="button" className="primary main-action" onClick={start}>
        Começar
      </button>
      {band.error && (
        <p className="error" role="alert">
          {band.error}
        </p>
      )}

      <ol className="chart" aria-label="Acordes, um por compasso">
        {chords.map((item, index) => (
          <li key={index}>{tonalityName(item, naming)}</li>
        ))}
      </ol>

      <label className="field">
        Progressão
        <select
          value={progression.id}
          onChange={(event) => {
            const chosen = findProgression(event.target.value)!;
            change({
              progressionId: chosen.id,
              pitch: chosen.tonic,
              styleId: chosen.style,
              bpm: findStyle(chosen.style)!.bpm,
              scaleId: chosen.scales[0]!,
              position: 1,
            });
          }}
        >
          {PROGRESSIONS.map((item) => (
            <option key={item.id} value={item.id}>
              {progressionName(item, item.tonic, naming)}
            </option>
          ))}
        </select>
      </label>
      <Tonics
        label="Tom"
        value={state.pitch}
        nameOf={(pitch) => noteName(progressionRoot(progression, pitch), naming)}
        onChange={(pitch) => change({ pitch })}
      />
      <label className="field">
        Estilo
        <select
          value={style.id}
          onChange={(event) => {
            const chosen = findStyle(event.target.value)!;
            change({ styleId: chosen.id, bpm: chosen.bpm });
          }}
        >
          {STYLES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <BpmControl bpm={state.bpm} onChange={(bpm) => change({ bpm })} />
      <label className="field">
        Duração
        <select value={state.minutes} onChange={(event) => change({ minutes: Number(event.target.value) })}>
          {MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes === 0 ? 'Sem fim' : `Cerca de ${minutes} min`}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Escala sugerida
        <select value={state.scaleId} onChange={(event) => change({ scaleId: event.target.value })}>
          {progression.scales.map((id) => (
            <option key={id} value={id}>
              {capitalize(findPattern(id)!.name)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Timbre da harmonia
        <select
          value={state.timbre ?? ''}
          onChange={(event) => change({ timbre: (event.target.value || null) as TimbreId | null })}
        >
          <option value="">Do estilo ({TIMBRES[style.timbre].name.toLowerCase()})</option>
          {HARMONY_TIMBRES.map((id) => (
            <option key={id} value={id}>
              {TIMBRES[id].name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Sons
        <select value={state.kit} onChange={(event) => change({ kit: event.target.value as Kit })}>
          <option value="gravados">Gravados</option>
          <option value="sintetizados">Sintetizados</option>
        </select>
      </label>
      <section>
        <h2>Volumes</h2>
        {mixer}
      </section>
    </main>
  );
}
