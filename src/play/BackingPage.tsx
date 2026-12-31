import { useEffect, useMemo, useState } from 'react';
import { HARMONY_TIMBRES, TIMBRES } from '../audio/instruments';
import { STANDARD_TUNING } from '../audio/note';
import type { Kit } from '../audio/recordings';
import { loadState } from '../explorer/state';
import { Fretboard } from '../fretboard/Fretboard';
import { Legend } from '../fretboard/Legend';
import { BEATS, createSong, cyclesFor, secondsPerCycle, songBar, songPlace, songSounds, type Song } from '../music/arrange';
import { TRACK_NAMES, TRACKS, type TimbreId } from '../music/events';
import { findProgression, progressionChords, progressionName, progressionRoot, PROGRESSIONS } from '../music/progressions';
import { findStyle, STYLES } from '../music/styles';
import { findPattern, tonalityAt, tonalityName } from '../theory/catalog';
import { buildMarkers, labelOf, rangeOf } from '../theory/layers';
import { noteName, plainNote } from '../theory/notes';
import { positions } from '../theory/positions';
import { capitalize, Slider, Tonics } from '../ui/controls';
import { BpmControl } from './BpmControl';
import { load, MINUTES, parseBacking, store, type BackingState } from './settings';
import { useBand } from './useBand';

const KEY = 'backing-v1';

const clock = (seconds: number): string => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Longe, conta compassos; no último, conta tempos. */
function waitText(beats: number): string {
  if (beats > BEATS) return `${Math.ceil(beats / BEATS)} compassos`;
  return beats === 1 ? '1 tempo' : `${beats} tempos`;
}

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

  const scale = useMemo(() => tonalityAt(findPattern(state.scaleId)!, root), [state.scaleId, root]);
  const neck = useMemo(() => ({ tuning: STANDARD_TUNING, frets }), [frets]);
  const list = useMemo(
    () =>
      positions({ root, formula: scale.pattern.formula, host: scale.pattern.host, system: 'caged', neck }),
    [root, scale, neck],
  );
  const position = list.find((item) => item.number === state.position) ?? list[0]!;
  const range = rangeOf(position.notes, neck);
  const markers = buildMarkers(root, position.notes, chord, range, neck);
  const step = (direction: number): void => {
    const index = list.indexOf(position);
    change({ position: list[(index + direction + list.length) % list.length]!.number });
  };

  const board = (
    <section className="board" aria-label="Escala sugerida no braço">
      <Fretboard
        neck={neck}
        range={range}
        markers={markers}
        hasChord
        openName={(midi) => noteName(plainNote(midi, false), naming)}
        labelOf={(marker) => labelOf(marker.note, marker.interval, labels, naming)}
        describe={({ string, fret, midi }) => {
          const marker = markers.find((item) => item.string === string && item.fret === fret);
          return `${noteName(marker?.note ?? plainNote(midi, false), naming)}, ${6 - string}ª corda, casa ${fret}`;
        }}
      />
      <div className="stepper">
        <button type="button" aria-label="Posição anterior" onClick={() => step(-1)}>
          ◀
        </button>
        <p>
          <strong>{tonalityName(scale, naming)}</strong>
          <span>
            Posição {position.number} de {list.length} (CAGED, forma de {position.shape})
          </span>
        </p>
        <button type="button" aria-label="Próxima posição" onClick={() => step(1)}>
          ▶
        </button>
      </div>
    </section>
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
    const next = place?.next ?? null;
    return (
      <main className="play-page playing">
        <section className="now" aria-label="Acorde atual">
          <p className="now-chord" data-testid="acorde">
            {band.status === 'preparando' ? '…' : tonalityName(chord, naming)}
          </p>
          <p className="now-next" data-testid="proximo">
            {band.status === 'preparando' || !place
              ? 'Preparando os sons'
              : place.phase === 'contagem'
                ? 'Contagem'
                : next
                  ? `${tonalityName(chords[next.chord]!, naming)} em ${waitText(next.beats)}`
                  : 'Final'}
          </p>
          <div className="pulse" aria-hidden="true">
            {Array.from({ length: BEATS }, (_, index) => (
              <i key={index} data-now={place?.beat === index} />
            ))}
          </div>
        </section>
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
