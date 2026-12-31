import { expect, test } from 'vitest';
import { initialState, parseState, type ExplorerState } from './state';

test('recupera o que foi salvo', () => {
  const saved: ExplorerState = {
    rootPitch: 5,
    patternId: 'maior',
    position: null,
    above: true,
    system: '3-por-corda',
    labels: 'graus',
    naming: 'solfejo',
    frets: 24,
    chord: { rootPitch: 10, patternId: 'maj7' },
  };
  expect(parseState(JSON.stringify(saved))).toEqual(saved);
});

test('dado ausente, quebrado ou desconhecido volta ao padrão', () => {
  expect(parseState(null)).toEqual(initialState);
  expect(parseState('{')).toEqual(initialState);
  expect(parseState('null')).toEqual(initialState);
  expect(
    parseState('{"rootPitch":99,"patternId":"x","position":12,"frets":3,"chord":{"rootPitch":0,"patternId":"maior"}}'),
  ).toEqual(initialState);
});
