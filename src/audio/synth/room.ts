/** Resposta de uma sala pequena, em dois canais, para o som não parecer sair de dentro do fone. */

import { filter, noise } from './dsp';

export function renderRoom(sampleRate: number): [Float32Array, Float32Array] {
  const side = (seed: number): Float32Array => {
    const random = noise(seed);
    const samples = new Float32Array(Math.round(0.6 * sampleRate));
    // Cauda: começa depois das primeiras paredes e cai 60 dB em meio segundo.
    for (let i = Math.round(0.012 * sampleRate); i < samples.length; i++) {
      samples[i] = 0.35 * random() * Math.exp((-13.5 * i) / sampleRate);
    }
    filter(samples, sampleRate, 'grave', 5500);
    for (let echo = 0; echo < 9; echo++) {
      const t = 0.004 + 0.0034 * echo + 0.0012 * random();
      samples[Math.round(t * sampleRate)]! += (echo % 2 === 0 ? 0.8 : -0.7) * Math.exp(-45 * t);
    }
    return filter(samples, sampleRate, 'agudo', 180);
  };
  return [side(701), side(809)];
}
