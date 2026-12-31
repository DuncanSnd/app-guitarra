import { describe, expect, it } from 'vitest';
import { analyzeEcho, createClick } from './echo';
import { gaussianNoise, mix } from './testSignals';

const sampleRate = 44100;
const click = createClick(sampleRate);
const clickTimes = Array.from({ length: 8 }, (_, i) => 10.3 + i * 0.9);
const recordingStart = 10;
const length = Math.round(sampleRate * 8.5);

function withReturn(delay: number, gain: number, jitter = 0): Float32Array {
  const recording = new Float32Array(length);
  clickTimes.forEach((time, index) => {
    const offset = delay + (index % 2 === 0 ? jitter : -jitter);
    const start = Math.round((time - recordingStart + offset) * sampleRate);
    click.forEach((value, i) => {
      if (start + i < length) recording[start + i]! += value * gain;
    });
  });
  return recording;
}

const analyze = (recording: Float32Array) =>
  analyzeEcho({ recording, recordingStart, sampleRate, click, clickTimes });

describe('retorno do clique', () => {
  it('reconhece retorno interno e mede o atraso', () => {
    const result = analyze(withReturn(0.062, 0.5));
    expect(result.verdict).toBe('interno');
    expect(result.detected).toBe(8);
    expect(result.delayMs).toBeCloseTo(62, 0);
    expect(result.gainDb).toBeCloseTo(-6, 0);
  });

  it('reconhece retorno invertido', () => {
    expect(analyze(withReturn(0.03, -0.3)).verdict).toBe('interno');
  });

  it('reconhece retorno fraco, com ruído e pequena variação de atraso', () => {
    const result = analyze(mix(withReturn(0.21, 0.05, 0.002), gaussianNoise(length, 0.012)));
    expect(result.verdict).toBe('alterado');
    expect(result.detected).toBeGreaterThanOrEqual(6);
    expect(result.delayMs).toBeGreaterThan(205);
    expect(result.delayMs).toBeLessThan(215);
  });

  it('diz "não" em silêncio digital e em ruído', () => {
    expect(analyze(new Float32Array(length)).verdict).toBe('nao');
    for (let seed = 1; seed <= 3; seed++) {
      expect(analyze(gaussianNoise(length, 0.05, seed)).verdict).toBe('nao');
    }
  });

  it('não chama de retorno um som isolado parecido com o clique', () => {
    const recording = new Float32Array(length);
    recording.set(click, sampleRate * 2);
    expect(analyze(recording).verdict).toBe('nao');
  });
});
