import { expect, test } from 'vitest';
import { initialBacking, initialMetronome, parseBacking, parseMetronome, type BackingState } from './settings';

test('recupera o que foi salvo', () => {
  const metronome = { bpm: 132, accents: ['forte', 'mudo', 'normal'] as const, subdivision: 'tercinas', volume: 40 };
  expect(parseMetronome(JSON.stringify(metronome))).toEqual(metronome);

  const backing: BackingState = {
    progressionId: 'blues',
    pitch: 4,
    styleId: 'funk',
    bpm: 101,
    minutes: 0,
    scaleId: 'pent-menor',
    timbre: 'piano',
    kit: 'sintetizados',
    volumes: { bateria: 10, baixo: 20, harmonia: 0, metronomo: 100 },
    position: 4,
  };
  expect(parseBacking(JSON.stringify(backing))).toEqual(backing);
});

test('dado ausente, quebrado ou fora do limite volta a um valor válido', () => {
  for (const text of [null, '{', 'null', '[]', '7']) {
    expect(parseMetronome(text)).toEqual(initialMetronome);
    expect(parseBacking(text)).toEqual(initialBacking);
  }
  expect(parseMetronome('{"bpm":9999,"accents":[],"volume":-3}')).toEqual({ ...initialMetronome, bpm: 240 });
  // A escala precisa ser uma das sugeridas para a progressão.
  expect(parseBacking('{"progressionId":"cmaj7-d","scaleId":"blues"}')).toMatchObject({
    scaleId: 'lidio',
    pitch: 0,
    styleId: 'bossa',
    bpm: 120,
  });
});
