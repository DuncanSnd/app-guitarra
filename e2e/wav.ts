import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { midiToFrequency } from '../src/audio/note';
import { gaussianNoise, pluck } from '../src/audio/testSignals';

/** Grava um WAV mono de 16 bits para o Chrome usar como microfone falso. */
export function writeWav(name: string, samples: Float32Array, sampleRate: number): string {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(sampleRate, 24);
  data.writeUInt32LE(sampleRate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2),
  );
  const folder = join(tmpdir(), 'app-guitarra-e2e');
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${name}-${process.pid}.wav`);
  writeFileSync(path, data);
  return path;
}

/** Notas dedilhadas em sequência, em 44,1 kHz como o MINI-X. */
export function pluckedSequence(midis: readonly number[], secondsEach: number): Float32Array {
  const sampleRate = 44100;
  const each = Math.round(sampleRate * secondsEach);
  const result = new Float32Array(each * midis.length);
  midis.forEach((midi, index) => {
    result.set(pluck({ sampleRate, frequency: midiToFrequency(midi), length: each }), index * each);
  });
  return result;
}

/** Cinco segundos de ruído quase inaudível e cinco no nível pedido. */
export function quietThenLoud(loud: number): Float32Array {
  const half = 44100 * 5;
  const samples = new Float32Array(half * 2);
  samples.set(gaussianNoise(half, 0.0005, 3), 0);
  samples.set(gaussianNoise(half, loud, 5), half);
  return samples;
}

export const fakeMicrophone = (path: string): string[] => [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${path}`,
];
