import { describe, expect, it } from 'vitest';
import { centsFromMidi, describeFrequency, midiName, midiToFrequency, STANDARD_TUNING } from './note';
import { PitchDetector } from './pitch';
import { gaussianNoise, mix, pluck, rms } from './testSignals';

const E2 = 40;
const E6 = 88;
const notes = Array.from({ length: E6 - E2 + 1 }, (_, i) => E2 + i);

describe.each([44100, 48000])('detector de altura a %i Hz', (sampleRate) => {
  const detector = new PitchDetector(sampleRate);
  const length = detector.windowSize;

  it('acerta seno puro de E2 a E6 com erro menor que 5 cents', () => {
    for (const midi of notes) {
      const frequency = midiToFrequency(midi);
      const samples = Float32Array.from(
        { length },
        (_, i) => 0.3 * Math.sin((2 * Math.PI * frequency * i) / sampleRate),
      );
      const pitch = detector.detect(samples);
      expect(pitch, midiName(midi)).not.toBeNull();
      expect(Math.abs(centsFromMidi(pitch!.frequency, midi)), midiName(midi)).toBeLessThan(5);
    }
  });

  it('acerta corda dedilhada de E2 a E6 sem errar a oitava', () => {
    for (const midi of notes) {
      const samples = pluck({ sampleRate, frequency: midiToFrequency(midi), length });
      const pitch = detector.detect(samples);
      expect(pitch, midiName(midi)).not.toBeNull();
      expect(Math.abs(centsFromMidi(pitch!.frequency, midi)), midiName(midi)).toBeLessThan(12);
    }
  });

  it('acerta corda dedilhada com ruído (15 dB abaixo do sinal)', () => {
    for (const midi of notes) {
      const clean = pluck({ sampleRate, frequency: midiToFrequency(midi), length });
      const noisy = mix(clean, gaussianNoise(length, rms(clean) * 10 ** (-15 / 20), midi));
      const pitch = detector.detect(noisy);
      expect(pitch, midiName(midi)).not.toBeNull();
      expect(Math.abs(centsFromMidi(pitch!.frequency, midi)), midiName(midi)).toBeLessThan(20);
    }
  });

  it('acerta as cordas soltas com a fundamental 20 dB mais fraca', () => {
    for (const midi of STANDARD_TUNING) {
      const samples = pluck({
        sampleRate,
        frequency: midiToFrequency(midi),
        length,
        fundamentalGain: 0.1,
      });
      const pitch = detector.detect(samples);
      expect(pitch, midiName(midi)).not.toBeNull();
      expect(Math.abs(centsFromMidi(pitch!.frequency, midi)), midiName(midi)).toBeLessThan(15);
    }
  });

  it('não inventa nota em silêncio nem em ruído', () => {
    expect(detector.detect(new Float32Array(length))).toBeNull();
    for (let seed = 1; seed <= 50; seed++) {
      expect(detector.detect(gaussianNoise(length, 0.1, seed))).toBeNull();
    }
  });

  it('não inventa nota quando duas cordas soam juntas em trítono', () => {
    const samples = mix(
      pluck({ sampleRate, frequency: midiToFrequency(52), length, seed: 1 }),
      pluck({ sampleRate, frequency: midiToFrequency(58), length, seed: 2 }),
    );
    expect(detector.detect(samples)).toBeNull();
  });
});

describe('nomes de nota', () => {
  it('converte frequência em nota e desvio', () => {
    expect(describeFrequency(440)).toMatchObject({ midi: 69, name: 'A4' });
    expect(describeFrequency(82.41).name).toBe('E2');
    expect(describeFrequency(440 * 2 ** (20 / 1200)).cents).toBeCloseTo(20, 5);
  });
});
