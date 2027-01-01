/** Diagrama de acorde: cordas em pé, 6ª à esquerda, com os dedos. */

import { tonalityName } from '../theory/catalog';
import type { NoteNaming } from '../theory/notes';
import type { Voicing } from './chords';

const GAP = 26;
const FRET = 32;
/** Espaço para o número da casa, sem encostar no dedo da 6ª corda. */
const LEFT = 46;
const TOP = 30;
const ROWS = 4;

export function ChordBox({ voicing, naming, current = false }: { voicing: Voicing; naming: NoteNaming; current?: boolean }) {
  const { notes, chord } = voicing;
  const fretted = notes.map((note) => note.fret).filter((fret) => fret > 0);
  const base = Math.max(...fretted) <= ROWS ? 1 : Math.min(...fretted);
  const name = tonalityName(chord, naming);
  const x = (string: number): number => LEFT + string * GAP;
  const describe = [0, 1, 2, 3, 4, 5].map((string) => notes.find((note) => note.string === string)?.fret ?? 'x').join(' ');
  return (
    <figure className="chord-box" data-now={current}>
      <figcaption>{name}</figcaption>
      <svg viewBox={`0 0 ${LEFT + 5 * GAP + 16} ${TOP + ROWS * FRET + 6}`} role="img" aria-label={`${name}: ${describe}`}>
        {Array.from({ length: ROWS + 1 }, (_, row) => (
          <line
            key={row}
            className={row === 0 && base === 1 ? 'fb-nut' : 'fb-fret'}
            x1={x(0)}
            x2={x(5)}
            y1={TOP + row * FRET}
            y2={TOP + row * FRET}
          />
        ))}
        {base > 1 && (
          <text className="chord-base" x={16} y={TOP + FRET / 2 + 9}>
            {base}
          </text>
        )}
        {[0, 1, 2, 3, 4, 5].map((string) => {
          const note = notes.find((item) => item.string === string);
          return (
            <g key={string}>
              <line className="fb-string" x1={x(string)} x2={x(string)} y1={TOP} y2={TOP + ROWS * FRET} strokeWidth={1.5} />
              {!note && (
                <text className="chord-open" x={x(string)} y={TOP - 10}>
                  ×
                </text>
              )}
              {note?.fret === 0 && <circle className="chord-ring" cx={x(string)} cy={TOP - 15} r={6} />}
              {note && note.fret > 0 && (
                <g className="chord-dot">
                  <circle cx={x(string)} cy={TOP + (note.fret - base + 0.5) * FRET} r={12} />
                  <text x={x(string)} y={TOP + (note.fret - base + 0.5) * FRET + 6}>
                    {note.finger}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
