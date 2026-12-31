/** Medidas de nível. Tudo em dBFS: 0 é o máximo digital. */

export const SILENCE_DB = -120;

export function toDb(linear: number): number {
  return linear > 1e-6 ? 20 * Math.log10(linear) : SILENCE_DB;
}

export function percentile(values: readonly number[], fraction: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low]! + (sorted[high]! - sorted[low]!) * (position - low);
}

export function median(values: readonly number[]): number {
  return percentile(values, 0.5);
}

/** A entrada "ouviu" a voz se subiu bem acima do silêncio e passou de um piso absoluto. */
export function heardVoice(silenceDb: number, voiceDb: number): boolean {
  return voiceDb > Math.max(silenceDb + 10, -60);
}
