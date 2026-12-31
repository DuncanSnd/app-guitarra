/**
 * Mesa de som: um canal por instrumento, sala com reverberação e posição no estéreo.
 * Serve ao som ao vivo e à renderização fora do tempo real.
 */

import { TRACKS, type BandEvent, type Channel, type Track, type Volumes } from '../music/events';
import { CHANNEL_GAINS, levelOf, ROOM_SENDS, softness, volumeToGain } from './instruments';
import { renderRoom } from './synth/room';

const COUNT_VOLUME = 80; // a contagem soa mesmo com o metrônomo em zero
const RELEASE_SECONDS = 0.03;

/** Som pronto para tocar e quanto mudar a sua altura. */
export interface Voice {
  buffer: AudioBuffer;
  semitones: number;
}

export function createRoom(context: BaseAudioContext): AudioBuffer {
  const sides = renderRoom(context.sampleRate);
  const buffer = context.createBuffer(2, sides[0].length, context.sampleRate);
  sides.forEach((samples, side) => buffer.getChannelData(side).set(samples));
  return buffer;
}

/** Segura os picos quando os volumes estão altos. */
export function createLimiter(context: BaseAudioContext): AudioNode {
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  limiter.connect(context.destination);
  return limiter;
}

const gainOf = (channel: Channel, volumes: Volumes): number =>
  CHANNEL_GAINS[channel] * volumeToGain(channel === 'contagem' ? COUNT_VOLUME : volumes[channel as Track]);

export class Mixer {
  private readonly bus: GainNode;
  private readonly channels = new Map<Channel, GainNode>();
  private readonly nodes = new Set<AudioBufferSourceNode>();

  constructor(
    private readonly context: BaseAudioContext,
    output: AudioNode,
    room: AudioBuffer,
    volumes: Volumes,
  ) {
    this.bus = context.createGain();
    this.bus.connect(output);
    const reverb = context.createConvolver();
    reverb.buffer = room;
    reverb.connect(this.bus);
    for (const channel of [...TRACKS, 'contagem'] as const) {
      const gain = context.createGain();
      gain.gain.value = gainOf(channel, volumes);
      gain.connect(this.bus);
      const amount = ROOM_SENDS[channel];
      if (amount) {
        const send = context.createGain();
        send.gain.value = amount;
        gain.connect(send).connect(reverb);
      }
      this.channels.set(channel, gain);
    }
  }

  setVolumes(volumes: Volumes): void {
    for (const track of TRACKS) {
      this.channels.get(track)!.gain.setTargetAtTime(gainOf(track, volumes), this.context.currentTime, 0.02);
    }
  }

  play({ buffer, semitones }: Voice, event: BandEvent, start: number, secondsPerBeat: number): void {
    const { context } = this;
    const node = context.createBufferSource();
    node.buffer = buffer;
    if (semitones) node.playbackRate.value = 2 ** (semitones / 12);
    const gain = context.createGain();
    gain.gain.value = event.velocity * levelOf(event.sound);
    let last: AudioNode = node;
    const chain = (next: AudioNode): void => {
      last = last.connect(next);
    };
    const click = event.track === 'metronomo' || event.track === 'contagem';
    if (!click && event.velocity < 0.98) {
      const shelf = context.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 2500;
      shelf.gain.value = softness(event.velocity);
      chain(shelf);
    }
    if (event.pan) {
      const panner = context.createStereoPanner();
      panner.pan.value = event.pan;
      chain(panner);
    }
    chain(gain);
    chain(this.channels.get(event.track)!);

    node.start(start);
    if (event.beats !== null) {
      const end = start + event.beats * secondsPerBeat;
      gain.gain.setTargetAtTime(0, end, RELEASE_SECONDS);
      node.stop(end + RELEASE_SECONDS * 8);
    }
    this.nodes.add(node);
    node.onended = () => {
      this.nodes.delete(node);
      gain.disconnect();
    };
  }

  /** Some em um instante, sem estalo. */
  close(): void {
    const finish = (): void => {
      for (const node of this.nodes) node.stop();
      this.bus.disconnect();
    };
    if (this.context.state !== 'running') return finish();
    this.bus.gain.setTargetAtTime(0, this.context.currentTime, 0.012);
    setTimeout(finish, 120);
  }
}
