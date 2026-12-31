/**
 * Prepara os sons gravados do app a partir dos arquivos originais (fontes em docs/fontes-de-som.md).
 *
 *   node tools/preparar-sons.mjs <pasta dos originais>
 *
 * A pasta tem uma subpasta por som, já extraída: baixo, guitarra, violao, piano, distorcida, bateria.
 * O Chrome instalado decodifica o FLAC e comprime em Opus; o corte, a afinação e o nível são feitos aqui.
 * Grava public/sons/ e src/audio/recordings.json.
 */

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const RATE = 48_000;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(process.argv[2] ?? '');
const target = join(root, 'public', 'sons');

const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { filter, normalize, saturate, fade } = await vite.ssrLoadModule('/src/audio/synth/dsp.ts');
const { renderSound } = await vite.ssrLoadModule('/src/audio/instruments.ts');
const { midiToFrequency } = await vite.ssrLoadModule('/src/audio/note.ts');

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.route('http://localhost/**', (route) => {
  const path = decodeURIComponent(new URL(route.request().url()).pathname).slice(1);
  if (path === '') return route.fulfill({ contentType: 'text/html', body: '<title>sons</title>' });
  return route.fulfill({ body: readFileSync(join(source, path)) });
});
await page.goto('http://localhost/');

const files = readdirSync(source, { recursive: true }).map((path) => path.replaceAll('\\', '/'));
const locate = (folder, name) => {
  const found = files.find((path) => path.startsWith(`${folder}/`) && basename(path) === `${name}.flac`);
  if (!found) throw new Error(`Não achei ${folder}/${name}.flac`);
  return found;
};

const cache = new Map();
/** Gravação em um canal, a 48 kHz. */
async function decode(folder, name) {
  const path = locate(folder, name);
  if (!cache.has(path)) {
    const text = await page.evaluate(async (url) => {
      const bytes = await (await fetch(url)).arrayBuffer();
      const audio = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes);
      const mono = new Float32Array(audio.length);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        audio.getChannelData(c).forEach((value, i) => (mono[i] += value / audio.numberOfChannels));
      }
      return new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob([mono.slice(0, 48_000 * 8)]));
      });
    }, `http://localhost/${path.split('/').map(encodeURIComponent).join('/')}`);
    const bytes = Buffer.from(text, 'base64');
    cache.set(path, new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));
  }
  return cache.get(path).slice();
}

const rms = (samples, from, to) => {
  let sum = 0;
  const end = Math.min(to, samples.length);
  for (let i = from; i < end; i++) sum += samples[i] ** 2;
  return Math.sqrt(sum / (end - from));
};

/** Tira o silêncio e o ruído do dedo antes do ataque, deixando 3 ms: a nota precisa soar na hora. */
function trim(samples) {
  let peak = 0;
  for (let i = 0; i < Math.min(samples.length, RATE); i++) peak = Math.max(peak, Math.abs(samples[i]));
  const attack = samples.findIndex((value) => Math.abs(value) > peak * 0.25);
  return samples.slice(Math.max(0, attack - Math.round(0.003 * RATE)));
}

/** Muda a velocidade (e a altura), com interpolação por seno cardinal. */
function resample(samples, ratio) {
  if (Math.abs(ratio - 1) < 1e-5) return samples;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  const cut = Math.min(1, 1 / ratio);
  const reach = 16;
  for (let i = 0; i < out.length; i++) {
    const at = i * ratio;
    const first = Math.ceil(at - reach);
    let sum = 0;
    for (let k = Math.max(0, first); k <= at + reach && k < samples.length; k++) {
      const x = at - k;
      const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / (reach + 1));
      sum += samples[k] * window * (x === 0 ? cut : Math.sin(Math.PI * cut * x) / (Math.PI * x));
    }
    out[i] = sum;
  }
  return out;
}

/** Desvio de um harmônico em cents, procurado até 70 cents de distância. */
function harmonicTuning(samples, midi, harmonic) {
  const part = samples.subarray(Math.round(0.08 * RATE), Math.round(1.1 * RATE));
  const power = (cents) => {
    const step = (2 * Math.PI * harmonic * midiToFrequency(midi + cents / 100)) / RATE;
    let re = 0;
    let im = 0;
    for (let i = 0; i < part.length; i += 4) {
      const value = part[i] * (1 - Math.cos((2 * Math.PI * i) / part.length));
      re += value * Math.cos(step * i);
      im += value * Math.sin(step * i);
    }
    return re * re + im * im;
  };
  let best = 0;
  for (let c = -70; c <= 70; c += 5) if (power(c) > power(best)) best = c;
  const middle = best;
  for (let c = middle - 5; c <= middle + 5; c++) if (power(c) > power(best)) best = c;
  return best;
}

/** Desvio da nota: a mediana de três harmônicos. Na distorção, o fundamental sozinho engana. */
function tuning(samples, midi) {
  const low = filter(filter(samples.slice(), RATE, 'grave', midiToFrequency(midi) * 4), RATE, 'grave', midiToFrequency(midi) * 4);
  const all = [1, 2, 3].map((harmonic) => harmonicTuning(low, midi, harmonic));
  return { cents: all.toSorted((a, b) => a - b)[1], all };
}

const tuned = new Map();
/** Uma nota gravada, afinada e levada a `midi`. */
async function note(folder, name, recorded, midi) {
  const raw = trim(await decode(folder, name));
  const key = `${folder}/${name}`;
  if (!tuned.has(key)) {
    const { cents, all } = tuning(raw, recorded);
    tuned.set(key, cents);
    if (Math.abs(cents) > 8) console.log(`   afinação de ${key}: ${all.join(' ')} cents`);
  }
  const cents = tuned.get(key);
  if (Math.abs(cents) > 45) throw new Error(`${folder}/${name}: ${cents} cents fora da nota esperada`);
  return { samples: resample(raw, 2 ** ((midi - recorded - cents / 100) / 12)), cents };
}

const finish = (samples, seconds, fall) => fade(samples.slice(0, Math.round(seconds * RATE)), RATE, 0.0015, fall);

/** O mesmo volume percebido do timbre sintetizado, que já está equilibrado com os outros. */
function match(samples, sound) {
  const reference = renderSound(sound, RATE, 0);
  const span = Math.min(samples.length, reference.length, Math.round(0.4 * RATE));
  const gain = rms(reference, 0, span) / rms(samples, 0, span);
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const safe = Math.min(gain, 0.97 / peak);
  for (let i = 0; i < samples.length; i++) samples[i] *= safe;
  return 20 * Math.log10(safe / gain);
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i << 24;
  for (let bit = 0; bit < 8; bit++) value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  return value >>> 0;
});

/** Embala pacotes Opus em Ogg (RFC 3533 e 7845). */
function ogg(head, packets, length) {
  const preSkip = head.readUInt16LE(10);
  const pages = [];
  const add = (group, granule, flags) => {
    const lacing = group.flatMap((packet) => [...Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255]);
    const header = Buffer.alloc(27);
    header.write('OggS', 0);
    header[5] = flags;
    header.writeBigUInt64LE(BigInt(granule), 6);
    header.writeUInt32LE(1, 14);
    header.writeUInt32LE(pages.length, 18);
    header[26] = lacing.length;
    const data = Buffer.concat([header, Buffer.from(lacing), ...group]);
    let crc = 0;
    for (const byte of data) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 255]) >>> 0;
    data.writeUInt32LE(crc, 22);
    pages.push(data);
  };
  const tags = Buffer.concat([Buffer.from('OpusTags'), Buffer.from([4, 0, 0, 0]), Buffer.from('app '), Buffer.alloc(4)]);
  add([head], 0, 2);
  add([tags], 0, 0);
  for (let i = 0; i < packets.length; i += 25) {
    const last = i + 25 >= packets.length;
    const end = Math.min((i + 25) * 960, packets.length * 960);
    add(packets.slice(i, i + 25), last ? preSkip + length : end, last ? 4 : 0);
  }
  return Buffer.concat(pages);
}

async function encode(samples, bitrate) {
  const text = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64');
  const result = await page.evaluate(
    async ({ text, bitrate }) => {
      const data = new Float32Array(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer);
      // Um quadro a mais: o codificador atrasa o som, e o fim não pode ser cortado.
      const padded = new Float32Array(Math.ceil(data.length / 960 + 1) * 960);
      padded.set(data);
      const packets = [];
      let head = null;
      const base64 = (bytes) => btoa(String.fromCharCode(...bytes));
      const encoder = new AudioEncoder({
        output: (chunk, meta) => {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          packets.push(base64(bytes));
          const description = meta?.decoderConfig?.description;
          if (description) head = base64(new Uint8Array(description.buffer ?? description));
        },
        error: (error) => {
          throw error;
        },
      });
      encoder.configure({ codec: 'opus', sampleRate: 48_000, numberOfChannels: 1, bitrate });
      const frames = padded.length;
      encoder.encode(
        new AudioData({ format: 'f32-planar', sampleRate: 48_000, numberOfFrames: frames, numberOfChannels: 1, timestamp: 0, data: padded }),
      );
      await encoder.flush();
      return { head, packets };
    },
    { text, bitrate },
  );
  return ogg(Buffer.from(result.head, 'base64'), result.packets.map((packet) => Buffer.from(packet, 'base64')), samples.length);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
/** Nome do som → notas gravadas → quantas versões. Percussão usa a nota 0. */
const catalog = {};
let total = 0;

async function save(name, midi, variant, samples, sound, bitrate = 96_000, extra = '') {
  const capped = match(samples, sound);
  const file = `${name}-${midi}-${variant}.ogg`;
  const data = await encode(samples, bitrate);
  writeFileSync(join(target, file), data);
  total += data.length;
  ((catalog[name] ??= {})[midi] ??= 0);
  catalog[name][midi]++;
  console.log(file.padEnd(28), `${(data.length / 1024).toFixed(0)} KB`.padStart(7), `${(samples.length / RATE).toFixed(1)}s`, extra, capped < -0.5 ? `limitado pelo pico: ${capped.toFixed(1)} dB` : '');
}

// Notas simples: nome do arquivo original e nota gravada.
const NOTES = {
  piano: { seconds: 4, list: { 'F#3vH': 54, A3vH: 57, C4vH: 60, 'D#4vH': 63, 'F#4vH': 66, A4vH: 69 } },
  violao: { seconds: 3, list: { G3: 55, 'A#3': 58, 'C#4': 61, E4: 64, G4: 67 } },
  guitarra: { seconds: 3.6, list: { G3_s4_01: 55, B3_s5_01: 59, E4_s6_01: 64, G4_s6_01: 67 } },
  baixo: {
    seconds: 2.6,
    list: { E: 28, F: 29, 'F#': 30, G: 31, 'G#': 32, A: 33, 'A#': 34, B: 35, C: 36, 'C#': 37, D: 38, 'D#': 39 },
  },
};
for (const [folder, { seconds, list }] of Object.entries(NOTES)) {
  for (const [name, midi] of Object.entries(list)) {
    const { samples, cents } = await note(folder, name, midi, midi);
    await save(folder, midi, 0, finish(samples, seconds, 0.25), { timbre: folder, midi }, 96_000, `corrigi ${-cents} cents`);
  }
}

/** Abafada: a mesma palhetada, com a queda e a perda de agudos da palma da mão. */
function mute(samples) {
  const dark = filter(filter(samples.slice(0, RATE / 2), RATE, 'grave', 1100), RATE, 'pico', 120, 1, 4);
  const muted = dark.map((value, i) => value * Math.exp((-13 * i) / RATE) + 0.5 * samples[i] * Math.exp((-60 * i) / RATE));
  return finish(muted, 0.4, 0.05);
}

for (const [name, midi] of Object.entries(NOTES.guitarra.list)) {
  const { samples } = await note('guitarra', name, midi, midi);
  await save('guitarra-abafada', midi, 0, mute(samples), { timbre: 'guitarra', midi, muted: true });
}

// Power chords: fundamental, quinta e oitava, cada uma com a sua gravação; depois, uma saturação comum.
const PITCH = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const driven = files
  .map((path) => /^distorcida\/.*\/(([A-G]#?)(\d)_s\d_(\d\d))\.flac$/.exec(path))
  .filter(Boolean)
  .map(([, name, letter, octave, take]) => ({ name, midi: PITCH[letter] + 12 * (Number(octave) + 1), take: Number(take) }));
const nearest = (midi, take) =>
  driven.filter((item) => item.take === take).reduce((best, item) => (Math.abs(item.midi - midi) < Math.abs(best.midi - midi) ? item : best));

for (let root = 40; root <= 51; root += 2) {
  for (let take = 1; take <= 4; take++) {
    const chord = new Float32Array(RATE * 5);
    for (const [index, interval] of [0, 7.02, 12].entries()) {
      const midi = root + interval;
      const chosen = nearest(midi, take);
      const { samples } = await note('distorcida', chosen.name, chosen.midi, midi);
      const gain = [1, 0.8, 0.6][index] / rms(samples, 0, RATE / 2);
      const start = Math.round(index * 0.004 * RATE);
      for (let i = 0; i < samples.length && start + i < chord.length; i++) chord[start + i] += gain * samples[i];
    }
    normalize(chord, 1);
    if (take <= 2) {
      const open = saturate(chord.slice(), 1.8);
      filter(open, RATE, 'agudo', 75);
      filter(open, RATE, 'grave', 6500);
      await save('distorcida', root, take - 1, finish(open, 3.2, 0.3), { timbre: 'distorcida', midi: root });
    }
    await save('distorcida-abafada', root, take - 1, mute(chord), { timbre: 'distorcida', midi: root, muted: true });
  }
}

// Bateria: mistura dos microfones, mantendo o atraso natural entre eles.
const DRUMS = {
  bumbo: { seconds: 0.5, fall: 0.25, mics: { kickmic: 1, oh: 0.3, mid: 0.3 }, hits: [1, 2].map((n) => `kick_snon_vl4_rr${n}`), semitones: -1 },
  caixa: { seconds: 0.5, fall: 0.25, mics: { snaremic: 1, oh: 0.5, mid: 0.3 }, hits: [34, 35, 36].map((n) => `snare_center_vl${n}`), semitones: -1 },
  aro: { seconds: 0.25, fall: 0.1, mics: { snaremic: 1, oh: 0.4 }, hits: [11, 12].map((n) => `snare_crossstick_vl${n}`), semitones: 0 },
  tom: { seconds: 0.9, fall: 0.4, mics: { snaremic: 0.3, oh: 1, mid: 0.5 }, hits: ['htom_center_vl15'], semitones: -1 },
  surdo: { seconds: 1.1, fall: 0.5, mics: { kickmic: 0.5, oh: 1, mid: 0.5 }, hits: ['ltom_center_vl15'], semitones: -1 },
  chimbal: { seconds: 0.25, fall: 0.1, mics: { oh: 1, mid: 0.3 }, hits: [1, 2, 3, 4].map((n) => `hh_closed_vl3_rr${n}`), semitones: 0 },
  aberto: { seconds: 1.2, fall: 0.5, mics: { oh: 1, mid: 0.3 }, hits: ['hh_open_vl3_rr1'], semitones: 0 },
  prato: { seconds: 3, fall: 1.5, mics: { oh: 1, mid: 0.3 }, hits: ['crash_crash_vl3_rr1'], semitones: 0 },
};
for (const [name, { seconds, fall, mics, hits, semitones }] of Object.entries(DRUMS)) {
  for (const [variant, hit] of hits.entries()) {
    const sum = new Float32Array(RATE * 5);
    for (const [mic, gain] of Object.entries(mics)) {
      const samples = normalize(await decode('bateria', `${mic}_${hit}`), gain);
      for (let i = 0; i < Math.min(sum.length, samples.length); i++) sum[i] += samples[i];
    }
    const samples = resample(trim(sum), 2 ** (semitones / 12));
    normalize(samples, 1);
    if (name === 'bumbo' || name === 'caixa') saturate(samples, 1.5);
    if (['chimbal', 'aberto', 'prato'].includes(name)) filter(samples, RATE, 'agudo', 250);
    await save(name, 0, variant, finish(samples, seconds, fall), name, 128_000);
  }
}

writeFileSync(join(root, 'src', 'audio', 'recordings.json'), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Total: ${(total / 1024 / 1024).toFixed(2)} MB`);
await browser.close();
await vite.close();
