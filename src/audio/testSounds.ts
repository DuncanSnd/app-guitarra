/** Sons sintetizados da prova de áudio. Sem samples nem dependências. */

import { midiToFrequency } from './note';

function addTone(
  target: Float32Array,
  sampleRate: number,
  midi: number,
  start: number,
  duration: number,
  amplitude: number,
  decay: number,
): void {
  const frequency = midiToFrequency(midi);
  const first = Math.round(start * sampleRate);
  const count = Math.min(Math.round(duration * sampleRate), target.length - first);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const edge = Math.min(1, i / (0.002 * sampleRate), (count - i) / (0.01 * sampleRate));
    let value = 0;
    for (let harmonic = 1; harmonic <= 6; harmonic++) {
      if (frequency * harmonic > sampleRate * 0.45) break;
      value += Math.sin(2 * Math.PI * frequency * harmonic * t) / harmonic ** 1.5;
    }
    target[first + i]! += amplitude * edge * Math.exp(-decay * t) * value;
  }
}

/**
 * Quatro segundos com acordes, grave e chimbal alternando entre os lados.
 * O chimbal é o que denuncia a queda para qualidade de ligação telefônica.
 */
export function createQualitySample(sampleRate: number): [Float32Array, Float32Array] {
  const length = Math.round(sampleRate * 4);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const music = new Float32Array(length);

  const chords = [
    [45, 57, 60, 64, 72],
    [41, 57, 60, 65, 72],
    [43, 55, 59, 62, 71],
    [45, 57, 60, 64, 76],
  ];
  chords.forEach((notes, index) => {
    for (const midi of notes) addTone(music, sampleRate, midi, index, 0.98, 0.07, 2.2);
  });

  let previous = 0;
  let seed = 1;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  const step = sampleRate / 4;
  for (let i = 0; i < length; i++) {
    const noise = random();
    const bright = noise - previous; // passa-altas simples
    previous = noise;
    const inStep = i % step;
    const hat = 0.11 * bright * Math.exp((-inStep / sampleRate) * 45);
    const onLeft = Math.floor(i / step) % 2 === 0;
    left[i] = music[i]! + (onLeft ? hat : 0);
    right[i] = music[i]! + (onLeft ? 0 : hat);
  }
  return [left, right];
}

/** Três notas curtas (C, E, G): se o Bluetooth "dormiu", a primeira chega cortada. */
export function createThreeNotes(sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.round(sampleRate * 0.7));
  [72, 76, 79].forEach((midi, index) => {
    addTone(samples, sampleRate, midi, index * 0.2, 0.15, 0.3, 6);
  });
  return samples;
}

/** Ruído muito baixo, em repetição, para a conexão Bluetooth não dormir. */
export function createKeepAlive(sampleRate: number): Float32Array {
  const samples = new Float32Array(sampleRate);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * 0.0004;
  return samples;
}
