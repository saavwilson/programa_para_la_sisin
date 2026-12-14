import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { extractAudioForWhisper } from '../ffmpeg';
import type { TranscriptDocument, TranscriptWord } from '../types';

export type WhisperModelSize = 'base' | 'small' | 'medium';

export interface TranscriptionOptions {
  whisperCliPath: string;
  modelPath: string;
  ffmpegPath: string;
  inputPath: string;
  workDir: string;
  language?: string;
  onProgress?: (pct: number, message: string) => void;
  signal?: AbortSignal;
}

interface WhisperTokenRaw {
  text?: string;
  offsets?: { from?: number; to?: number };
  p?: number;
}

interface WhisperSegmentRaw {
  text?: string;
  offsets?: { from?: number; to?: number };
  tokens?: WhisperTokenRaw[];
}

interface WhisperJsonOutput {
  result?: { language?: string };
  transcription?: WhisperSegmentRaw[];
}

function isSpecialWhisperToken(tokenText: string): boolean {
  const trimmed = tokenText.trim();
  return (
    !trimmed ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('<|') && trimmed.endsWith('|>'))
  );
}

function parseWordsFromWhisperJson(raw: WhisperJsonOutput): TranscriptWord[] {
  const words: TranscriptWord[] = [];
  const segments = raw.transcription ?? [];

  for (const segment of segments) {
    const tokens = segment.tokens ?? [];
    let currentWord = '';
    let currentStartMs: number | null = null;
    let currentEndMs: number | null = null;
    let confidenceSum = 0;
    let confidenceCount = 0;

    const flushWord = () => {
      const cleaned = currentWord.trim();
      if (cleaned && currentStartMs !== null && currentEndMs !== null) {
        const start = Number(Math.max(0, currentStartMs / 1000).toFixed(3));
        const end = Number(Math.max(start + 0.08, currentEndMs / 1000).toFixed(3));
        words.push({
          word: cleaned,
          start,
          end,
          ...(confidenceCount > 0
            ? { confidence: Number((confidenceSum / confidenceCount).toFixed(2)) }
            : {})
        });
      }
      currentWord = '';
      currentStartMs = null;
      currentEndMs = null;
      confidenceSum = 0;
      confidenceCount = 0;
    };

    if (tokens.length > 0) {
      for (const token of tokens) {
        const text = token.text ?? '';
        if (isSpecialWhisperToken(text)) {
          continue;
        }

        const startsNewWord = /^\s/.test(text) && currentWord.length > 0;
        if (startsNewWord) {
          flushWord();
        }

        const fromMs = token.offsets?.from ?? segment.offsets?.from ?? 0;
        const toMs = token.offsets?.to ?? segment.offsets?.to ?? fromMs + 80;

        if (currentStartMs === null) {
          currentStartMs = fromMs;
        }
        currentEndMs = Math.max(currentStartMs + 60, toMs);
        currentWord += text;

        if (typeof token.p === 'number') {
          confidenceSum += token.p;
          confidenceCount += 1;
        }
      }
      flushWord();
      continue;
    }

    // Fallback when token timestamps are absent: split segment text proportionally
    const segText = (segment.text ?? '').trim();
    if (!segText) {
      continue;
    }
    const segWords = segText.split(/\s+/).filter(Boolean);
    const fromMs = segment.offsets?.from ?? 0;
    const toMs = segment.offsets?.to ?? fromMs + segWords.length * 250;
    const spanMs = Math.max(100, toMs - fromMs);
    const stepMs = spanMs / Math.max(1, segWords.length);

    segWords.forEach((w, idx) => {
      const start = Number(((fromMs + idx * stepMs) / 1000).toFixed(3));
      const end = Number(((fromMs + (idx + 1) * stepMs) / 1000).toFixed(3));
      words.push({ word: w, start, end });
    });
  }

  return words;
}

export async function transcribeWithLocalWhisper(
  options: TranscriptionOptions
): Promise<TranscriptDocument> {
  const {
    whisperCliPath,
    modelPath,
    ffmpegPath,
    inputPath,
    workDir,
    language = 'auto',
    onProgress,
    signal
  } = options;

  if (!fs.existsSync(whisperCliPath)) {
    throw new Error('No se encontró el motor whisper.cpp instalado.');
  }
  if (!fs.existsSync(modelPath)) {
    throw new Error('No se encontró el modelo de voz Whisper instalado.');
  }

  let effectiveWhisperPath = whisperCliPath;
  const whisperBase = path.basename(whisperCliPath).toLowerCase();
  if (whisperBase === 'main.exe' || whisperBase === 'main') {
    const preferredSibling = path.join(
      path.dirname(whisperCliPath),
      process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'
    );
    if (fs.existsSync(preferredSibling)) {
      effectiveWhisperPath = preferredSibling;
    }
  }

  fs.mkdirSync(workDir, { recursive: true });
  const wavPath = path.join(workDir, 'whisper-input-16k.wav');
  const outPrefix = path.join(workDir, 'whisper-raw');
  const jsonOutputPath = `${outPrefix}.json`;

  try {
    onProgress?.(10, 'Preparando audio para transcripción…');
    await extractAudioForWhisper(ffmpegPath, inputPath, wavPath, signal);

    onProgress?.(25, 'Transcribiendo voz palabra por palabra…');

    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('TASK_CANCELLED'));
        return;
      }

      const args = [
        '-m',
        modelPath,
        '-f',
        wavPath,
        '-l',
        language,
        '-ojf',
        '-of',
        outPrefix,
        '-pp'
      ];

      const proc = spawn(effectiveWhisperPath, args, {
        cwd: path.dirname(effectiveWhisperPath),
        stdio: ['ignore', 'pipe', 'pipe']
      });

      let logs = '';
      const handleLog = (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        logs = (logs + text).slice(-4000);
        const match = /progress\s*=\s*(\d{1,3})%/i.exec(text);
        if (match) {
          const rawPct = Number.parseInt(match[1], 10);
          const scaledPct = 25 + Math.round((Math.min(100, rawPct) / 100) * 70);
          onProgress?.(scaledPct, `Transcribiendo audio (${rawPct}%)…`);
        }
      };

      proc.stdout?.on('data', handleLog);
      proc.stderr?.on('data', handleLog);

      const onAbort = () => {
        proc.kill('SIGTERM');
        reject(new Error('TASK_CANCELLED'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      proc.on('error', (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      });

      proc.on('close', (code) => {
        signal?.removeEventListener('abort', onAbort);
        if (code === 0 && fs.existsSync(jsonOutputPath)) {
          resolve();
        } else {
          reject(
            new Error(
              `Whisper finalizó con código ${code}. ${logs.slice(-300).trim()}`
            )
          );
        }
      });
    });

    const parsedJson = JSON.parse(
      fs.readFileSync(jsonOutputPath, 'utf-8')
    ) as WhisperJsonOutput;
    const words = parseWordsFromWhisperJson(parsedJson);
    const lastEnd = words.length > 0 ? words[words.length - 1].end : 0;

    onProgress?.(100, 'Transcripción completada.');
    return {
      version: 1,
      language: parsedJson.result?.language ?? language,
      durationSeconds: lastEnd,
      words
    };
  } finally {
    for (const tempFile of [wavPath, jsonOutputPath]) {
      if (fs.existsSync(tempFile)) {
        try {
          fs.unlinkSync(tempFile);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }
}
