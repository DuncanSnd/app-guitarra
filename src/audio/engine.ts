import workletUrl from './capture.worklet.ts?worker&url';
import type { CaptureCommand, CaptureFrame } from './capture.worklet';

export interface InputInfo {
  label: string;
  deviceId: string;
  /** O navegador abriu um dispositivo diferente do escolhido. */
  differentFromRequested: boolean;
  /** `null` quando o navegador não informa. */
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  sampleRate: number | null;
  channelCount: number | null;
}

export interface OutputInfo {
  sampleRate: number;
  baseLatencyMs: number;
  outputLatencyMs: number | null;
  canChoose: boolean;
}

export interface Recording {
  channels: Float32Array[];
  /** Instante da primeira amostra, no relógio do AudioContext. */
  startTime: number;
}

type FrameListener = (frame: CaptureFrame) => void;

type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> };

export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Toda saída passa pelo Web Audio: é a única que o Chrome do Android deixa redirecionar. */
export class AudioEngine {
  private readonly listeners = new Set<FrameListener>();
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  onInputEnded: (() => void) | null = null;

  private constructor(
    readonly context: SinkContext,
    private readonly capture: AudioWorkletNode,
  ) {
    capture.port.onmessage = (event: MessageEvent<CaptureFrame>) => {
      for (const listener of this.listeners) listener(event.data);
    };
    // O nó precisa estar ligado à saída para ser processado; o ganho zero o silencia.
    const mute = context.createGain();
    mute.gain.value = 0;
    capture.connect(mute).connect(context.destination);
  }

  /** Chamar dentro de um toque: o navegador só libera som depois de um gesto. */
  static async create(): Promise<AudioEngine> {
    const context: SinkContext = new AudioContext({ latencyHint: 'interactive' });
    try {
      await context.audioWorklet.addModule(workletUrl);
      const capture = new AudioWorkletNode(context, 'capture', { channelCountMode: 'max' });
      await context.resume();
      return new AudioEngine(context, capture);
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  async dispose(): Promise<void> {
    this.closeInput();
    this.listeners.clear();
    if (this.context.state !== 'closed') await this.context.close();
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async openInput(deviceId?: string): Promise<InputInfo> {
    this.closeInput();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
    });
    const track = stream.getAudioTracks()[0];
    if (!track) throw new DOMException('Sem trilha de áudio', 'NotFoundError');

    this.stream = stream;
    this.source = this.context.createMediaStreamSource(stream);
    this.source.connect(this.capture);
    track.addEventListener('ended', () => {
      if (this.stream !== stream) return;
      this.closeInput();
      this.onInputEnded?.();
    });
    await this.context.resume();

    const settings = track.getSettings();
    return {
      label: track.label || 'Entrada sem nome',
      deviceId: settings.deviceId ?? '',
      differentFromRequested: Boolean(deviceId && settings.deviceId && settings.deviceId !== deviceId),
      echoCancellation: typeof settings.echoCancellation === 'boolean' ? settings.echoCancellation : null,
      noiseSuppression: settings.noiseSuppression ?? null,
      autoGainControl: settings.autoGainControl ?? null,
      sampleRate: settings.sampleRate ?? null,
      channelCount: settings.channelCount ?? null,
    };
  }

  closeInput(): void {
    this.source?.disconnect();
    this.source = null;
    const stream = this.stream;
    this.stream = null;
    stream?.getTracks().forEach((track) => track.stop());
  }

  get hasInput(): boolean {
    return this.stream !== null;
  }

  outputInfo(): OutputInfo {
    const { context } = this;
    return {
      sampleRate: context.sampleRate,
      baseLatencyMs: context.baseLatency * 1000,
      outputLatencyMs: context.outputLatency ? context.outputLatency * 1000 : null,
      canChoose: typeof context.setSinkId === 'function',
    };
  }

  async setOutput(deviceId: string): Promise<void> {
    await this.context.setSinkId?.(deviceId);
  }

  /** Agenda no relógio do AudioContext. `when` omitido toca o quanto antes. */
  async play(
    channels: Float32Array[],
    options: { when?: number; loop?: boolean } = {},
  ): Promise<{ startTime: number; ended: Promise<void>; stop: () => void }> {
    await this.context.resume();
    const buffer = this.context.createBuffer(
      channels.length,
      channels[0]!.length,
      this.context.sampleRate,
    );
    channels.forEach((samples, index) => buffer.getChannelData(index).set(samples));
    const node = this.context.createBufferSource();
    node.buffer = buffer;
    node.loop = options.loop ?? false;
    node.connect(this.context.destination);
    const startTime = Math.max(options.when ?? 0, this.context.currentTime + 0.05);
    const ended = new Promise<void>((resolve) => {
      node.onended = () => {
        node.disconnect();
        resolve();
      };
    });
    node.start(startTime);
    return { startTime, ended, stop: () => node.stop() };
  }

  /** Grava a entrada por `seconds`. Falha se nada chegar, em vez de esperar para sempre. */
  async record(seconds: number): Promise<Recording> {
    const wanted = Math.round(seconds * this.context.sampleRate);
    const frames: CaptureFrame[] = [];
    let received = 0;
    const command = (record: boolean): void =>
      this.capture.port.postMessage({ record } satisfies CaptureCommand);

    let unsubscribe = (): void => {};
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error('A entrada parou de enviar áudio durante o teste.')),
          seconds * 1000 + 4000,
        );
        unsubscribe = this.onFrame((frame) => {
          if (!frame.samples) return;
          frames.push(frame);
          received += frame.length;
          if (received >= wanted) {
            clearTimeout(timeout);
            resolve();
          }
        });
        command(true);
      });
    } finally {
      command(false);
      unsubscribe();
    }

    const first = frames[0]!;
    const channelCount = Math.min(...frames.map((frame) => frame.samples!.length));
    const total = frames.at(-1)!.startFrame + frames.at(-1)!.length - first.startFrame;
    const channels = Array.from({ length: channelCount }, () => new Float32Array(total));
    for (const frame of frames) {
      channels.forEach((channel, index) =>
        channel.set(frame.samples![index]!, frame.startFrame - first.startFrame),
      );
    }
    return { channels, startTime: first.startFrame / this.context.sampleRate };
  }

  /** Coleta só nível e altura por `seconds`. */
  async collect(seconds: number): Promise<CaptureFrame[]> {
    const frames: CaptureFrame[] = [];
    const unsubscribe = this.onFrame((frame) => frames.push(frame));
    await wait(seconds * 1000);
    unsubscribe();
    return frames;
  }
}

export async function listDevices(): Promise<{ inputs: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const known = devices.filter((device) => device.deviceId !== '');
  return {
    inputs: known.filter((device) => device.kind === 'audioinput'),
    outputs: known.filter((device) => device.kind === 'audiooutput'),
  };
}

export function describeInputError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
      return 'O navegador não tem permissão para usar o microfone. Toque no ícone ao lado do endereço, libere o microfone e tente de novo.';
    case 'NotFoundError':
      return 'Nenhuma entrada de áudio foi encontrada. Confira o cabo e se o MINI-X está ligado.';
    case 'NotReadableError':
      return 'A entrada existe, mas outro programa está usando ou o sistema a bloqueou. Feche outros apps de áudio e tente de novo.';
    case 'OverconstrainedError':
      return 'A entrada escolhida não está mais disponível. Escolha outra na lista.';
    default:
      return `Não consegui abrir a entrada: ${error instanceof Error ? error.message : String(error)}`;
  }
}
