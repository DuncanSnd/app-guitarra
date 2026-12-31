/** Peças comuns da síntese: ruído, filtros e nível. Módulo puro. */

export type Random = () => number;

/** Ruído de -1 a 1, repetível: o mesmo som sai igual em todo aparelho. */
export function noise(seed = 1): Random {
  let state = (seed * 20_011) % 2_147_483_647;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state / 2_147_483_647) * 2 - 1;
  };
}

export type FilterType = 'grave' | 'agudo' | 'faixa' | 'pico';

/**
 * Filtro de segunda ordem, no próprio vetor. `grave` deixa passar os graves; `agudo`, os agudos;
 * `faixa`, só a região; `pico` reforça ou atenua a região em `db`.
 */
export function filter(
  samples: Float32Array,
  sampleRate: number,
  type: FilterType,
  frequency: number,
  q = 0.707,
  db = 0,
): Float32Array {
  const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const gain = 10 ** (db / 40);
  let b: [number, number, number];
  let a: [number, number, number] = [1 + alpha, -2 * cos, 1 - alpha];
  switch (type) {
    case 'grave':
      b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
      break;
    case 'agudo':
      b = [(1 + cos) / 2, -1 - cos, (1 + cos) / 2];
      break;
    case 'faixa':
      b = [alpha, 0, -alpha];
      break;
    case 'pico':
      b = [1 + alpha * gain, -2 * cos, 1 - alpha * gain];
      a = [1 + alpha / gain, -2 * cos, 1 - alpha / gain];
  }
  const [b0, b1, b2] = b.map((value) => value / a[0]) as [number, number, number];
  const a1 = a[1] / a[0];
  const a2 = a[2] / a[0];
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    samples[i] = y;
  }
  return samples;
}

export function normalize(samples: Float32Array, peak: number): Float32Array {
  let highest = 0;
  for (const value of samples) highest = Math.max(highest, Math.abs(value));
  if (highest > 0) for (let i = 0; i < samples.length; i++) samples[i]! *= peak / highest;
  return samples;
}

/** Saturação suave. `bias` desloca a onda e cria harmônicos pares, como em uma válvula. */
export function saturate(samples: Float32Array, drive: number, bias = 0): Float32Array {
  const rest = Math.tanh(bias);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(drive * samples[i]! + bias) - rest;
  return samples;
}

/** Entrada e saída suaves, em segundos, para não estalar. */
export function fade(samples: Float32Array, sampleRate: number, rise: number, fall: number): Float32Array {
  const up = Math.max(1, rise * sampleRate);
  const down = Math.max(1, fall * sampleRate);
  for (let i = 0; i < samples.length; i++) {
    const level = Math.min(1, i / up, (samples.length - 1 - i) / down);
    if (level < 1) samples[i]! *= level;
  }
  return samples;
}

/**
 * Soma um seno que some aos poucos. Um oscilador recursivo evita calcular um seno por amostra,
 * e o parcial para quando já não se ouve.
 */
export function addPartial(
  target: Float32Array,
  sampleRate: number,
  frequency: number,
  gain: number,
  decay: number,
  phase = 0,
): void {
  if (frequency > sampleRate * 0.45) return;
  const step = (2 * Math.PI * frequency) / sampleRate;
  const loss = Math.exp(-decay / sampleRate);
  const length = decay > 0 ? Math.min(target.length, Math.ceil((8 / decay) * sampleRate)) : target.length;
  const a = 2 * loss * Math.cos(step);
  const b = loss * loss;
  let current = gain * Math.sin(phase);
  let previous = (gain * Math.sin(phase - step)) / loss;
  for (let i = 0; i < length; i++) {
    target[i]! += current;
    const next = a * current - b * previous;
    previous = current;
    current = next;
  }
}
