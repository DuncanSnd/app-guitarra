import { readdirSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { createSong, songSounds } from '../music/arrange';
import { PROGRESSIONS } from '../music/progressions';
import { findStyle, STYLES } from '../music/styles';
import { HARMONY_TIMBRES } from './instruments';
import { recordingsOf } from './recordings';

const folder = new URL('../../public/sons/', import.meta.url);
const files = new Set(readdirSync(folder));

test('todo arquivo citado existe, e a altura muda pouco', () => {
  const used = new Map<string, number>();
  // Cada levada com o seu timbre e, no rock, a única com notas abafadas, todos os timbres.
  const bands = [
    ...STYLES.map((style) => ({ style, timbre: style.timbre })),
    ...HARMONY_TIMBRES.map((timbre) => ({ style: findStyle('rock')!, timbre })),
  ];
  for (const progression of PROGRESSIONS) {
    for (const { style, timbre } of bands) {
      for (let pitch = 0; pitch < 12; pitch++) {
        for (const sound of songSounds(createSong({ progression, pitch, style, timbre, cycles: 2 }))) {
          for (const { file, semitones } of recordingsOf(sound)) {
            used.set(file, Math.max(used.get(file) ?? 0, Math.abs(semitones)));
          }
        }
      }
    }
  }
  for (const [file, semitones] of used) {
    expect(files.has(file), file).toBe(true);
    // O baixo só foi gravado até o Eb; acima disso, a última nota sobe.
    expect(semitones, file).toBeLessThanOrEqual(file.startsWith('baixo') ? 12 : 2);
  }
  expect([...files].filter((file) => !used.has(file))).toEqual([]); // nada sobrando no download
});

test('piano elétrico, órgão e cliques continuam sintetizados', () => {
  expect(recordingsOf({ timbre: 'eletrico', midi: 60 })).toEqual([]);
  expect(recordingsOf({ timbre: 'orgao', midi: 60 })).toEqual([]);
  expect(recordingsOf('clique')).toEqual([]);
  expect(recordingsOf('baqueta')).toEqual([]);
});

test('o conjunto continua leve para o celular', () => {
  const bytes = [...files].reduce((sum, file) => sum + statSync(new URL(file, folder)).size, 0);
  expect(bytes).toBeLessThan(3 * 1024 * 1024);
});
