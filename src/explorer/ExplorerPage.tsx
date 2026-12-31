import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AudioEngine } from '../audio/engine';
import { STANDARD_TUNING } from '../audio/note';
import { createNote } from '../audio/tone';
import { Fretboard, MarkerShape, type FretTouch } from '../fretboard/Fretboard';
import { CHORDS, findPattern, SCALES, tonality, tonalityName } from '../theory/catalog';
import { buildMarkers, labelOf, rangeOf, type LabelMode, type Marker } from '../theory/layers';
import { degreeName, intervalName, noteName, pitchClass, plainNote } from '../theory/notes';
import {
  allNotes,
  positions,
  supportsThreePerString,
  SYSTEM_NAMES,
  type FingeringSystem,
  type Neck,
} from '../theory/positions';
import { FRET_OPTIONS, loadState, saveState, type ExplorerState } from './state';

const TONICS = Array.from({ length: 12 }, (_, pitch) => pitch);
const LABELS: Record<LabelMode, string> = { notas: 'Notas', graus: 'Graus', intervalos: 'Intervalos' };

export function ExplorerPage() {
  const [state, setState] = useState<ExplorerState>(loadState);
  const [selected, setSelected] = useState<FretTouch | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const engineRef = useRef<Promise<AudioEngine> | null>(null);
  const soundRef = useRef<{ stop: () => void } | null>(null);
  const touchRef = useRef(0);

  useEffect(() => saveState(state), [state]);
  useEffect(
    () => () => {
      void engineRef.current?.then((engine) => engine.dispose());
      engineRef.current = null;
    },
    [],
  );

  const change = (next: Partial<ExplorerState>): void => {
    setSelected(null);
    setState((current) => ({ ...current, ...next }));
  };

  const { naming } = state;
  const pattern = findPattern(state.patternId)!;
  const tone = useMemo(() => tonality(pattern, state.rootPitch), [pattern, state.rootPitch]);
  const neck: Neck = useMemo(() => ({ tuning: STANDARD_TUNING, frets: state.frets }), [state.frets]);

  const canUseThree = supportsThreePerString(pattern.formula);
  const system: FingeringSystem = canUseThree ? state.system : 'caged';
  const list = useMemo(
    () =>
      positions({ root: tone.root, formula: pattern.formula, host: pattern.host, system, neck, above: state.above }),
    [tone, pattern, system, neck, state.above],
  );
  // A posição salva pode não existir na escala nova: 7 padrões viram 5 posições.
  const position =
    state.position === null || list.length === 0
      ? null
      : (list.find((item) => item.number === state.position) ?? list[0]!);

  const isScale = pattern.kind === 'escala';
  const chordPattern = isScale && state.chord ? findPattern(state.chord.patternId)! : null;
  const chord = useMemo(
    () => (chordPattern ? tonality(chordPattern, state.chord!.rootPitch) : null),
    [chordPattern, state.chord],
  );

  const shown = position?.notes ?? allNotes(tone.root, pattern.formula, neck);
  const range = position ? rangeOf(position.notes, neck) : { from: 0, to: neck.frets };
  const markers = buildMarkers(tone.root, shown, chord, range, neck);
  const label = (marker: Marker): string => labelOf(marker.note, marker.interval, state.labels, naming);

  const preferFlats = tone.notes.some((note) => note.accidental < 0);
  const describe = ({ string, fret, midi }: FretTouch): string => {
    const place = `${6 - string}ª corda, ${fret === 0 ? 'solta' : `casa ${fret}`}`;
    const marker = markers.find((item) => item.string === string && item.fret === fret);
    if (marker) {
      const role = marker.inScale
        ? marker.tonic
          ? 'tônica'
          : `grau ${degreeName(marker.interval)} (${intervalName(marker.interval)})`
        : `do acorde, fora da escala (${intervalName(marker.interval)})`;
      return `${noteName(marker.note, naming)}: ${role}. ${place}`;
    }
    const pitch = midi % 12;
    const index = tone.notes.findIndex((note) => pitchClass(note) === pitch);
    if (index >= 0) {
      const own = isScale ? 'da escala' : 'do acorde';
      return `${noteName(tone.notes[index]!, naming)}: ${own}, fora desta posição. ${place}`;
    }
    return `${noteName(plainNote(pitch, preferFlats), naming)}: fora ${isScale ? 'da escala' : 'do acorde'}. ${place}`;
  };

  const touch = async (next: FretTouch): Promise<void> => {
    setSelected(next);
    const order = ++touchRef.current;
    try {
      engineRef.current ??= AudioEngine.create();
      const engine = await engineRef.current;
      if (order !== touchRef.current) return; // outro toque já chegou
      soundRef.current?.stop();
      soundRef.current = await engine.play([createNote(engine.context.sampleRate, next.midi)]);
      setNotice(null);
    } catch {
      engineRef.current = null;
      setNotice('Não consegui tocar o som. O braço continua funcionando sem ele.');
    }
  };

  const step = (direction: number): void => {
    const index = position ? list.indexOf(position) : 0;
    change({ position: list[(index + direction + list.length) % list.length]!.number });
  };

  const itemName = system === 'caged' ? 'Posição' : 'Padrão';

  return (
    <main className="explorer">
      <header>
        <h1>{tonalityName(tone, naming)}</h1>
        <p className="formula" data-testid="formula">
          {tone.notes.map((note, index) => (
            <span key={index}>
              <b>{noteName(note, naming)}</b> <small>{degreeName(pattern.formula[index]!)}</small>
            </span>
          ))}
        </p>
      </header>

      <section className="board" aria-label="Braço da guitarra">
        <Fretboard
          neck={neck}
          range={range}
          markers={markers}
          hasChord={chord !== null}
          openName={(midi) => noteName(plainNote(midi, false), naming)}
          labelOf={label}
          describe={describe}
          selected={selected}
          onTouch={(next) => void touch(next)}
        />
        <p className="touched" aria-live="polite" data-testid="tocada">
          {selected ? describe(selected) : 'Toque em qualquer casa para ouvir a nota.'}
        </p>
        {notice && <p className="error">{notice}</p>}

        {position && (
          <div className="stepper">
            <button type="button" aria-label={`${itemName} anterior`} onClick={() => step(-1)}>
              ◀
            </button>
            <p data-testid="posicao">
              <strong>
                {itemName} {position.number} de {list.length}
              </strong>
              <span>
                {system === 'caged' ? `CAGED, forma de ${position.shape}` : SYSTEM_NAMES[system]}
              </span>
            </p>
            <button type="button" aria-label={`Próxima ${itemName.toLowerCase()}`} onClick={() => step(1)}>
              ▶
            </button>
          </div>
        )}
        {list.length > 0 ? (
          <Choice
            label="Região"
            options={[
              ['posicao', system === 'caged' ? 'Uma posição' : 'Um padrão'],
              ['todo', 'Braço todo'],
            ]}
            value={position ? 'posicao' : 'todo'}
            onChange={(value) => change({ position: value === 'todo' ? null : 1 })}
          />
        ) : (
          <p className="hint">Este acorde é simétrico e não tem posição de CAGED. Veja o braço todo.</p>
        )}
        {!position && <p className="hint">Arraste o braço para o lado para ver as outras casas.</p>}
        {position?.repeatsAbove && (
          <Toggle checked={state.above} onChange={(above) => change({ above })}>
            Mostrar 12 casas acima
          </Toggle>
        )}
      </section>

      <Legend chordName={chord && tonalityName(chord, naming)} isScale={isScale} />

      <label className="field">
        Escala, modo, acorde ou arpejo
        <select value={pattern.id} onChange={(event) => change({ patternId: event.target.value })}>
          <optgroup label="Escalas e modos">
            {SCALES.map((item) => (
              <option key={item.id} value={item.id}>
                {capitalize(item.name)}
              </option>
            ))}
          </optgroup>
          <optgroup label="Acordes e arpejos">
            {CHORDS.map((item) => (
              <option key={item.id} value={item.id}>
                {capitalize(item.name)} (C{item.suffix})
              </option>
            ))}
          </optgroup>
        </select>
      </label>

      <Tonics
        label="Tom"
        value={state.rootPitch}
        nameOf={(pitch) => noteName(tonality(pattern, pitch).root, naming)}
        onChange={(rootPitch) => change({ rootPitch })}
      />

      <Choice
        label="Mostrar"
        options={Object.entries(LABELS) as [LabelMode, string][]}
        value={state.labels}
        onChange={(labels) => change({ labels })}
      />

      {canUseThree && (
        <Choice
          label="Digitação"
          options={Object.entries(SYSTEM_NAMES) as [FingeringSystem, string][]}
          value={system}
          onChange={(next) => change({ system: next, position: state.position === null ? null : 1 })}
        />
      )}

      {isScale && (
        <section className="overlay">
          <Toggle
            checked={state.chord !== null}
            onChange={(on) => change({ chord: on ? { rootPitch: state.rootPitch, patternId: '7' } : null })}
          >
            Destacar um acorde sobre a escala
          </Toggle>
          {chord && state.chord && (
            <>
              <Tonics
                label="Tônica do acorde"
                value={state.chord.rootPitch}
                nameOf={(pitch) => noteName(tonality(chord.pattern, pitch).root, naming)}
                onChange={(rootPitch) => change({ chord: { ...state.chord!, rootPitch } })}
              />
              <label className="field">
                Tipo do acorde
                <select
                  value={state.chord.patternId}
                  onChange={(event) => change({ chord: { ...state.chord!, patternId: event.target.value } })}
                >
                  {CHORDS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {tonalityName(tonality(item, state.chord!.rootPitch), naming)}: {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </section>
      )}

      <Choice
        label="Nome das notas"
        options={[
          ['cifra', 'C, D, E'],
          ['solfejo', 'Dó, Ré, Mi'],
        ]}
        value={naming}
        onChange={(next) => change({ naming: next })}
      />
      <label className="field">
        Casas da guitarra
        <select value={state.frets} onChange={(event) => change({ frets: Number(event.target.value) })}>
          {FRET_OPTIONS.map((value) => (
            <option key={value} value={value}>
              {value} casas
            </option>
          ))}
        </select>
      </label>

      <footer>
        <a href="#prova">Abrir a prova de áudio</a>
      </footer>
    </main>
  );
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="segments" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface TonicsProps {
  label: string;
  value: number;
  nameOf: (pitch: number) => string;
  onChange: (pitch: number) => void;
}

function Tonics({ label, value, nameOf, onChange }: TonicsProps) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="tonics">
        {TONICS.map((pitch) => (
          <button key={pitch} type="button" aria-pressed={pitch === value} onClick={() => onChange(pitch)}>
            {nameOf(pitch)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

function Toggle({ checked, onChange, children }: ToggleProps) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

function Legend({ chordName, isScale }: { chordName: string | null; isScale: boolean }) {
  const base: Omit<Marker, 'tonic' | 'inScale' | 'inChord'> = {
    string: 0,
    fret: 0,
    midi: 0,
    note: { letter: 0, accidental: 0 },
    interval: { degree: 1, semitones: 0 },
  };
  const own = isScale ? 'escala' : 'acorde';
  const items: [string, Partial<Marker>][] = chordName
    ? [
        ['tônica da escala', { tonic: true, inScale: true, inChord: true }],
        [`nota do ${chordName}`, { inScale: true, inChord: true }],
        [`do ${chordName}, fora da escala`, { inScale: false, inChord: true }],
        ['só da escala', { inScale: true }],
      ]
    : [
        ['tônica', { tonic: true, inScale: true }],
        [`nota ${isScale ? 'da' : 'do'} ${own}`, { inScale: true }],
      ];
  return (
    <ul className="legend" aria-label="Legenda">
      {items.map(([name, flags]) => (
        <li key={name}>
          <svg viewBox="-24 -24 48 48" aria-hidden="true">
            <MarkerShape
              marker={{ ...base, tonic: false, inScale: false, inChord: false, ...flags }}
              hasChord={chordName !== null}
              label=""
            />
          </svg>
          {name}
        </li>
      ))}
    </ul>
  );
}
