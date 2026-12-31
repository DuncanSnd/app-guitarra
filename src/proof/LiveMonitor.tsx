import { useEffect, useState } from 'react';
import type { CaptureFrame } from '../audio/capture.worklet';
import type { AudioEngine } from '../audio/engine';
import { toDb } from '../audio/level';
import { describeFrequency } from '../audio/note';

function confidence(clarity: number): string {
  if (clarity >= 0.95) return 'confiança alta';
  if (clarity >= 0.88) return 'confiança média';
  return 'confiança baixa';
}

/** Barra fixa com o que está entrando agora. */
export function LiveMonitor({ engine, label }: { engine: AudioEngine; label: string }) {
  const [frame, setFrame] = useState<CaptureFrame | null>(null);

  useEffect(() => {
    let last = 0;
    return engine.onFrame((next) => {
      const now = performance.now();
      if (now - last < 70) return;
      last = now;
      setFrame(next);
    });
  }, [engine]);

  const note = frame?.pitch ? describeFrequency(frame.pitch.frequency) : null;
  const cents = note ? Math.round(note.cents) : 0;

  return (
    <section className="monitor" aria-label="Sinal de entrada">
      <div className="monitor-note">
        <span className="note" data-testid="nota">
          {note?.name ?? '–'}
        </span>
        <span className="note-detail">
          {note && frame?.pitch
            ? `${cents > 0 ? '+' : ''}${cents} cents, ${confidence(frame.pitch.clarity)}`
            : frame
              ? 'sem nota definida'
              : 'aguardando sinal'}
        </span>
      </div>
      <div className="monitor-levels">
        {(frame?.rms ?? [0]).map((rms, channel) => {
          const db = toDb(rms);
          return (
            <div className="level" key={channel}>
              <div className="level-track">
                <div
                  className={frame && frame.peak >= 0.99 ? 'level-fill clipped' : 'level-fill'}
                  style={{ transform: `scaleX(${Math.min(1, Math.max(0, (db + 80) / 80))})` }}
                />
              </div>
              <span className="level-value">{db <= -100 ? 'silêncio' : `${Math.round(db)} dB`}</span>
            </div>
          );
        })}
        <span className="monitor-label">{label}</span>
      </div>
    </section>
  );
}
