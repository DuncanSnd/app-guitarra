import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { median } from '../src/audio/level';
import { centsFromMidi } from '../src/audio/note';
import { PitchDetector } from '../src/audio/pitch';

const RATE = 48_000;

/** O treino de ouvido compara alturas: as gravações precisam estar afinadas entre si. */
test('gravações de piano, violão e guitarra limpa: afinadas e estáveis', async ({ page }) => {
  const files = readdirSync('public/sons').filter((file) => /^(piano|violao|guitarra)-\d/.test(file));
  expect(files.length).toBe(15);
  const report: string[] = [];
  for (const file of files) {
    const samples = await page.evaluate(
      async ([content, rate]) => {
        const bytes = Uint8Array.from(atob(content), (char) => char.charCodeAt(0));
        const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
        return Array.from(audio.getChannelData(0).slice(0, rate * 1.5));
      },
      [readFileSync(`public/sons/${file}`).toString('base64'), RATE] as const,
    );
    const detector = new PitchDetector(RATE);
    const midi = Number(file.split('-')[1]);
    const cents: number[] = [];
    for (let end = detector.windowSize + 2400; end <= samples.length; end += 2400) {
      const pitch = detector.detect(Float32Array.from(samples.slice(end - detector.windowSize, end)));
      if (pitch && pitch.clarity > 0.9) cents.push(centsFromMidi(pitch.frequency, midi));
    }
    expect(cents.length, file).toBeGreaterThan(5);
    report.push(`${file} ${median(cents).toFixed(1)} (${Math.min(...cents).toFixed(1)} a ${Math.max(...cents).toFixed(1)})`);
  }
  // Um décimo de semitom: o intervalo vizinho está a 100 cents.
  expect(report.filter((line) => Math.abs(Number(line.split(' ')[1])) > 10)).toEqual([]);
});
