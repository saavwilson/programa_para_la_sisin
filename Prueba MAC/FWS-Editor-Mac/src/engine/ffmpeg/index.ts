import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getProjectAssetPath, getProjectWorkDir } from '../project-files';
import type {
  AspectRatio,
  AudioEnhancePreset,
  CutPacing,
  FolderScanResult,
  ReframeMode,
  ReferenceAnalysisResult,
  SilenceAnalysisResult,
  SourceClip,
  SpeechSegment,
  TranscriptDocument,
  TranscriptWord,
  VideoMetadata
} from '../types';

export const SUPPORTED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.mkv',
  '.webm',
  '.m4v',
  '.avi'
]);

const execFileAsync = promisify(execFile);

export const SILENCE_THRESHOLD_SECONDS = 0.4;

export const PACING_SILENCE_THRESHOLDS: Record<CutPacing, number> = {
  smooth: 0.65,
  viral: 0.4,
  fast: 0.25
};

export const TARGET_RESOLUTIONS: Record<AspectRatio, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 }
};

function parseFps(rateRaw?: string): number {
  if (!rateRaw) {
    return 30;
  }
  const parts = rateRaw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num)) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const parsed = Number(rateRaw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export async function probeVideo(
  ffprobePath: string,
  inputPath: string
): Promise<VideoMetadata> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('El archivo de video no existe en la ruta indicada.');
  }

  const { stdout } = await execFileAsync(ffprobePath, [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    inputPath
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
      tags?: { rotate?: string };
      side_data_list?: Array<{ rotation?: number }>;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
  if (!videoStream) {
    throw new Error('No se encontró una pista de video válida en el archivo.');
  }

  let width = Number(videoStream.width ?? 1080);
  let height = Number(videoStream.height ?? 1920);

  const rotationTag = Number(videoStream.tags?.rotate ?? 0);
  const sideRotation = Number(
    videoStream.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ?? 0
  );
  const rotation = Math.abs(rotationTag || sideRotation);
  if (rotation === 90 || rotation === 270) {
    [width, height] = [height, width];
  }

  const durationSeconds = Number(
    parsed.format?.duration ?? videoStream.duration ?? 0
  );
  const hasAudio = Boolean(parsed.streams?.some((s) => s.codec_type === 'audio'));
  const fps = parseFps(videoStream.avg_frame_rate || videoStream.r_frame_rate);

  const orientation: VideoMetadata['orientation'] =
    width > height ? 'horizontal' : height > width ? 'vertical' : 'square';

  return {
    width,
    height,
    durationSeconds: Number.isFinite(durationSeconds) ? Math.max(0, durationSeconds) : 0,
    fps,
    hasAudio,
    orientation
  };
}

export function buildSpeechSegmentsFromSilences(
  durationSeconds: number,
  silences: Array<{ start: number; end: number }>,
  pacing: CutPacing
): SpeechSegment[] {
  const safeDuration = Math.max(0.1, durationSeconds);
  if (silences.length === 0) {
    return [{ start: 0, end: safeDuration, duration: safeDuration }];
  }

  const sorted = [...silences]
    .map((s) => ({
      start: Math.max(0, Math.min(safeDuration, s.start)),
      end: Math.max(0, Math.min(safeDuration, s.end))
    }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const padSeconds = pacing === 'fast' ? 0.04 : 0.06;
  const minSpeechSeconds = 0.14;
  const mergeGapSeconds = 0.12;

  const rawSpeech: SpeechSegment[] = [];
  let cursor = 0;

  for (const silence of sorted) {
    const segStart = Math.max(0, cursor - (cursor > 0 ? padSeconds : 0));
    const segEnd = Math.min(safeDuration, silence.start + padSeconds);
    if (segEnd - segStart >= minSpeechSeconds) {
      rawSpeech.push({
        start: Number(segStart.toFixed(3)),
        end: Number(segEnd.toFixed(3)),
        duration: Number((segEnd - segStart).toFixed(3))
      });
    }
    cursor = Math.max(cursor, silence.end);
  }

  if (cursor < safeDuration) {
    const tailStart = Math.max(0, cursor - (cursor > 0 ? padSeconds : 0));
    if (safeDuration - tailStart >= minSpeechSeconds) {
      rawSpeech.push({
        start: Number(tailStart.toFixed(3)),
        end: Number(safeDuration.toFixed(3)),
        duration: Number((safeDuration - tailStart).toFixed(3))
      });
    }
  }

  if (rawSpeech.length === 0) {
    return [{ start: 0, end: safeDuration, duration: safeDuration }];
  }

  const merged: SpeechSegment[] = [rawSpeech[0]];
  for (let i = 1; i < rawSpeech.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawSpeech[i];
    if (curr.start - prev.end <= mergeGapSeconds) {
      prev.end = Math.max(prev.end, curr.end);
      prev.duration = Number((prev.end - prev.start).toFixed(3));
    } else {
      merged.push(curr);
    }
  }

  return merged;
}

export async function detectSpeechSegments(
  ffmpegPath: string,
  inputPath: string,
  durationSeconds: number,
  pacing: CutPacing,
  hasAudio = true,
  noiseDb = -32,
  signal?: AbortSignal
): Promise<SilenceAnalysisResult> {
  const silenceThresholdSeconds = PACING_SILENCE_THRESHOLDS[pacing];

  if (!hasAudio || durationSeconds <= 0) {
    const safeDur = Math.max(0.1, durationSeconds);
    return {
      durationSeconds: safeDur,
      silenceThresholdSeconds,
      segments: [{ start: 0, end: safeDur, duration: safeDur }],
      removedSilenceSeconds: 0,
      resultingDurationSeconds: safeDur
    };
  }

  const stderrText = await new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('TASK_CANCELLED'));
      return;
    }

    const proc = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-i',
        inputPath,
        '-af',
        `silencedetect=noise=${noiseDb}dB:d=${silenceThresholdSeconds}`,
        '-f',
        'null',
        '-'
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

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
      if (code === 0 || stderr.length > 0) {
        resolve(stderr);
      } else {
        reject(new Error(`FFmpeg silencedetect finalizó con código ${code}`));
      }
    });
  });

  const silences: Array<{ start: number; end: number }> = [];
  let pendingStart: number | null = null;

  for (const line of stderrText.split(/\r?\n/)) {
    const startMatch = /silence_start:\s*([0-9.]+)/.exec(line);
    if (startMatch) {
      pendingStart = Number.parseFloat(startMatch[1]);
      continue;
    }

    const endMatch = /silence_end:\s*([0-9.]+)/.exec(line);
    if (endMatch) {
      const endVal = Number.parseFloat(endMatch[1]);
      const startVal = pendingStart ?? Math.max(0, endVal - silenceThresholdSeconds);
      silences.push({ start: startVal, end: endVal });
      pendingStart = null;
    }
  }

  if (pendingStart !== null && pendingStart < durationSeconds) {
    silences.push({ start: pendingStart, end: durationSeconds });
  }

  const segments = buildSpeechSegmentsFromSilences(
    durationSeconds,
    silences,
    pacing
  );
  const resultingDurationSeconds = Number(
    segments.reduce((acc, s) => acc + s.duration, 0).toFixed(2)
  );
  const removedSilenceSeconds = Number(
    Math.max(0, durationSeconds - resultingDurationSeconds).toFixed(2)
  );

  return {
    durationSeconds,
    silenceThresholdSeconds,
    segments,
    removedSilenceSeconds,
    resultingDurationSeconds
  };
}

export function buildReframeFilterGraph(
  targetAspectRatio: AspectRatio,
  mode: ReframeMode,
  inputLabel: string,
  outputLabel: string
): string {
  const { width, height } = TARGET_RESOLUTIONS[targetAspectRatio];

  if (mode === 'fill') {
    return `${inputLabel}scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}:(iw-${width})/2:(ih-${height})*0.38,setsar=1${outputLabel}`;
  }

  return (
    `${inputLabel}split=2[bg_in][fg_in];` +
    `[bg_in]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=24:4,eq=brightness=-0.08:saturation=1.15[bg_blur];` +
    `[fg_in]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg_fit];` +
    `[bg_blur][fg_fit]overlay=(W-w)/2:(H-h)/2,setsar=1${outputLabel}`
  );
}

export async function generateThumbnail(
  ffmpegPath: string,
  inputPath: string,
  outputPath: string
): Promise<string> {
  await execFileAsync(ffmpegPath, [
    '-y',
    '-ss',
    '0.4',
    '-i',
    inputPath,
    '-vframes',
    '1',
    '-vf',
    'scale=480:-2',
    '-q:v',
    '4',
    outputPath
  ]);
  return outputPath;
}

export async function extractAudioForWhisper(
  ffmpegPath: string,
  inputPath: string,
  wavOutputPath: string,
  signal?: AbortSignal
): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    const proc = spawn(
      ffmpegPath,
      [
        '-y',
        '-hide_banner',
        '-i',
        inputPath,
        '-vn',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        wavOutputPath
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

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
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`No se pudo extraer el audio (${code}): ${stderr.slice(-240)}`));
      }
    });
  });

  return wavOutputPath;
}

export async function analyzeReferenceVideo(
  ffprobePath: string,
  ffmpegPath: string,
  referencePath: string
): Promise<ReferenceAnalysisResult> {
  const metadata = await probeVideo(ffprobePath, referencePath);
  const aspectRatio: AspectRatio =
    metadata.orientation === 'horizontal' ? '16:9' : '9:16';

  const analysis = await detectSpeechSegments(
    ffmpegPath,
    referencePath,
    metadata.durationSeconds,
    'fast',
    metadata.hasAudio
  );

  const segmentCount = analysis.segments.length;
  const minutes = Math.max(metadata.durationSeconds / 60, 0.05);
  const estimatedCutsPerMinute = Math.round(segmentCount / minutes);
  const totalPause = Math.max(0, analysis.removedSilenceSeconds);
  const pauseCount = Math.max(1, segmentCount - 1);
  const averagePauseSeconds = Number((totalPause / pauseCount).toFixed(2));

  const recommendedPacing: CutPacing =
    estimatedCutsPerMinute >= 22
      ? 'fast'
      : estimatedCutsPerMinute >= 10
        ? 'viral'
        : 'smooth';

  return {
    aspectRatio,
    recommendedPacing,
    averagePauseSeconds,
    estimatedCutsPerMinute
  };
}

export function remapTranscriptToSegments(
  transcript: TranscriptDocument,
  segments: SpeechSegment[]
): TranscriptDocument {
  if (segments.length === 0) {
    return transcript;
  }

  const mappedWords: TranscriptWord[] = [];
  let compressedOffset = 0;

  for (const seg of segments) {
    for (const item of transcript.words) {
      const overlapStart = Math.max(item.start, seg.start);
      const overlapEnd = Math.min(item.end, seg.end);
      if (overlapEnd <= overlapStart && !(item.start >= seg.start && item.start <= seg.end)) {
        continue;
      }

      const relStart = Math.max(0, overlapStart - seg.start);
      const relEnd = Math.max(relStart + 0.06, overlapEnd - seg.start);

      mappedWords.push({
        ...item,
        start: Number((compressedOffset + relStart).toFixed(3)),
        end: Number((compressedOffset + relEnd).toFixed(3))
      });
    }
    compressedOffset += seg.duration;
  }

  return {
    ...transcript,
    durationSeconds: Number(compressedOffset.toFixed(3)),
    words: mappedWords
  };
}

export async function scanVideoFolder(
  ffprobePath: string | null,
  folderPath: string
): Promise<FolderScanResult> {
  const resolvedFolder = path.resolve(folderPath);
  if (!fs.existsSync(resolvedFolder) || !fs.statSync(resolvedFolder).isDirectory()) {
    throw new Error('La carpeta seleccionada no existe o no es válida.');
  }

  const entries = fs.readdirSync(resolvedFolder, { withFileTypes: true });
  const videoFiles = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        SUPPORTED_VIDEO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    )
    .map((entry) => entry.name)
    .sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );

  const clips: SourceClip[] = [];
  for (let i = 0; i < videoFiles.length; i++) {
    const fileName = videoFiles[i];
    const fullPath = path.join(resolvedFolder, fileName);
    let width = 1080;
    let height = 1920;
    let durationSeconds = 0;
    let hasAudio = true;
    let orientation: SourceClip['orientation'] = 'vertical';

    if (ffprobePath && fs.existsSync(ffprobePath)) {
      try {
        const meta = await probeVideo(ffprobePath, fullPath);
        width = meta.width;
        height = meta.height;
        durationSeconds = meta.durationSeconds;
        hasAudio = meta.hasAudio;
        orientation = meta.orientation;
      } catch {
        // Keep safe defaults so a single partial file doesn't fail folder scan
      }
    }

    clips.push({
      id: `clip-${i + 1}-${crypto
        .createHash('sha1')
        .update(fullPath)
        .digest('hex')
        .slice(0, 8)}`,
      path: fullPath,
      fileName,
      durationSeconds,
      width,
      height,
      hasAudio,
      orientation,
      enabled: true
    });
  }

  const totalDurationSeconds = Number(
    clips.reduce((acc, c) => acc + c.durationSeconds, 0).toFixed(2)
  );

  return {
    folderPath: resolvedFolder,
    clips,
    totalDurationSeconds
  };
}

export function computeClipsSignature(
  clips: SourceClip[],
  aspectRatio: AspectRatio,
  reframeMode: ReframeMode
): string {
  const enabled = clips.filter((c) => c.enabled);
  const parts = enabled.map((clip) => {
    try {
      const stat = fs.statSync(clip.path);
      return `${clip.path}:${stat.size}:${Math.round(stat.mtimeMs)}`;
    } catch {
      return `${clip.path}:missing`;
    }
  });
  return crypto
    .createHash('sha1')
    .update(`${aspectRatio}|${reframeMode}|${parts.join(';')}`)
    .digest('hex');
}

export async function assembleProjectClips(
  ffmpegPath: string,
  ffprobePath: string | null,
  projectId: string,
  clips: SourceClip[],
  aspectRatio: AspectRatio,
  reframeMode: ReframeMode,
  existingSignature?: string | null,
  onProgress?: (pct: number, message: string) => void,
  signal?: AbortSignal
): Promise<{
  outputPath: string;
  signature: string;
  durationSeconds: number;
  wasAssembled: boolean;
}> {
  const activeClips = clips.filter((c) => c.enabled && fs.existsSync(c.path));
  if (activeClips.length === 0) {
    throw new Error('No hay tomas válidas en el disco para ensamblar.');
  }

  const signature = computeClipsSignature(activeClips, aspectRatio, reframeMode);

  if (activeClips.length === 1) {
    let dur = activeClips[0].durationSeconds;
    if (dur <= 0 && ffprobePath && fs.existsSync(ffprobePath)) {
      try {
        dur = (await probeVideo(ffprobePath, activeClips[0].path)).durationSeconds;
      } catch {
        dur = 0;
      }
    }
    return {
      outputPath: activeClips[0].path,
      signature,
      durationSeconds: dur,
      wasAssembled: false
    };
  }

  const workDir = getProjectWorkDir(projectId);
  const assembledPath = getProjectAssetPath(projectId, 'assembled-raw.mp4');
  const hydratedClips: SourceClip[] = [];

  for (const clip of activeClips) {
    if (
      (clip.durationSeconds <= 0 || !Number.isFinite(clip.durationSeconds)) &&
      ffprobePath &&
      fs.existsSync(ffprobePath)
    ) {
      try {
        const meta = await probeVideo(ffprobePath, clip.path);
        hydratedClips.push({
          ...clip,
          durationSeconds: meta.durationSeconds,
          width: meta.width,
          height: meta.height,
          hasAudio: meta.hasAudio,
          orientation: meta.orientation
        });
        continue;
      } catch {
        // fall through with defaults
      }
    }
    hydratedClips.push(clip);
  }

  const totalDuration = Number(
    hydratedClips
      .reduce((acc, c) => acc + Math.max(0.2, c.durationSeconds), 0)
      .toFixed(2)
  );

  if (
    existingSignature === signature &&
    fs.existsSync(assembledPath) &&
    fs.statSync(assembledPath).size > 1024
  ) {
    onProgress?.(22, 'Usando secuencia de clips ya unida…');
    return {
      outputPath: assembledPath,
      signature,
      durationSeconds: totalDuration,
      wasAssembled: true
    };
  }

  onProgress?.(
    6,
    `Uniendo ${hydratedClips.length} clips de tu carpeta…`
  );

  const inputArgs: string[] = [];
  const filterLines: string[] = [];
  const concatPairs: string[] = [];

  hydratedClips.forEach((clip, idx) => {
    inputArgs.push('-i', clip.path);
    filterLines.push(
      buildReframeFilterGraph(aspectRatio, reframeMode, `[${idx}:v]`, `[vr${idx}]`)
    );
    filterLines.push(`[vr${idx}]fps=30,format=yuv420p[vc${idx}]`);

    if (clip.hasAudio) {
      filterLines.push(
        `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[ac${idx}]`
      );
    } else {
      const safeDur = Math.max(0.2, clip.durationSeconds || 3).toFixed(3);
      filterLines.push(
        `anullsrc=r=48000:cl=stereo:d=${safeDur}[ac${idx}]`
      );
    }
    concatPairs.push(`[vc${idx}][ac${idx}]`);
  });

  filterLines.push(
    `${concatPairs.join('')}concat=n=${hydratedClips.length}:v=1:a=1[v_all][a_all]`
  );

  const tempPath = `${assembledPath}.tmp.mp4`;
  if (fs.existsSync(tempPath)) {
    fs.unlinkSync(tempPath);
  }

  let lastPct = 6;
  let lastTick = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('TASK_CANCELLED'));
        return;
      }

      const proc = spawn(
        ffmpegPath,
        [
          '-y',
          '-hide_banner',
          ...inputArgs,
          '-filter_complex',
          filterLines.join(';'),
          '-map',
          '[v_all]',
          '-map',
          '[a_all]',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '19',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-movflags',
          '+faststart',
          '-progress',
          'pipe:1',
          '-nostats',
          tempPath
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );

      let stderrTail = '';
      proc.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-800);
      });

      proc.stdout?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        for (const line of text.split(/\r?\n/)) {
          if (line.startsWith('out_time_us=')) {
            const us = Number.parseInt(line.slice('out_time_us='.length), 10);
            if (Number.isFinite(us) && us > 0) {
              const sec = us / 1_000_000;
              const pct = Math.min(
                24,
                Math.max(6, 6 + Math.round((sec / Math.max(0.5, totalDuration)) * 18))
              );
              const now = Date.now();
              if (pct > lastPct && now - lastTick >= 200) {
                lastPct = pct;
                lastTick = now;
                onProgress?.(
                  pct,
                  `Uniendo ${hydratedClips.length} clips (${pct}%)…`
                );
              }
            }
          }
        }
      });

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
        if (code === 0 && fs.existsSync(tempPath)) {
          resolve();
        } else {
          reject(
            new Error(
              `No se pudieron unir los clips de la carpeta (código ${code}): ${stderrTail.slice(
                -240
              )}`
            )
          );
        }
      });
    });

    if (fs.existsSync(assembledPath)) {
      fs.unlinkSync(assembledPath);
    }
    fs.renameSync(tempPath, assembledPath);

    return {
      outputPath: assembledPath,
      signature,
      durationSeconds: totalDuration,
      wasAssembled: true
    };
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}

export function buildAudioEnhanceFilterChain(
  preset: AudioEnhancePreset
): string {
  if (preset === 'studio-podcast') {
    return 'aresample=48000,aformat=channel_layouts=stereo,highpass=f=75,lowpass=f=14500,afftdn=nf=-22,equalizer=f=180:width_type=q:width=1.2:g=2,equalizer=f=3200:width_type=q:width=1.4:g=3,acompressor=threshold=-18dB:ratio=3.5:attack=4:release=100:makeup=3,loudnorm=I=-14:TP=-1.5:LRA=9';
  }
  if (preset === 'clean-voice') {
    return 'aresample=48000,aformat=channel_layouts=stereo,highpass=f=85,lowpass=f=13500,afftdn=nf=-25,acompressor=threshold=-20dB:ratio=3:attack=5:release=120:makeup=2,loudnorm=I=-15:TP=-1.5:LRA=10';
  }
  return 'aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11';
}
