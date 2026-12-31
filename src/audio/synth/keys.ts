/** Piano, piano elétrico e órgão. Módulo puro. */

import { addPartial, fade, filter, noise, normalize, saturate } from './dsp';

export function piano(frequency: number, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.round(4 * sampleRate));
  const random = noise(Math.round(frequency));
  const stiffness = 0.00035 * (frequency / 262); // corda dura: os harmônicos sobem um pouco
  for (let n = 1; n <= 28; n++) {
    const partial = frequency * n * Math.sqrt((1 + stiffness * n * n) / (1 + stiffness));
    if (partial > 9000) break;
    const strike = 0.25 + 0.75 * Math.abs(Math.sin((Math.PI * n) / 8.3)); // o martelo bate a 1/8 da corda
    const gain = (strike * Math.exp(-partial / 1500)) / Math.sqrt(n);
    const decay = 0.35 + frequency / 900 + partial / 1100;
    // Três cordas quase iguais: a soma cai depressa e depois sustenta, com batimento lento.
    const phase = Math.PI * random();
    addPartial(samples, sampleRate, partial, gain * 0.7, decay * 2.6, phase);
    addPartial(samples, sampleRate, partial * 1.0004, gain * 0.35, decay * 0.8, phase + 0.6 * random());
    addPartial(samples, sampleRate, partial * 0.9997, gain * 0.25, decay * 0.7, phase + 0.6 * random());
  }
  normalize(samples, 1);

  // Batida do martelo e da caixa.
  const knock = new Float32Array(Math.round(0.12 * sampleRate));
  for (let i = 0; i < knock.length; i++) knock[i] = random() * Math.exp((-55 * i) / sampleRate);
  filter(knock, sampleRate, 'grave', 900);
  filter(knock, sampleRate, 'agudo', 110);
  normalize(knock, 0.16);
  for (let i = 0; i < knock.length; i++) samples[i]! += knock[i]!;
  return normalize(fade(samples, sampleRate, 0.0015, 0.05), 0.8);
}

/**
 * Piano elétrico: uma haste vibra diante de um captador. Perto dele, a onda se deforma; por isso
 * o ataque é áspero e o final, quase um seno.
 */
export function electricPiano(frequency: number, sampleRate: number): Float32Array {
  const rod = new Float32Array(Math.round(4 * sampleRate));
  addPartial(rod, sampleRate, frequency, 0.42, 1 + frequency / 500);
  addPartial(rod, sampleRate, frequency * 1.0006, 0.2, 0.6 + frequency / 900);
  addPartial(rod, sampleRate, frequency * 7.1, 0.035, 14);
  addPartial(rod, sampleRate, frequency * 11.3, 0.012, 26);
  const samples = new Float32Array(rod.length);
  const flux = (x: number): number => 1 / (1 + (1.9 * (x + 0.28)) ** 2);
  let before = flux(0);
  for (let i = 0; i < rod.length; i++) {
    const now = flux(rod[i]!);
    samples[i] = now - before;
    before = now;
  }
  normalize(samples, 1);
  const random = noise(Math.round(frequency));
  for (let i = 0; i < 0.02 * sampleRate; i++) samples[i]! += 0.05 * random() * Math.exp((-220 * i) / sampleRate);
  saturate(samples, 1.2);
  filter(samples, sampleRate, 'pico', 250, 0.8, 2);
  filter(samples, sampleRate, 'grave', 5500);
  return normalize(fade(samples, sampleRate, 0.002, 0.05), 0.8);
}

/** Registros do órgão: 16', 5⅓', 8', 4', 2⅔' e 2'. */
const DRAWBARS = [
  { ratio: 0.5, gain: 0.4 },
  { ratio: 1.5, gain: 0.4 },
  { ratio: 1, gain: 1 },
  { ratio: 2, gain: 0.45 },
  { ratio: 3, gain: 0.22 },
  { ratio: 4, gain: 0.16 },
];

export function organ(frequency: number, sampleRate: number): Float32Array {
  const dry = new Float32Array(Math.round(4 * sampleRate));
  const random = noise(Math.round(frequency));
  for (const { ratio, gain } of DRAWBARS) {
    addPartial(dry, sampleRate, frequency * ratio, gain, 0, Math.PI * random());
  }
  addPartial(dry, sampleRate, frequency * 3, 0.5, 9); // percussão do terceiro harmônico
  for (let i = 0; i < 0.006 * sampleRate; i++) dry[i]! += 0.5 * random(); // contato da tecla

  // Coro da caixa giratória: o som direto somado a uma cópia cujo atraso oscila.
  const samples = new Float32Array(dry.length);
  for (let i = 0; i < dry.length; i++) {
    const turn = Math.sin((2 * Math.PI * 6.6 * i) / sampleRate);
    const position = i - (0.0011 + 0.00028 * turn) * sampleRate;
    const whole = Math.floor(position);
    const part = position - whole;
    const wet = whole >= 0 ? dry[whole]! * (1 - part) + dry[whole + 1]! * part : 0;
    samples[i] = (dry[i]! + 0.8 * wet) * (1 + 0.1 * turn);
  }
  normalize(samples, 1);
  saturate(samples, 1.6, 0.1);
  filter(samples, sampleRate, 'agudo', 70);
  filter(samples, sampleRate, 'grave', 4500);
  return normalize(fade(samples, sampleRate, 0.004, 0.05), 0.8);
}
