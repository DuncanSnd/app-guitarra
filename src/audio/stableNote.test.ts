import { describe, expect, it } from 'vitest';
import { heardVoice, median, percentile, toDb } from './level';
import { midiToFrequency, STANDARD_TUNING } from './note';
import { matchString, StableNoteTracker } from './stableNote';

describe('nota estável', () => {
  it('só confirma depois de leituras seguidas e próximas', () => {
    const tracker = new StableNoteTracker(4);
    const pitch = { frequency: 110, clarity: 0.95 };
    expect(tracker.push(pitch, -20)).toBeNull();
    expect(tracker.push(pitch, -20)).toBeNull();
    expect(tracker.push(null, -60)).toBeNull(); // interrompe a contagem
    for (let i = 0; i < 3; i++) expect(tracker.push(pitch, -20)).toBeNull();
    expect(tracker.push(pitch, -20)).toMatchObject({ frequency: 110, levelDb: -20 });
  });

  it('recomeça quando a nota muda e ignora leitura pouco confiável', () => {
    const tracker = new StableNoteTracker(2);
    expect(tracker.push({ frequency: 110, clarity: 0.95 }, -20)).toBeNull();
    expect(tracker.push({ frequency: 147, clarity: 0.95 }, -20)).toBeNull();
    expect(tracker.push({ frequency: 147, clarity: 0.5 }, -20)).toBeNull();
    expect(tracker.push({ frequency: 147, clarity: 0.95 }, -20)).toBeNull();
    expect(tracker.push({ frequency: 147, clarity: 0.95 }, -20)).not.toBeNull();
  });
});

describe('comparação com a corda pedida', () => {
  it('aceita corda desafinada, separa oitava e outra corda', () => {
    expect(matchString(midiToFrequency(40), 40)).toBe('corda');
    expect(matchString(midiToFrequency(38), 40)).toBe('corda');
    expect(matchString(midiToFrequency(52), 40)).toBe('oitava');
    expect(matchString(midiToFrequency(45), 40)).toBe('outra');
    expect(matchString(midiToFrequency(59), 55)).toBe('outra');
  });

  it('não confunde nenhuma corda solta com erro de oitava de outra', () => {
    for (const asked of STANDARD_TUNING) {
      for (const played of STANDARD_TUNING) {
        expect(matchString(midiToFrequency(played), asked)).toBe(played === asked ? 'corda' : 'outra');
      }
    }
  });
});

describe('níveis', () => {
  it('converte para dBFS e calcula percentis', () => {
    expect(toDb(1)).toBe(0);
    expect(toDb(0)).toBe(-120);
    expect(median([3, 1, 2])).toBe(2);
    expect(percentile([0, 10], 0.9)).toBeCloseTo(9);
  });

  it('só diz que ouviu a voz quando ela sobe acima do silêncio', () => {
    expect(heardVoice(-70, -40)).toBe(true);
    expect(heardVoice(-45, -42)).toBe(false);
    expect(heardVoice(-120, -90)).toBe(false);
  });
});
