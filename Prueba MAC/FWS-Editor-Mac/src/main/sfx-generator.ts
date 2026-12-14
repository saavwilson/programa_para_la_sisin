import fs from 'node:fs';
import path from 'node:path';

const SAMPLE_RATE = 44100;

export const VIRAL_SFX_FILES = [
  'pop.wav',
  'whoosh.wav',
  'ding.wav',
  'riser.wav',
  'click.wav'
] as const;

function encodeMonoWav(samples: Float32Array): Buffer {
  const numSamples = samples.length;
  const dataByteLength = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataByteLength);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  return buffer;
}

function buildPopSamples(): Float32Array {
  const duration = 0.12;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  let phase = 0;

  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 720 * Math.exp(-t * 18) + 180;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 28);
    out[i] = Math.sin(phase) * env * 0.72;
  }

  return out;
}

function buildWhooshSamples(): Float32Array {
  const duration = 0.34;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  let seed = 0x13579bdf;
  let lp = 0;

  for (let i = 0; i < count; i++) {
    const t = i / duration;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    const alpha = 0.05 + 0.35 * Math.sin(Math.PI * t);
    lp = lp + alpha * (noise - lp);
    const env = Math.sin(Math.PI * t) ** 1.6;
    out[i] = lp * env * 0.65;
  }

  return out;
}

function buildDingSamples(): Float32Array {
  const duration = 0.45;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 9);
    const tone =
      Math.sin(2 * Math.PI * 1046.5 * t) * 0.6 +
      Math.sin(2 * Math.PI * 1567.98 * t) * 0.25 +
      Math.sin(2 * Math.PI * 2093 * t) * 0.15;
    out[i] = tone * env * 0.68;
  }

  return out;
}

function buildRiserSamples(): Float32Array {
  const duration = 0.42;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  let phase = 0;

  for (let i = 0; i < count; i++) {
    const u = i / count;
    const freq = 220 + 660 * (u * u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = u * (1 - Math.max(0, (u - 0.88) / 0.12));
    out[i] = (Math.sin(phase) * 0.7 + Math.sin(phase * 2) * 0.2) * env * 0.55;
  }

  return out;
}

function buildClickSamples(): Float32Array {
  const duration = 0.055;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 95);
    out[i] =
      (Math.sin(2 * Math.PI * 1450 * t) * 0.65 +
        Math.sin(2 * Math.PI * 320 * t) * 0.35) *
      env *
      0.75;
  }

  return out;
}

export function generateViralSfxPack(targetDir: string): string[] {
  fs.mkdirSync(targetDir, { recursive: true });

  const builders: Record<(typeof VIRAL_SFX_FILES)[number], () => Float32Array> = {
    'pop.wav': buildPopSamples,
    'whoosh.wav': buildWhooshSamples,
    'ding.wav': buildDingSamples,
    'riser.wav': buildRiserSamples,
    'click.wav': buildClickSamples
  };

  const writtenFiles: string[] = [];
  for (const filename of VIRAL_SFX_FILES) {
    const filePath = path.join(targetDir, filename);
    const wavBuffer = encodeMonoWav(builders[filename]());
    fs.writeFileSync(filePath, wavBuffer);
    writtenFiles.push(filePath);
  }

  return writtenFiles;
}
