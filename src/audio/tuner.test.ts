import { expect, test } from 'vitest';
import { midiToFrequency, STANDARD_TUNING } from './note';
import { PitchDetector } from './pitch';
import { gaussianNoise, pluck } from './testSignals';
import { adviceFor, nearestString, Tuner } from './tuner';

/** Passa o sinal pelo detector em blocos, como na linha de áudio. */
function readings(samples: Float32Array, sampleRate: number) {
  const detector = new PitchDetector(sampleRate);
  const tuner = new Tuner();
  const found = [];
  for (let end = detector.windowSize; end <= samples.length; end += 1024) {
    found.push(tuner.push(detector.detect(samples.slice(end - detector.windowSize, end))));
  }
  return found;
}

test.each([44_100, 48_000])('mede cada corda desafinada com erro de até 2 cents, em %i Hz', (sampleRate) => {
  STANDARD_TUNING.forEach((midi, string) => {
    for (const offset of [-180, -6, 0, 35]) {
      const frequency = midiToFrequency(midi + offset / 100);
      const signal = pluck({ sampleRate, frequency, length: sampleRate * 0.6 });
      const result = readings(signal, sampleRate).filter((item) => item !== null);
      expect(result.length, `corda ${string}, ${offset}`).toBeGreaterThan(12);
      for (const reading of result.slice(5)) {
        expect(reading.string).toBe(string);
        expect(Math.abs(reading.cents - offset), `corda ${string}, ${offset}`).toBeLessThanOrEqual(2);
      }
    }
  });
}, 20_000);

test('ruído não vira nota, e nota longe das cordas soltas não ganha corda', () => {
  expect(readings(gaussianNoise(48_000, 0.1, 7), 48_000).every((item) => item === null)).toBe(true);
  expect(nearestString(midiToFrequency(69))).toBeNull(); // A4: 5 semitons acima da 1ª corda
});

test('diz para que lado girar', () => {
  expect(adviceFor(-10)).toBe('apertar');
  expect(adviceFor(10)).toBe('afrouxar');
  expect(adviceFor(3)).toBe('afinada');
});
