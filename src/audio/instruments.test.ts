import { describe, expect, test } from 'vitest';
import { BEATS, createSong, songBar, type Song } from '../music/arrange';
import type { BandEvent, Channel, Hit, Sound, TimbreId } from '../music/events';
import { findProgression } from '../music/progressions';
import { Scheduler } from '../music/scheduler';
import { findStyle, STYLES } from '../music/styles';
import { CHANNEL_GAINS, HARMONY_TIMBRES, levelOf, renderNote, renderSound, soundKey, TIMBRES, variantsOf, volumeToGain } from './instruments';
import { centsFromMidi, midiToFrequency } from './note';
import { PitchDetector } from './pitch';
import { renderHit } from './synth/drums';
import { rms } from './testSignals';

/** Desvio do fundamental, em cents: procura o pico do espectro perto da nota. */
function tuning(samples: Float32Array, midi: number, rate: number): number {
  let best = { cents: NaN, power: 0 };
  for (let cents = -30; cents <= 30; cents++) {
    const step = (2 * Math.PI * midiToFrequency(midi + cents / 100)) / rate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < samples.length; i++) {
      const value = samples[i]! * (1 - Math.cos((2 * Math.PI * i) / samples.length));
      re += value * Math.cos(step * i);
      im += value * Math.sin(step * i);
    }
    const power = re * re + im * im;
    if (power > best.power) best = { cents, power };
  }
  return best.cents;
}
describe('timbres', () => {
  const RATE = 48_000;

  test.each(Object.keys(TIMBRES) as TimbreId[])('%s soa na altura certa, sem estourar', (id) => {
    const notes = id === 'baixo' ? [28, 40, 45, 51] : id === 'distorcida' ? [40, 45, 51] : [52, 60, 66, 72];
    for (const midi of notes) {
      const samples = renderNote(id, midi, RATE);
      expect(Math.abs(tuning(samples.subarray(9600, 57_600), midi, RATE)), `${id} ${midi}`).toBeLessThan(8);
      // O detector do microfone não alcança o baixo grave, e o power chord são três notas.
      if (id !== 'distorcida' && midi >= 40) {
        const found = new PitchDetector(RATE).detect(samples.subarray(9600));
        expect(found, `${id} ${midi}`).not.toBeNull();
        const cents = centsFromMidi(found!.frequency, midi);
        // O registro de 16 pés do órgão põe o período uma oitava abaixo.
        expect(Math.abs(id === 'orgao' && cents < -600 ? cents + 1200 : cents), `${id} ${midi}`).toBeLessThan(8);
      }
      expect(samples.every((value) => Math.abs(value) <= 0.801)).toBe(true);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples[0]!) + Math.abs(samples.at(-1)!)).toBeLessThan(0.001); // sem estalo
    }
  });

  test('percussão começa e termina sem estalo', () => {
    const hits: Hit[] = ['bumbo', 'caixa', 'tom', 'surdo', 'chimbal', 'aberto', 'prato', 'aro', 'baqueta', 'clique-forte', 'clique', 'clique-fraco'];
    for (const id of hits) {
      const samples = renderHit(id, 44_100);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
      expect(rms(samples)).toBeGreaterThan(0.005);
    }
  });

  test('sons repetidos têm versões diferentes, com volume parecido', () => {
    const sounds: Sound[] = [
      'caixa',
      'chimbal',
      { timbre: 'distorcida', midi: 45, muted: true },
      { timbre: 'baixo', midi: 33 },
    ];
    for (const sound of sounds) {
      const versions = Array.from({ length: variantsOf(sound) }, (_, variant) => renderSound(sound, RATE, variant));
      expect(versions.length).toBeGreaterThan(1);
      expect(versions[0]!.some((value, index) => value !== versions[1]![index])).toBe(true);
      const db = versions.map((samples) => 20 * Math.log10(rms(samples)));
      expect(Math.max(...db) - Math.min(...db), soundKey(sound)).toBeLessThan(2.5);
    }
  });

  const cache = new Map<string, Float32Array>();

  /** Soma os eventos como a mesa de som faria, com todos os volumes em 80. */
  function mix(tune: Song, bpm: number, bars: number): Record<Channel | 'total', Float32Array> {
    const rate = 24_000;
    const length = Math.ceil(((bars * BEATS * 60) / bpm + 1) * rate);
    const empty = () => new Float32Array(length);
    const out = { bateria: empty(), baixo: empty(), harmonia: empty(), metronomo: empty(), contagem: empty(), total: empty() };
    const events = new Scheduler<BandEvent>((bar) => songBar(tune, bar + 1), bpm, 0).collect(0, (bars * BEATS * 60) / bpm);
    for (const { time, event, secondsPerBeat } of events) {
      if (event.track === 'metronomo') continue; // o padrão é sem metrônomo
      const key = soundKey(event.sound);
      if (!cache.has(key)) cache.set(key, renderSound(event.sound, rate));
      const samples = cache.get(key)!;
      const gain = CHANNEL_GAINS[event.track] * volumeToGain(80) * event.velocity * levelOf(event.sound);
      const first = Math.round(time * rate);
      const hold = event.beats === null ? Infinity : event.beats * secondsPerBeat * rate;
      for (let i = 0; i < samples.length && first + i < length; i++) {
        const release = i > hold ? Math.exp(-(i - hold) / (0.03 * rate)) : 1;
        if (release < 0.001) break;
        const value = gain * release * samples[i]!;
        out[event.track][first + i]! += value;
        out.total[first + i]! += value;
      }
    }
    return out;
  }

  test.each(STYLES.map((style) => style.id))('%s: a mistura não satura e nenhum canal some', (style) => {
    const db = (samples: Float32Array): number => 20 * Math.log10(rms(samples));
    for (const timbre of HARMONY_TIMBRES) {
      const progression = findProgression('blues')!;
      const tune = createSong({ progression, pitch: progression.tonic, style: findStyle(style)!, timbre, cycles: 2 });
      const { bateria, baixo, harmonia, total } = mix(tune, findStyle(style)!.bpm, 4);
      let peak = 0;
      for (const value of total) peak = Math.max(peak, Math.abs(value));
      const levels = [db(bateria), db(baixo), db(harmonia)];
      const text = `${style} ${timbre}: pico ${peak.toFixed(2)}, ${levels.map((value) => value.toFixed(0)).join(' / ')} dB`;
      expect(peak, text).toBeLessThan(1);
      expect(Math.max(...levels) - Math.min(...levels), text).toBeLessThan(14);
    }
  });
});
