/** O que se vê ao tocar com a banda. Comum à tela de backing track e à sessão. */

import { useMemo, type ReactNode } from 'react';
import { STANDARD_TUNING } from '../audio/note';
import { Fretboard } from '../fretboard/Fretboard';
import { BEATS, type SongPlace } from '../music/arrange';
import { findPattern, tonalityAt, tonalityName, type Tonality } from '../theory/catalog';
import { buildMarkers, labelOf, rangeOf, type LabelMode } from '../theory/layers';
import { noteName, plainNote, type Note, type NoteNaming } from '../theory/notes';
import { positions } from '../theory/positions';

/** Longe, conta compassos; no último, conta tempos. */
export function waitText(beats: number): string {
  if (beats > BEATS) return `${Math.ceil(beats / BEATS)} compassos`;
  return beats === 1 ? '1 tempo' : `${beats} tempos`;
}

export function Pulse({ beat }: { beat: number | undefined }) {
  return (
    <div className="pulse" aria-hidden="true">
      {Array.from({ length: BEATS }, (_, index) => (
        <i key={index} data-now={beat === index} />
      ))}
    </div>
  );
}

interface ChordNowProps {
  chords: readonly Tonality[];
  place: SongPlace | null;
  naming: NoteNaming;
  /** Texto enquanto os sons não estão prontos. */
  waiting: string | null;
}

export function ChordNow({ chords, place, naming, waiting }: ChordNowProps) {
  const next = place?.next ?? null;
  return (
    <section className="now" aria-label="Acorde atual">
      <p className="now-chord" data-testid="acorde">
        {waiting ? '…' : tonalityName(chords[place?.chord ?? 0]!, naming)}
      </p>
      <p className="now-next" data-testid="proximo">
        {waiting || !place
          ? (waiting ?? 'Preparando os sons')
          : place.phase === 'contagem'
            ? 'Contagem'
            : next
              ? `${tonalityName(chords[next.chord]!, naming)} em ${waitText(next.beats)}`
              : 'Final'}
      </p>
      <Pulse beat={place?.beat} />
    </section>
  );
}

interface ScaleBoardProps {
  root: Note;
  scaleId: string;
  positionNumber: number;
  chord: Tonality;
  frets: number;
  labels: LabelMode;
  naming: NoteNaming;
  /** Trocar de posição; sem ele, só mostra. */
  onPosition?: (position: number) => void;
  children?: ReactNode;
}

/** Braço com a escala e, por cima, o acorde do momento. */
export function ScaleBoard(props: ScaleBoardProps) {
  const { root, scaleId, positionNumber, chord, frets, labels, naming, onPosition, children } = props;
  const scale = useMemo(() => tonalityAt(findPattern(scaleId)!, root), [scaleId, root]);
  const neck = useMemo(() => ({ tuning: STANDARD_TUNING, frets }), [frets]);
  const list = useMemo(
    () => positions({ root, formula: scale.pattern.formula, host: scale.pattern.host, system: 'caged', neck }),
    [root, scale, neck],
  );
  const position = list.find((item) => item.number === positionNumber) ?? list[0]!;
  const range = rangeOf(position.notes, neck);
  const markers = buildMarkers(root, position.notes, chord, range, neck);
  const step = (direction: number): void =>
    onPosition?.(list[(list.indexOf(position) + direction + list.length) % list.length]!.number);

  return (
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
        {onPosition && (
          <button type="button" aria-label="Posição anterior" onClick={() => step(-1)}>
            ◀
          </button>
        )}
        <p>
          <strong>{tonalityName(scale, naming)}</strong>
          <span>
            Posição {position.number} de {list.length} (CAGED, forma de {position.shape})
          </span>
        </p>
        {onPosition && (
          <button type="button" aria-label="Próxima posição" onClick={() => step(1)}>
            ▶
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
