import type { Marker } from '../theory/layers';
import { MarkerShape } from './Fretboard';

export function Legend({ chordName, isScale }: { chordName: string | null; isScale: boolean }) {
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
