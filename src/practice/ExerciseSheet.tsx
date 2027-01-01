/** O exercício completo, para ler antes de tocar. */

import { useMemo } from 'react';
import { STANDARD_TUNING } from '../audio/note';
import { Fretboard } from '../fretboard/Fretboard';
import { buildMarkers, rangeOf, type Marker } from '../theory/layers';
import { noteName, pitchClass, plainNote, type NoteNaming } from '../theory/notes';
import type { FretNote } from '../theory/positions';
import { ChordBox } from './ChordBox';
import { PROGRESSION } from './config';
import { scaleText, type Exercise } from './exercises';
import { Tab } from './Tab';

const NECK = { tuning: STANDARD_TUNING, frets: 22 };

/** Casas usadas no exercício, com o dedo de cada uma. */
function FingerBoard({ exercise, naming }: { exercise: Exercise; naming: NoteNaming }) {
  const { markers, range, fingers } = useMemo(() => {
    const root = exercise.scale?.tonality.root ?? null;
    const byPlace = new Map<string, { note: FretNote; finger: number | null }>();
    for (const step of exercise.score.steps) {
      for (const { string, fret, midi, finger } of step.notes) {
        const note = plainNote(midi, false);
        byPlace.set(`${string}-${fret}`, { note: { string, fret, midi, note, interval: { degree: 1, semitones: 0 } }, finger });
      }
    }
    const notes = [...byPlace.values()].map((item) => item.note);
    const range = rangeOf(notes, NECK);
    const markers = root
      ? buildMarkers(root, notes, null, range, NECK)
      : notes.map((note): Marker => ({ ...note, tonic: false, inScale: true, inChord: false }));
    return { markers, range, fingers: new Map([...byPlace].map(([place, item]) => [place, item.finger])) };
  }, [exercise]);

  const fingerAt = (string: number, fret: number): number | null => fingers.get(`${string}-${fret}`) ?? null;
  const tones = exercise.scale?.tonality.notes ?? [];
  return (
    <Fretboard
      neck={NECK}
      range={range}
      markers={markers}
      hasChord={false}
      openName={(midi) => noteName(plainNote(midi, false), naming)}
      labelOf={({ string, fret }) => String(fingerAt(string, fret) ?? 0)}
      describe={({ string, fret, midi }) => {
        const finger = fingerAt(string, fret);
        const note = tones.find((tone) => pitchClass(tone) === midi % 12) ?? plainNote(midi, false);
        return `${noteName(note, naming)}, ${6 - string}ª corda, casa ${fret}${finger ? `, dedo ${finger}` : ''}`;
      }}
    />
  );
}

export function ExerciseSheet({ exercise, naming }: { exercise: Exercise; naming: NoteNaming }) {
  const { score, voicings } = exercise;
  const scale = scaleText(exercise, naming);
  const dense = exercise.perBeat > 2;
  const perRow = dense ? 1 : 2;
  // O mesmo acorde em dois compassos aparece uma vez.
  const shapes = voicings && [...new Map(voicings.map((voicing) => [JSON.stringify(voicing.notes), voicing])).values()];
  return (
    <div className="sheet">
      <p className="sheet-goal">{exercise.goal}</p>
      {scale && <p className="hint">{scale}</p>}
      {shapes ? (
        <div className="chord-row">
          {shapes.map((voicing, index) => (
            <ChordBox key={index} voicing={voicing} naming={naming} />
          ))}
        </div>
      ) : (
        <section aria-label="Dedos no braço">
          <FingerBoard exercise={exercise} naming={naming} />
          <p className="hint">Os números são os dedos da mão esquerda. 0 é corda solta.</p>
        </section>
      )}
      <section className="tab-rows" aria-label="Tablatura">
        {Array.from({ length: Math.ceil(score.bars / perRow) }, (_, row) => {
          const bars = Math.min(perRow, score.bars - row * perRow);
          return (
            <div key={row} style={{ width: `${(bars / perRow) * 100}%` }}>
              <Tab
                score={score}
                from={row * perRow}
                bars={bars}
                fingers={!voicings}
                compact={!dense}
                label={`Compassos ${row * perRow + 1} a ${row * perRow + bars}`}
              />
            </div>
          );
        })}
      </section>
      <dl className="facts">
        <div>
          <dt>Erro comum</dt>
          <dd>{exercise.mistake}</dd>
        </div>
        {exercise.rated && exercise.block !== 'diagnostico' && (
          <div>
            <dt>Para dominar</dt>
            <dd>
              {PROGRESSION.masteryRuns} execuções limpas seguidas em {exercise.bpm.target} BPM. Começa em {exercise.bpm.start}.
            </dd>
          </div>
        )}
        <div>
          <dt>Palhetada</dt>
          <dd>⊓ para baixo, V para cima{score.steps.some((step) => step.link) ? '. h, p e sl: sem palhetada' : ''}{score.steps.some((step) => step.palm) ? '. PM: para baixo, com a palma abafando' : ''}.</dd>
        </div>
      </dl>
    </div>
  );
}
