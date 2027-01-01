/** Tablatura em SVG: 1ª corda em cima, com palhetada e, se pedido, dedos. */

import { BEATS, type Score, type Step } from './score';

const LINE = 24;
const LEFT = 8;
const COUNT_H = 22;
const ROW_H = 26;

const TAB_LINK: Record<string, string> = { h: 'h', p: 'p', '/': 'sl' };

interface TabProps {
  score: Score;
  /** Compassos mostrados nesta linha. */
  from: number;
  bars: number;
  fingers?: boolean;
  /** Notas mais juntas, para caberem dois compassos com letras legíveis. */
  compact?: boolean;
  /** Tempo que soa agora, contado do começo do exercício. */
  now?: number | null;
  label: string;
}

const strokeMark = (step: Step, x: number, y: number) =>
  step.stroke === 'baixo' ? (
    <path className="tab-stroke" d={`M${x - 6} ${y + 6} V${y - 6} H${x + 6} V${y + 6}`} />
  ) : step.stroke === 'cima' ? (
    <path className="tab-stroke" d={`M${x - 6} ${y - 6} L${x} ${y + 6} L${x + 6} ${y - 6}`} />
  ) : null;

export function Tab({ score, from, bars, fingers = false, compact = false, now = null, label }: TabProps) {
  const first = from * BEATS;
  const steps = score.steps.filter((step) => step.beat >= first && step.beat < first + bars * BEATS);
  // Pelo exercício inteiro, para todas as linhas terem letras do mesmo tamanho.
  const densest = Math.max(
    4,
    ...Array.from({ length: score.bars }, (_, bar) => score.steps.filter((step) => Math.floor(step.beat / BEATS) === bar).length),
  );
  // Largura pela quantidade de notas: as letras ficam grandes quando há poucas.
  const barWidth = compact ? Math.max(200, densest * 30) : Math.max(230, densest * 40);
  const width = LEFT * 2 + bars * barWidth;
  const top = COUNT_H + LINE / 2;
  const bottom = top + 5 * LINE;
  const height = bottom + 14 + ROW_H * (fingers ? 2 : 1);
  const inset = 20;
  const x = (beat: number): number => {
    const bar = Math.floor((beat - first) / BEATS);
    const inside = (beat - first) / BEATS - bar;
    return LEFT + bar * barWidth + inset + inside * (barWidth - inset);
  };
  const y = (string: number): number => top + (5 - string) * LINE;
  const beatWidth = (barWidth - inset) / BEATS;

  return (
    <svg className="tab" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {now !== null && now >= first && now < first + bars * BEATS && (
        <rect className="tab-now" x={x(now) - inset + 4} y={0} width={beatWidth} height={bottom + 8} rx={6} />
      )}
      {Array.from({ length: bars * BEATS }, (_, beat) => (
        <text key={beat} className="tab-count" x={x(first + beat)} y={COUNT_H - 6}>
          {(beat % BEATS) + 1}
        </text>
      ))}
      {[0, 1, 2, 3, 4, 5].map((string) => (
        <line key={string} className="tab-line" x1={LEFT} x2={width - LEFT} y1={y(string)} y2={y(string)} />
      ))}
      {Array.from({ length: bars + 1 }, (_, bar) => (
        <line key={bar} className="tab-bar" x1={LEFT + bar * barWidth} x2={LEFT + bar * barWidth} y1={top} y2={bottom} />
      ))}
      {steps.map((step) => {
        const at = x(step.beat);
        const mark = step.link ? TAB_LINK[step.link] : null;
        return (
          <g key={step.beat}>
            {step.notes.map((note) => {
              const text = step.dead ? 'x' : String(note.fret);
              return (
                <g key={note.string} className="tab-note">
                  <rect x={at - text.length * 6.5 - 1} y={y(note.string) - 11} width={text.length * 13 + 2} height={22} />
                  <text x={at} y={y(note.string) + 7.5}>
                    {text}
                  </text>
                </g>
              );
            })}
            {step.palm ? (
              <text className="tab-link" x={at} y={bottom + 14 + ROW_H / 2 + 6}>
                PM
              </text>
            ) : (
              strokeMark(step, at, bottom + 14 + ROW_H / 2)
            )}
            {mark && (
              <text className="tab-link" x={at - (barWidth - inset) / densest / 2} y={y(step.notes[0]!.string) - 9}>
                {mark}
              </text>
            )}
            {fingers && step.notes.length === 1 && !step.dead && (
              <text className="tab-finger" x={at} y={bottom + 14 + ROW_H + ROW_H / 2 + 6}>
                {step.notes[0]!.finger ?? 0}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
