import { describe, expect, test } from 'vitest';
import { seededRandom } from '../audio/testSignals';
import { defaultAccents, metronomeBar } from './metronome';
import { Scheduler, type BarSource } from './scheduler';

const beat: BarSource<string> = (bar) => ({
  beats: 4,
  events: [0, 1, 2, 3].map((position) => ({ beat: position, event: `${bar}.${position}` })),
});

/** Simula um temporizador irregular, como o do navegador. */
function run<E>(scheduler: Scheduler<E>, from: number, seconds: number, seed = 5) {
  const random = seededRandom(seed);
  const result = [];
  let now = from;
  while (now < from + seconds) {
    result.push(...scheduler.collect(now, now + 0.3));
    now += 0.02 + random() * 0.18;
  }
  return result;
}

describe('relógio', () => {
  test.each([60, 97, 133, 240])('a %i BPM não acumula atraso em 10 minutos', (bpm) => {
    const start = 3.217;
    const clicks = run(new Scheduler(beat, bpm, start), start - 0.1, 600);
    expect(clicks.length).toBeGreaterThanOrEqual(Math.floor((600 * bpm) / 60));
    clicks.forEach(({ time, event }, index) => {
      expect(event).toBe(`${Math.floor(index / 4)}.${index % 4}`); // nenhum faltou nem se repetiu
      expect(Math.abs(time - (start + (index * 60) / bpm))).toBeLessThan(1e-6);
    });
  });

  test('muda o BPM sem salto, a partir do que ainda não foi agendado', () => {
    const scheduler = new Scheduler(beat, 60, 0);
    const before = scheduler.collect(0, 2.5);
    scheduler.setBpm(120);
    const after = scheduler.collect(2.2, 4.1);
    const times = [...before, ...after].map(({ time }) => time);
    // O tempo 3 estava 0,5 s adiante na velocidade antiga: agora chega na metade disso.
    expect(times).toEqual([0, 1, 2, 2.75, 3.25, 3.75]);
    expect(after[0]!.secondsPerBeat).toBe(0.5);
  });

  test('depois de uma parada longa, pula o que passou e continua no lugar certo', () => {
    const scheduler = new Scheduler(beat, 60, 0);
    scheduler.collect(0, 0.3);
    const late = scheduler.collect(7.5, 9.5);
    expect(late.map(({ time }) => time)).toEqual([8, 9]);
  });

  test('sabe onde está e quando acaba', () => {
    const scheduler = new Scheduler<string>((bar) => (bar < 2 ? beat(bar) : null), 60, 10);
    scheduler.collect(10, 14.1);
    expect(scheduler.place(9)).toBeNull(); // ainda não começou
    expect(scheduler.place(12.5)).toEqual({ bar: 0, beat: 2.5 });
    expect(scheduler.place(14)).toEqual({ bar: 1, beat: 0 });
    expect(scheduler.endTime).toBeNull();
    scheduler.collect(17.9, 18.2);
    expect(scheduler.endTime).toBe(18);
    expect(scheduler.place(18.1)).toBeNull();
  });
});

describe('metrônomo', () => {
  const sounds = (settings: Parameters<typeof metronomeBar>[0]) =>
    metronomeBar(settings).events.map(({ beat: at, event }) => `${Number(at.toFixed(3))} ${String(event.sound)}`);

  test('acentua o primeiro tempo', () => {
    expect(sounds({ accents: defaultAccents(3), subdivision: 'nenhuma' })).toEqual(['0 clique-forte', '1 clique', '2 clique']);
  });

  test('subdivisões e tempo mudo', () => {
    expect(sounds({ accents: ['forte'], subdivision: 'semicolcheias' })).toEqual([
      '0 clique-forte',
      '0.25 clique-fraco',
      '0.5 clique-fraco',
      '0.75 clique-fraco',
    ]);
    expect(sounds({ accents: ['mudo', 'normal'], subdivision: 'shuffle' })).toEqual([
      '0.667 clique-fraco',
      '1 clique',
      '1.667 clique-fraco',
    ]);
    expect(sounds({ accents: ['normal'], subdivision: 'tercinas' })).toHaveLength(3);
  });
});
