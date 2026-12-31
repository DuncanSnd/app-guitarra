import { useLayoutEffect, useRef } from 'react';
import type { FretRange, Marker } from '../theory/layers';
import type { Neck } from '../theory/positions';

const FRET_W = 64;
const STRING_H = 46;
const TOP = 6;
const LEFT = 34;
const NUMBERS_H = 34;
const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];

export interface FretTouch {
  string: number;
  fret: number;
  midi: number;
}

interface FretboardProps {
  neck: Neck;
  range: FretRange;
  markers: readonly Marker[];
  /** Com um acorde destacado, as notas fora dele ficam vazadas. */
  hasChord: boolean;
  /** Nome da corda solta, na notação escolhida. */
  openName: (midi: number) => string;
  labelOf: (marker: Marker) => string;
  describe: (touch: FretTouch) => string;
  selected?: FretTouch | null;
  /** Sem ele, o braço é só para ler. */
  onTouch?: (touch: FretTouch) => void;
}

/** Braço visto como na tablatura: 1ª corda em cima, casa mais grave à esquerda. */
export function Fretboard(props: FretboardProps) {
  const { neck, range, markers, hasChord, openName, labelOf, describe, selected, onTouch } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const strings = neck.tuning.length;
  const count = range.to - range.from + 1;
  const width = LEFT + count * FRET_W + 6;
  const boardHeight = strings * STRING_H;
  const height = TOP + boardHeight + NUMBERS_H;
  const whole = count > 10;

  const x = (fret: number): number => LEFT + (fret - range.from) * FRET_W;
  const y = (string: number): number => TOP + (strings - 1 - string + 0.5) * STRING_H;

  // Ao trocar de região, volta ao começo do braço.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = 0;
  }, [range.from, range.to]);

  const byCell = new Map(markers.map((marker) => [`${marker.string}-${marker.fret}`, marker]));
  const cells = neck.tuning.flatMap((open, string) =>
    Array.from({ length: count }, (_, index) => {
      const fret = range.from + index;
      return { string, fret, midi: open + fret };
    }),
  );

  return (
    <div className={whole ? 'fretboard fretboard-whole' : 'fretboard'} ref={scroller}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={whole ? { width: `${width}px` } : { maxWidth: `${width * 1.6}px` }}
        role="group"
        aria-label={`Braço, casas ${range.from} a ${range.to}`}
      >
        {/* Madeira, a partir do capotraste */}
        <rect
          className="fb-wood"
          x={x(Math.max(range.from, 1))}
          y={TOP}
          width={(range.to - Math.max(range.from, 1) + 1) * FRET_W}
          height={boardHeight}
        />
        {Array.from({ length: count }, (_, index) => range.from + index).map((fret) => (
          <g key={fret}>
            {INLAYS.includes(fret) && (
              <circle className="fb-inlay" cx={x(fret) + FRET_W / 2} cy={TOP + boardHeight / 2} r={8} />
            )}
            {fret > 0 && fret % 12 === 0 && (
              <>
                <circle className="fb-inlay" cx={x(fret) + FRET_W / 2} cy={TOP + STRING_H * 2} r={8} />
                <circle className="fb-inlay" cx={x(fret) + FRET_W / 2} cy={TOP + STRING_H * 4} r={8} />
              </>
            )}
            <line
              className={fret === 0 ? 'fb-nut' : 'fb-fret'}
              x1={x(fret + 1)}
              x2={x(fret + 1)}
              y1={TOP}
              y2={TOP + boardHeight}
            />
            <text className="fb-number" x={x(fret) + FRET_W / 2} y={TOP + boardHeight + 25}>
              {fret}
            </text>
          </g>
        ))}
        {range.from > 0 && (
          <line className="fb-fret" x1={x(range.from)} x2={x(range.from)} y1={TOP} y2={TOP + boardHeight} />
        )}
        {neck.tuning.map((open, string) => (
          <g key={string}>
            <line
              className="fb-string"
              x1={LEFT}
              x2={width - 6}
              y1={y(string)}
              y2={y(string)}
              strokeWidth={1.4 + (strings - 1 - string) * 0.5}
            />
            <text className="fb-open" x={LEFT / 2} y={y(string) + 6}>
              {openName(open)}
            </text>
          </g>
        ))}
        {cells.map((cell) => {
          const marker = byCell.get(`${cell.string}-${cell.fret}`);
          const active = selected?.string === cell.string && selected.fret === cell.fret;
          return (
            <g
              key={`${cell.string}-${cell.fret}`}
              className={onTouch ? 'fb-cell' : undefined}
              role={onTouch ? 'button' : 'img'}
              tabIndex={onTouch ? (marker ? 0 : -1) : undefined}
              aria-label={describe(cell)}
              data-kind={marker ? kindOf(marker) : 'vazia'}
              transform={`translate(${x(cell.fret) + FRET_W / 2} ${y(cell.string)})`}
              onClick={() => onTouch?.(cell)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onTouch?.(cell);
              }}
            >
              <rect x={-FRET_W / 2} y={-STRING_H / 2} width={FRET_W} height={STRING_H} fill="transparent" />
              {active && <circle className="fb-active" r={22} />}
              {marker && <MarkerShape marker={marker} hasChord={hasChord} label={labelOf(marker)} />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function kindOf(marker: Marker): 'tonica' | 'acorde' | 'fora' | 'escala' {
  if (!marker.inScale) return 'fora';
  if (marker.tonic) return 'tonica';
  return marker.inChord ? 'acorde' : 'escala';
}

/** A forma, e não só a cor, diz o que a nota é. */
export function MarkerShape({ marker, hasChord, label }: { marker: Marker; hasChord: boolean; label: string }) {
  const kind = kindOf(marker);
  const hollow = hasChord && !marker.inChord;
  const className = `fb-mark fb-${kind}${hollow ? ' fb-hollow' : ''}`;
  return (
    <g className={className}>
      {kind === 'tonica' && <rect x={-18} y={-18} width={36} height={36} rx={6} />}
      {kind === 'fora' && <path d="M0 -22 L22 0 L0 22 L-22 0 Z" />}
      {(kind === 'escala' || kind === 'acorde') && <circle r={18} />}
      <text y={label.length > 3 ? 5 : 6.5} fontSize={label.length > 3 ? 14 : label.length > 2 ? 16 : 19}>
        {label}
      </text>
    </g>
  );
}
