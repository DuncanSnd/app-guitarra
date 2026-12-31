import { centsFromMidi } from './note';
import { median } from './level';
import type { Pitch } from './pitch';

export interface StableNote {
  frequency: number;
  clarity: number;
  levelDb: number;
}

/** Só confirma uma nota depois de várias leituras seguidas e próximas entre si. */
export class StableNoteTracker {
  private readings: StableNote[] = [];

  constructor(
    private readonly needed = 8,
    private readonly toleranceCents = 35,
    private readonly minClarity = 0.85,
  ) {}

  reset(): void {
    this.readings = [];
  }

  push(pitch: Pitch | null, levelDb: number): StableNote | null {
    if (!pitch || pitch.clarity < this.minClarity) {
      this.reset();
      return null;
    }
    const reference = this.readings[0];
    if (
      reference &&
      Math.abs(1200 * Math.log2(pitch.frequency / reference.frequency)) > this.toleranceCents
    ) {
      this.reset();
    }
    this.readings.push({ ...pitch, levelDb });
    if (this.readings.length < this.needed) return null;

    const result: StableNote = {
      frequency: median(this.readings.map((reading) => reading.frequency)),
      clarity: median(this.readings.map((reading) => reading.clarity)),
      levelDb: median(this.readings.map((reading) => reading.levelDb)),
    };
    this.reset();
    return result;
  }
}

export type StringMatch = 'corda' | 'oitava' | 'outra';

/**
 * Compara a nota com a corda pedida. A folga de 2,5 semitons existe porque a
 * guitarra pode estar desafinada; as cordas vizinhas ficam a 4 ou 5 semitons.
 *
 * Só ±1 oitava conta como erro do detector. Duas oitavas acima do E grave é a
 * própria 1ª corda: quem errou foi a mão, não a leitura.
 */
export function matchString(frequency: number, stringMidi: number): StringMatch {
  if (Math.abs(centsFromMidi(frequency, stringMidi)) <= 250) return 'corda';
  for (const octave of [-12, 12]) {
    if (Math.abs(centsFromMidi(frequency, stringMidi + octave)) <= 100) return 'oitava';
  }
  return 'outra';
}
