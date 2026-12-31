/** Sinais sintéticos usados só nos testes automatizados. */

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

export function gaussianNoise(length: number, rms: number, seed = 7): Float32Array {
  const random = seededRandom(seed);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    samples[i] = rms * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  }
  return samples;
}

export interface PluckOptions {
  sampleRate: number;
  frequency: number;
  length: number;
  /** Ganho da fundamental; valores baixos imitam o microfone do celular no grave. */
  fundamentalGain?: number;
  seed?: number;
}

/** Corda dedilhada: harmônicos com fases variadas, decaimento e leve inarmonicidade. */
export function pluck(options: PluckOptions): Float32Array {
  const { sampleRate, frequency, length, fundamentalGain = 1, seed = 3 } = options;
  const random = seededRandom(seed);
  const samples = new Float32Array(length);
  for (let harmonic = 1; harmonic <= 12; harmonic++) {
    const partial = frequency * harmonic * Math.sqrt(1 + 0.00005 * harmonic * harmonic);
    if (partial > sampleRate * 0.45) break;
    const phase = 2 * Math.PI * random();
    const gain = (harmonic === 1 ? fundamentalGain : 1) / harmonic;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      samples[i]! += 0.2 * gain * Math.exp(-t * (1 + harmonic * 0.4)) * Math.sin(2 * Math.PI * partial * t + phase);
    }
  }
  return samples;
}

export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return Math.sqrt(sum / samples.length);
}

export function mix(...signals: Float32Array[]): Float32Array {
  const result = new Float32Array(Math.max(...signals.map((signal) => signal.length)));
  for (const signal of signals) signal.forEach((value, i) => (result[i]! += value));
  return result;
}
