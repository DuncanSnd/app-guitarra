/**
 * Detecção de altura monofônica pelo método MPM (McLeod Pitch Method).
 *
 * Módulo puro: roda igual no AudioWorklet e nos testes. Não supõe 48 kHz.
 * A "clareza" (0 a 1) é a altura do pico escolhido da NSDF e serve de
 * confiança: ruído dá valores baixos, nota limpa dá valores próximos de 1.
 */

export interface Pitch {
  frequency: number;
  clarity: number;
}

export interface PitchOptions {
  minFrequency: number;
  maxFrequency: number;
  /** Abaixo disto, não há nota: o app mostra "sem nota", nunca um palpite. */
  minClarity: number;
  /** RMS mínimo (linear) para tentar detectar. */
  minRms: number;
  /** Fração do maior pico que um pico anterior precisa atingir para ser o período. */
  peakRatio: number;
}

export const DEFAULT_PITCH_OPTIONS: PitchOptions = {
  minFrequency: 62, // D grave com referência 420 Hz, ainda frouxo; acima do zumbido de 60 Hz da rede
  maxFrequency: 1500,
  minClarity: 0.8,
  minRms: 0.0005, // cerca de -66 dBFS
  peakRatio: 0.9,
};

/** Janela de pelo menos 42 ms (mais de 3 períodos do E grave), em potência de 2. */
export function windowSizeFor(sampleRate: number): number {
  let size = 256;
  while (size < sampleRate * 0.042) size *= 2;
  return size;
}

export class PitchDetector {
  readonly windowSize: number;
  private readonly options: PitchOptions;
  private readonly minLag: number;
  private readonly maxLag: number;
  private readonly centered: Float32Array;
  private readonly nsdf: Float32Array;

  constructor(
    private readonly sampleRate: number,
    options: Partial<PitchOptions> = {},
  ) {
    this.options = { ...DEFAULT_PITCH_OPTIONS, ...options };
    this.windowSize = windowSizeFor(sampleRate);
    this.minLag = Math.floor(sampleRate / this.options.maxFrequency);
    this.maxLag = Math.min(
      Math.ceil(sampleRate / this.options.minFrequency) + 1,
      this.windowSize - 2,
    );
    this.centered = new Float32Array(this.windowSize);
    this.nsdf = new Float32Array(this.maxLag + 1);
  }

  /** `samples` precisa ter pelo menos `windowSize` amostras; usa as primeiras. */
  detect(samples: Float32Array): Pitch | null {
    const size = this.windowSize;
    if (samples.length < size) return null;

    let mean = 0;
    for (let i = 0; i < size; i++) mean += samples[i]!;
    mean /= size;

    let energy = 0;
    for (let i = 0; i < size; i++) {
      const value = samples[i]! - mean;
      this.centered[i] = value;
      energy += value * value;
    }
    if (Math.sqrt(energy / size) < this.options.minRms) return null;

    this.computeNsdf(energy);
    return this.pickPeak();
  }

  private computeNsdf(energy: number): void {
    const x = this.centered;
    const size = this.windowSize;
    let normalizer = 2 * energy;
    for (let lag = 0; lag <= this.maxLag; lag++) {
      if (lag > 0) {
        const head = x[lag - 1]!;
        const tail = x[size - lag]!;
        normalizer -= head * head + tail * tail;
      }
      let correlation = 0;
      const limit = size - lag;
      for (let i = 0; i < limit; i++) correlation += x[i]! * x[i + lag]!;
      this.nsdf[lag] = normalizer > 1e-12 ? (2 * correlation) / normalizer : 0;
    }
  }

  private pickPeak(): Pitch | null {
    const n = this.nsdf;
    let lag = 1;
    while (lag < this.maxLag && n[lag]! > 0) lag++; // descarta o pico do atraso zero

    // Maior ponto de cada região positiva.
    const peaks: number[] = [];
    let highest = 0;
    let current = -1;
    for (; lag < this.maxLag; lag++) {
      if (n[lag]! > 0) {
        if (current < 0 || n[lag]! > n[current]!) current = lag;
      } else if (current >= 0) {
        peaks.push(current);
        highest = Math.max(highest, n[current]!);
        current = -1;
      }
    }
    // Região ainda aberta no fim: só vale se já passou do topo.
    if (current >= 0 && current < this.maxLag - 1) {
      peaks.push(current);
      highest = Math.max(highest, n[current]!);
    }

    const threshold = highest * this.options.peakRatio;
    const chosen = peaks.find((peak) => n[peak]! >= threshold);
    if (chosen === undefined || chosen < this.minLag) return null;

    const before = n[chosen - 1]!;
    const at = n[chosen]!;
    const after = n[chosen + 1]!;
    const curvature = before - 2 * at + after;
    const shift = curvature === 0 ? 0 : (0.5 * (before - after)) / curvature;
    const clarity = Math.min(1, at - 0.25 * (before - after) * shift);
    if (clarity < this.options.minClarity) return null;

    const frequency = this.sampleRate / (chosen + shift);
    if (frequency < this.options.minFrequency || frequency > this.options.maxFrequency) return null;
    return { frequency, clarity };
  }
}
