import { expect, test } from 'vitest';
import { midiToFrequency, STANDARD_TUNING } from './note';
import { PitchDetector } from './pitch';
import { gaussianNoise, pluck } from './testSignals';
import {
  adviceFor,
  clampReference,
  findTuning,
  readTuning,
  shadeFor,
  targetFrequency,
  Tuner,
  TUNINGS,
  type TunerReading,
  type TunerSettings,
} from './tuner';
import { noteName, plainNote } from '../theory/notes';
import { hiddenInputs, kindOf, pickInput, type InputDevice } from './inputs';
import { parseTunerState } from '../more/tunerState';

const standard: TunerSettings = { tuning: findTuning('padrao'), reference: 440, locked: null };

/** Passa o sinal pelo detector em blocos, como na linha de áudio. */
function readings(samples: Float32Array, sampleRate: number, settings = standard): (TunerReading | null)[] {
  const detector = new PitchDetector(sampleRate);
  const tuner = new Tuner();
  const found: (TunerReading | null)[] = [];
  for (let end = detector.windowSize; end <= samples.length; end += 1024) {
    const frequency = tuner.push(detector.detect(samples.slice(end - detector.windowSize, end)));
    found.push(frequency === null ? null : readTuning(frequency, settings));
  }
  return found;
}

test.each([44_100, 48_000])('mede cada corda desafinada com erro de até 2 cents, em %i Hz', (sampleRate) => {
  STANDARD_TUNING.forEach((midi, string) => {
    for (const offset of [-180, -6, 0, 35]) {
      const frequency = midiToFrequency(midi + offset / 100);
      const signal = pluck({ sampleRate, frequency, length: sampleRate * 0.6 });
      const result = readings(signal, sampleRate).filter((item) => item !== null);
      expect(result.length, `corda ${string}, ${offset}`).toBeGreaterThan(12);
      for (const reading of result.slice(5)) {
        expect(reading.string).toBe(string);
        expect(Math.abs(reading.cents - offset), `corda ${string}, ${offset}`).toBeLessThanOrEqual(2);
      }
    }
  });
}, 20_000);

test('ruído não vira nota, e nota longe das cordas soltas não ganha corda', () => {
  expect(readings(gaussianNoise(48_000, 0.1, 7), 48_000).every((item) => item === null)).toBe(true);
  expect(readTuning(midiToFrequency(69), standard).midi).toBeNull(); // A4: 5 semitons acima da 1ª corda
});

test('diz para que lado girar', () => {
  expect(adviceFor(-10)).toBe('apertar');
  expect(adviceFor(10)).toBe('afrouxar');
  expect(adviceFor(3)).toBe('afinada');
});

test('as afinações têm as notas conhecidas', () => {
  const names = Object.fromEntries(
    TUNINGS.map(({ id, strings, flats }) => [id, strings.map((midi) => noteName(plainNote(midi, flats))).join(' ')]),
  );
  expect(names).toEqual({
    padrao: 'E A D G B E',
    'meio-tom': 'Eb Ab Db Gb Bb Eb',
    'um-tom': 'D G C F A D',
    'drop-d': 'D A D G B E',
    'open-g': 'D G D G B D',
    'open-d': 'D A D F# A D',
    'open-e': 'E B E G# B E',
    'open-a': 'E A E A C# E',
    dadgad: 'D A D G A D',
    cromatica: '',
  });
  for (const { strings } of TUNINGS) expect([...strings].sort((a, b) => a - b)).toEqual(strings);
});

test('todas as cordas de todas as afinações são medidas, nas referências extremas', () => {
  const sampleRate = 48_000;
  for (const tuning of TUNINGS) {
    tuning.strings.forEach((midi, string) => {
      for (const [reference, offset] of [[420, -40], [450, 25]] as const) {
        const frequency = targetFrequency(midi, reference) * 2 ** (offset / 1200);
        const result = readings(pluck({ sampleRate, frequency, length: sampleRate * 0.4 }), sampleRate, { tuning, reference, locked: null });
        const last = result.at(-1)!;
        expect(last?.string, `${tuning.id} ${string} ${reference}`).toBe(string);
        expect(Math.abs(last.cents - offset), `${tuning.id} ${string} ${reference}`).toBeLessThanOrEqual(2);
      }
    });
  }
}, 30_000);

test('a referência desloca o alvo: 440 Hz fica alto em 432 e baixo em 445', () => {
  const chromatic = { ...standard, tuning: findTuning('cromatica') };
  expect(readTuning(440, { ...chromatic, reference: 432 })).toMatchObject({ midi: 69, string: null });
  expect(readTuning(440, { ...chromatic, reference: 432 }).cents).toBeCloseTo(31.77, 1);
  expect(readTuning(440, { ...chromatic, reference: 445 }).cents).toBeCloseTo(-19.56, 1);
  expect(readTuning(440, { ...chromatic, reference: 440 }).cents).toBeCloseTo(0, 6);
  expect([419, 451, 432.4, 'x', null].map(clampReference)).toEqual([420, 450, 432, 440, 440]);
});

test('cromática: sempre há uma nota, a no máximo meio semitom', () => {
  for (let frequency = 62; frequency < 1400; frequency *= 1.013) {
    const { midi, cents } = readTuning(frequency, { tuning: findTuning('cromatica'), reference: 427, locked: null });
    expect(Math.abs(cents)).toBeLessThanOrEqual(50.001);
    expect(targetFrequency(midi!, 427) * 2 ** (cents / 1200)).toBeCloseTo(frequency, 6);
  }
});

test('corda escolhida: resolve o empate ao mudar de afinação e não manda apertar a corda errada', () => {
  const tuning = findTuning('um-tom');
  const g = midiToFrequency(55); // 3ª corda ainda na padrão: um tom acima do F e um abaixo do A
  expect(readTuning(g, { tuning, reference: 440, locked: 3 })).toMatchObject({ string: 3, midi: 53 });
  expect(readTuning(g, { tuning, reference: 440, locked: 3 }).cents).toBeCloseTo(200);
  expect(readTuning(midiToFrequency(57), { tuning, reference: 440, locked: 3 }).midi).toBeNull();
});

test('cores: verde na nota, amarelo, laranja e vermelho, iguais para os dois lados e com contraste', () => {
  const rgb = (text: string): number[] => text.match(/\d+/g)!.map(Number);
  const luminance = (text: string): number => {
    const [r, g, b] = rgb(text).map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hue = (cents: number): number => {
    const [r, g, b] = rgb(shadeFor(cents).ground) as [number, number, number];
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    return 60 * (max === r ? (g - b) / range : 2 + (b - r) / range);
  };
  expect(hue(0)).toBeGreaterThan(120);
  expect(hue(14)).toBeCloseTo(53, 0);
  expect(hue(28)).toBeCloseTo(28, 0);
  expect(hue(50)).toBeCloseTo(0, 0);
  expect(shadeFor(300)).toEqual(shadeFor(50));
  for (let cents = 0; cents < 60; cents++) {
    expect(shadeFor(-cents)).toEqual(shadeFor(cents));
    if (cents > 0) expect(hue(cents)).toBeLessThanOrEqual(hue(cents - 1));
    const ground = luminance(shadeFor(cents).ground);
    // Texto secundário (#e3eaee) com contraste de pelo menos 4,5.
    expect((luminance('227 234 238') + 0.05) / (ground + 0.05), String(cents)).toBeGreaterThan(4.5);
  }
});

const device = (label: string, deviceId = label): InputDevice => ({ label, deviceId });
const phone = [device('Padrão', 'default'), device('Speakerphone'), device('Headset earpiece')];

test('entradas: reconhece os nomes do Android e do Windows', () => {
  expect(kindOf('USB audio')).toBe('cabo');
  expect(kindOf('Microfone (USB Audio Device) (0d8c:0014)')).toBe('cabo');
  expect(kindOf('Bluetooth headset')).toBe('bluetooth');
  expect(kindOf('Fone de ouvido (Buds) (Bluetooth)')).toBe('bluetooth');
  expect(kindOf('Microfone (Realtek(R) Audio)')).toBe('microfone');
  expect(kindOf('Microfone (HD Webcam) (046d:0825)')).toBe('microfone');
  expect(kindOf('Stereo Mix')).toBeNull();
});

test('entradas: escolhe o dispositivo certo e diz quando ele não existe', () => {
  const none = { kind: null, deviceId: null };
  const withCable = [...phone, device('USB audio')];
  expect(pickInput(none, phone)).toMatchObject({ found: true, kind: 'microfone', deviceId: undefined });
  expect(pickInput(none, withCable)).toMatchObject({ found: true, kind: 'cabo', deviceId: 'USB audio' });
  // Nome desconhecido: usa o padrão do navegador, sem afirmar o que ele é.
  expect(pickInput(none, [device('Entrada 1')])).toMatchObject({ found: true, kind: null, deviceId: undefined });
  expect(pickInput({ ...none, kind: 'microfone' }, withCable)).toMatchObject({ deviceId: 'Speakerphone' });
  expect(pickInput({ ...none, kind: 'cabo' }, phone)).toEqual({ found: false, kind: 'cabo' });
  expect(pickInput({ ...none, kind: 'bluetooth' }, withCable)).toEqual({ found: false, kind: 'bluetooth' });
  expect(pickInput({ kind: 'cabo', deviceId: 'sumiu' }, withCable)).toEqual({ found: false, kind: 'cabo' });
  expect(hiddenInputs(withCable)).toEqual([]);
  expect(hiddenInputs([...withCable, device('Stereo Mix'), device('USB audio', 'b')]).map((item) => item.deviceId)).toEqual(['Stereo Mix', 'b']);
});

test('preferências do afinador: aceita as gravadas e ignora as inválidas', () => {
  const initial = { reference: 440, tuningId: 'padrao', input: { kind: null, deviceId: null } };
  expect(parseTunerState(null)).toEqual(initial);
  expect(parseTunerState('{"reference":900,"tuningId":"x","input":7}')).toEqual({ ...initial, reference: 450 });
  const saved = { reference: 432, tuningId: 'dadgad', input: { kind: 'cabo', deviceId: 'a' } };
  expect(parseTunerState(JSON.stringify(saved))).toEqual(saved);
});
