/**
 * Verifica se o clique do app volta pela entrada, e com quanto atraso.
 *
 * Compara a gravação com o clique enviado (correlação normalizada). Um retorno
 * de verdade aparece sempre no mesmo atraso; ruído aparece em atrasos aleatórios.
 */

import { median } from './level';

export type EchoVerdict = 'interno' | 'alterado' | 'nao' | 'inconclusivo';

export interface EchoResult {
  sent: number;
  detected: number;
  verdict: EchoVerdict;
  /** Do agendamento no relógio do AudioContext até a chegada pela entrada. */
  delayMs: number | null;
  /** Diferença entre o maior e o menor atraso. */
  spreadMs: number | null;
  similarity: number | null;
  /** Nível do retorno em relação ao clique enviado. */
  gainDb: number | null;
}

export interface EchoInput {
  recording: Float32Array;
  /** Instante, no relógio do AudioContext, da primeira amostra gravada. */
  recordingStart: number;
  sampleRate: number;
  click: Float32Array;
  clickTimes: readonly number[];
  maxDelay?: number;
}

interface Hit {
  lag: number;
  similarity: number;
  gain: number;
}

const CLUSTER_SECONDS = 0.008;
const MIN_SIMILARITY = 0.25;

/** Clique curto em forma de varredura: soa como um estalo e é fácil de reconhecer. */
export function createClick(sampleRate: number, amplitude = 0.7): Float32Array {
  const duration = 0.025;
  const length = Math.round(sampleRate * duration);
  const samples = new Float32Array(length);
  const from = 1200;
  const to = Math.min(5000, sampleRate * 0.4);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const phase = 2 * Math.PI * (from * t + ((to - from) * t * t) / (2 * duration));
    const attack = Math.min(1, i / (sampleRate * 0.001));
    const release = Math.cos((Math.PI / 2) * (i / length)) ** 2;
    samples[i] = amplitude * attack * release * Math.sin(phase);
  }
  return samples;
}

function bestHit(
  recording: Float32Array,
  click: Float32Array,
  clickEnergy: number,
  from: number,
  to: number,
): Hit | null {
  const size = click.length;
  const start = Math.max(0, Math.floor(from));
  const end = Math.min(recording.length - size, Math.ceil(to));
  if (end < start) return null;

  let energy = 0;
  for (let i = 0; i < size; i++) energy += recording[start + i]! ** 2;

  let best: Hit | null = null;
  for (let position = start; position <= end; position++) {
    if (position > start) {
      energy += recording[position + size - 1]! ** 2 - recording[position - 1]! ** 2;
    }
    if (energy < 1e-10) continue; // silêncio digital
    let dot = 0;
    for (let i = 0; i < size; i++) dot += recording[position + i]! * click[i]!;
    const similarity = Math.abs(dot) / Math.sqrt(energy * clickEnergy);
    if (!best || similarity > best.similarity) {
      best = { lag: position, similarity: Math.min(1, similarity), gain: Math.abs(dot) / clickEnergy };
    }
  }
  return best;
}

export function analyzeEcho(input: EchoInput): EchoResult {
  const { recording, recordingStart, sampleRate, click, clickTimes, maxDelay = 0.8 } = input;
  const none = (verdict: EchoVerdict, detected = 0): EchoResult => ({
    sent: clickTimes.length,
    detected,
    verdict,
    delayMs: null,
    spreadMs: null,
    similarity: null,
    gainDb: null,
  });
  if (clickTimes.length === 0 || recording.length < click.length) return none('inconclusivo');

  let clickEnergy = 0;
  for (const value of click) clickEnergy += value * value;

  const origins = clickTimes.map((time) => (time - recordingStart) * sampleRate);
  const window = maxDelay * sampleRate;
  const cluster = CLUSTER_SECONDS * sampleRate;

  const lags = origins.map((origin) => {
    const hit = bestHit(recording, click, clickEnergy, origin, origin + window);
    return hit && hit.similarity >= MIN_SIMILARITY ? hit.lag - origin : null;
  });

  // Atraso com o qual mais cliques concordam.
  let consensus: number | null = null;
  let support = 0;
  for (const lag of lags) {
    if (lag === null) continue;
    const close = lags.filter((other) => other !== null && Math.abs(other - lag) <= cluster);
    if (close.length > support) {
      support = close.length;
      consensus = median(close as number[]);
    }
  }
  if (consensus === null || support < 3) return none('nao');

  // Segunda passada: procura cada clique só perto do atraso comum.
  const center = consensus;
  const hits = origins.flatMap((origin) => {
    const hit = bestHit(
      recording,
      click,
      clickEnergy,
      origin + center - cluster,
      origin + center + cluster,
    );
    return hit && hit.similarity >= MIN_SIMILARITY ? [{ ...hit, lag: hit.lag - origin }] : [];
  });

  const fraction = hits.length / clickTimes.length;
  if (fraction < 0.4) return none('nao', hits.length);

  const similarity = median(hits.map((hit) => hit.similarity));
  const delays = hits.map((hit) => (hit.lag / sampleRate) * 1000);
  return {
    sent: clickTimes.length,
    detected: hits.length,
    verdict: fraction < 0.75 ? 'inconclusivo' : similarity >= 0.9 ? 'interno' : 'alterado',
    delayMs: median(delays),
    spreadMs: Math.max(...delays) - Math.min(...delays),
    similarity,
    gainDb: 20 * Math.log10(median(hits.map((hit) => hit.gain))),
  };
}
