import { describe, expect, test } from 'vitest';
import { CHANNEL_GAINS, HARMONY_TIMBRES, renderHit, renderNote, renderSound, soundKey, TIMBRES, volumeToGain } from '../audio/instruments';
import { rms } from '../audio/testSignals';
import { PitchDetector } from '../audio/pitch';
import { centsFromMidi } from '../audio/note';
import { findPattern, tonalityAt, tonalityName } from '../theory/catalog';
import { pitchClass } from '../theory/notes';
import { BEATS, createSong, cyclesFor, secondsPerCycle, songBar, songPlace, songSounds, voiceLead, type Song } from './arrange';
import type { BandEvent, Channel, Hit, TimbreId } from './events';
import { findProgression, PROGRESSIONS, progressionChords, progressionRoot } from './progressions';
import { Scheduler } from './scheduler';
import { findStyle, STYLES } from './styles';

const song = (id: string, options: Partial<{ pitch: number; style: string; cycles: number | null }> = {}): Song => {
  const progression = findProgression(id)!;
  const style = findStyle(options.style ?? progression.style)!;
  return createSong({
    progression,
    pitch: options.pitch ?? progression.tonic,
    style,
    timbre: style.timbre,
    cycles: options.cycles === undefined ? 2 : options.cycles,
  });
};
const names = (id: string, pitch?: number): string => {
  const progression = findProgression(id)!;
  return progressionChords(progression, pitch ?? progression.tonic).map((chord) => tonalityName(chord)).join(' ');
};
const midiOf = (event: BandEvent): number => (typeof event.sound === 'string' ? NaN : event.sound.midi);

describe('progressões', () => {
  test.each([
    ['am-g', 'Am Am G G'],
    ['am-f-g', 'Am Am F G'],
    ['blues', 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7'],
    ['g-d-em-c', 'G D Em C'],
    ['dm7-g7', 'Dm7 Dm7 G7 G7'],
    ['g-f', 'G G F F'],
    ['cmaj7-d', 'Cmaj7 Cmaj7 D D'],
    ['am-dm-e7', 'Am Dm E7 Am'],
  ])('%s no tom original', (id, expected) => {
    expect(names(id)).toBe(expected);
  });

  test('transpõe com grafia coerente', () => {
    expect(names('g-d-em-c', 5)).toBe('F C Dm Bb');
    expect(names('g-d-em-c', 3)).toBe('Eb Bb Cm Ab');
    expect(names('am-f-g', 0)).toBe('Cm Cm Ab Bb');
  });

  test('nos 12 tons, os acordes cabem na escala de 7 notas sugerida', () => {
    for (const progression of PROGRESSIONS) {
      if (progression.id === 'blues') continue; // três acordes com sétima não cabem em uma escala só
      const scale = progression.scales.map((id) => findPattern(id)!).find((item) => item.formula.length === 7)!;
      for (let pitch = 0; pitch < 12; pitch++) {
        const allowed = new Set(tonalityAt(scale, progressionRoot(progression, pitch)).notes.map((note) => JSON.stringify(note)));
        for (const chord of progressionChords(progression, pitch)) {
          for (const note of chord.notes) {
            expect(Math.abs(note.accidental)).toBeLessThanOrEqual(2);
            // Compara a grafia, e não só a altura.
            expect(allowed.has(JSON.stringify(note)), `${progression.id} ${pitch} ${tonalityName(chord)}`).toBe(true);
          }
        }
      }
    }
  });
});

describe('arranjo', () => {
  test('conta 4, toca as voltas inteiras e termina na tônica', () => {
    const tune = song('g-d-em-c');
    expect(songBar(tune, 0)!.events.map(({ event }) => event.track)).toEqual(Array(4).fill('contagem'));
    expect(songBar(tune, 9)!.events.some(({ event }) => event.sound === 'prato')).toBe(true);
    expect(songBar(tune, 10)).toBeNull();
    expect(songBar(song('g-d-em-c', { cycles: null }), 5000)).not.toBeNull();
  });

  test('a duração fica em voltas inteiras, perto do que foi pedido', () => {
    for (const progression of PROGRESSIONS) {
      for (const minutes of [1, 2, 3, 5, 10]) {
        const seconds = cyclesFor(progression, 90, minutes) * secondsPerCycle(progression, 90);
        expect(Math.abs(seconds - minutes * 60)).toBeLessThanOrEqual(secondsPerCycle(progression, 90) / 2);
      }
    }
  });

  test('em todo tom e estilo: harmonia só com notas do acorde, baixo começa na fundamental', () => {
    for (const progression of PROGRESSIONS) {
      for (const style of STYLES) {
        for (let pitch = 0; pitch < 12; pitch++) {
          const tune = song(progression.id, { pitch, style: style.id });
          tune.chords.forEach((chord, index) => {
            const { events } = songBar(tune, index + 1)!;
            const allowed = new Set(chord.notes.map(pitchClass));
            const name = `${progression.id} ${style.id} ${pitch} compasso ${index + 1}`;
            const bass = events.filter(({ event }) => event.track === 'baixo');
            const harmony = events.filter(({ event }) => event.track === 'harmonia');
            expect(harmony.length, name).toBeGreaterThan(0);
            for (const { event } of harmony) {
              expect(allowed.has(midiOf(event) % 12), name).toBe(true);
              expect(midiOf(event)).toBeGreaterThanOrEqual(52);
              expect(midiOf(event)).toBeLessThanOrEqual(72);
            }
            expect(midiOf(bass[0]!.event) % 12, name).toBe(pitchClass(chord.root));
            for (const { event } of bass) {
              expect(midiOf(event), name).toBeGreaterThanOrEqual(28);
              expect(midiOf(event), name).toBeLessThanOrEqual(51);
            }
            for (const { beat } of events) {
              expect(beat).toBeGreaterThanOrEqual(0);
              expect(beat).toBeLessThan(BEATS);
            }
          });
        }
      }
    }
  });

  test('as grades de cada levada têm 16 ou 12 casas, todas iguais', () => {
    for (const style of STYLES) {
      const patterns = [...Object.values(style.drums).flat(), ...style.bass, ...style.harmony];
      const size = style.id === 'shuffle' ? 12 : 16;
      for (const pattern of patterns) expect(pattern, style.id).toHaveLength(size);
      if (style.fill) expect(style.fill).toHaveLength(size / 4);
    }
  });

  test('os acordes se encadeiam sem saltos', () => {
    for (const progression of PROGRESSIONS) {
      for (let pitch = 0; pitch < 12; pitch++) {
        const voicings = voiceLead(progressionChords(progression, pitch));
        for (let i = 1; i < voicings.length; i++) {
          for (const note of voicings[i]!) {
            const nearest = Math.min(...voicings[i - 1]!.map((other) => Math.abs(other - note)));
            expect(nearest, `${progression.id} ${pitch}`).toBeLessThanOrEqual(4);
          }
        }
      }
    }
  });

  test('prepara todos os sons que vai tocar', () => {
    for (const progression of PROGRESSIONS) {
      for (const style of STYLES) {
        const tune = song(progression.id, { style: style.id, cycles: 5 });
        const ready = new Set(songSounds(tune).map(soundKey));
        for (let bar = 0; songBar(tune, bar); bar++) {
          for (const { event } of songBar(tune, bar)!.events) expect(ready.has(soundKey(event.sound))).toBe(true);
        }
      }
    }
  });

  test('diz o acorde atual, o próximo e quantos tempos faltam', () => {
    const tune = song('am-g');
    expect(songPlace(tune, { bar: 0, beat: 2.2 })).toMatchObject({ phase: 'contagem', beat: 2 });
    expect(songPlace(tune, { bar: 1, beat: 0 })).toMatchObject({ phase: 'musica', chord: 0, next: { chord: 2, beats: 8 } });
    expect(songPlace(tune, { bar: 2, beat: 3.5 })).toMatchObject({ next: { chord: 2, beats: 1 } });
    expect(songPlace(tune, { bar: 4, beat: 1 })).toMatchObject({ chord: 3, next: { chord: 0, beats: 3 }, cycle: 0 });
    expect(songPlace(tune, { bar: 5, beat: 1 })).toMatchObject({ chord: 0, cycle: 1 });
    expect(songPlace(tune, { bar: 9, beat: 0 })).toMatchObject({ phase: 'final', chord: 0, next: null });
  });
});

describe('timbres', () => {
  const RATE = 48_000;

  test.each(Object.keys(TIMBRES) as TimbreId[])('%s soa na altura certa, sem estourar', (id) => {
    const notes = id === 'baixo' ? [40, 45, 51] : [52, 60, 72];
    for (const midi of notes) {
      const samples = renderNote(id, midi, RATE);
      const found = new PitchDetector(RATE).detect(samples.subarray(9600));
      expect(found, `${id} ${midi}`).not.toBeNull();
      expect(Math.abs(centsFromMidi(found!.frequency, midi)), `${id} ${midi}`).toBeLessThan(8);
      expect(samples.every((value) => Math.abs(value) <= 0.801)).toBe(true);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples[0]!) + Math.abs(samples.at(-1)!)).toBeLessThan(0.001); // sem estalo
    }
  });

  test('percussão começa e termina sem estalo', () => {
    const hits: Hit[] = ['bumbo', 'caixa', 'chimbal', 'aberto', 'prato', 'aro', 'baqueta', 'clique-forte', 'clique', 'clique-fraco'];
    for (const id of hits) {
      const samples = renderHit(id, 44_100);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
      expect(rms(samples)).toBeGreaterThan(0.005);
    }
  });

  /** Soma os eventos como a mesa de som faria, com todos os volumes em 80. */
  function mix(tune: Song, bpm: number, bars: number): Record<Channel | 'total', Float32Array> {
    const rate = 24_000;
    const length = Math.ceil(((bars * BEATS * 60) / bpm + 1) * rate);
    const empty = () => new Float32Array(length);
    const out = { bateria: empty(), baixo: empty(), harmonia: empty(), metronomo: empty(), contagem: empty(), total: empty() };
    const cache = new Map<string, Float32Array>();
    const events = new Scheduler<BandEvent>((bar) => songBar(tune, bar + 1), bpm, 0).collect(0, (bars * BEATS * 60) / bpm);
    for (const { time, event, secondsPerBeat } of events) {
      if (event.track === 'metronomo') continue; // o padrão é sem metrônomo
      const key = soundKey(event.sound);
      if (!cache.has(key)) cache.set(key, renderSound(event.sound, rate));
      const samples = cache.get(key)!;
      const gain = CHANNEL_GAINS[event.track] * volumeToGain(80) * event.velocity;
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
      const tune = { ...song('blues', { style }), timbre };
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
