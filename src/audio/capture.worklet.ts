/**
 * Captura da entrada na linha de execução de áudio: nível, altura e, quando
 * pedido, as amostras com o instante exato no relógio do AudioContext.
 */

import { PitchDetector, type Pitch } from './pitch';

declare const currentFrame: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

export interface CaptureFrame {
  /** Índice, no relógio do AudioContext, da primeira amostra do bloco. */
  startFrame: number;
  length: number;
  /** RMS por canal (1 ou 2 canais). */
  rms: number[];
  peak: number;
  /** Fração de amostras exatamente iguais a zero: indica noise gate ou falta de sinal. */
  zeros: number;
  pitch: Pitch | null;
  samples?: Float32Array[];
}

export interface CaptureCommand {
  record: boolean;
}

const HOP = 1024;

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly detector = new PitchDetector(sampleRate);
  private readonly history = [0, 1].map(() => new Float32Array(this.detector.windowSize));
  private readonly hop = [0, 1].map(() => new Float32Array(HOP));
  private filled = 0;
  private channels = 1;
  private recording = false;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<CaptureCommand>) => {
      this.recording = event.data.record;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0];
    const first = input?.[0];
    if (!input || !first) return true; // nenhuma entrada ligada

    this.channels = Math.min(2, input.length);
    for (let channel = 0; channel < 2; channel++) {
      this.hop[channel]!.set(input[channel] ?? first, this.filled);
    }
    this.filled += first.length;
    if (this.filled >= HOP) {
      this.flush(currentFrame + first.length - HOP);
      this.filled = 0;
    }
    return true;
  }

  private flush(startFrame: number): void {
    const rms: number[] = [];
    let peak = 0;
    let zeros = 0;
    for (let channel = 0; channel < this.channels; channel++) {
      let sum = 0;
      for (const value of this.hop[channel]!) {
        sum += value * value;
        peak = Math.max(peak, Math.abs(value));
        if (value === 0) zeros++;
      }
      rms.push(Math.sqrt(sum / HOP));
    }

    this.history.forEach((history, channel) => {
      history.copyWithin(0, HOP);
      history.set(this.hop[channel]!, history.length - HOP);
    });
    const loudest = this.channels === 2 && rms[1]! > rms[0]! ? 1 : 0;

    const frame: CaptureFrame = {
      startFrame,
      length: HOP,
      rms,
      peak,
      zeros: zeros / (HOP * this.channels),
      pitch: this.detector.detect(this.history[loudest]!),
    };
    if (this.recording) {
      frame.samples = this.hop.slice(0, this.channels).map((samples) => samples.slice());
      this.port.postMessage(frame, frame.samples.map((samples) => samples.buffer));
    } else {
      this.port.postMessage(frame);
    }
  }
}

registerProcessor('capture', CaptureProcessor);
