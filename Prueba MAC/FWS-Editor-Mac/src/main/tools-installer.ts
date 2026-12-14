import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { app } from 'electron';
import type {
  InstalledToolPaths,
  ToolId,
  ToolProgressEvent,
  ToolStatus
} from '../shared/tools';
import {
  AI_SKILLS_PACK_VERSION,
  installAiAgentsPack,
  isAiAgentsPackInstalled
} from './ai-skills-pack';
import { generateViralSfxPack, VIRAL_SFX_FILES } from './sfx-generator';

const execFileAsync = promisify(execFile);

const USER_AGENT = 'FWS-Editor/0.1.0';
const FFMPEG_RELEASE_TAG = 'b6.1.1';
const WHISPER_MODEL_FILENAME = 'ggml-small-q5_1.bin';
const WHISPER_MODEL_URL =
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin';
const MIN_WHISPER_MODEL_BYTES = 100 * 1024 * 1024;
const PROGRESS_THROTTLE_MS = 150;

interface ToolDefinition {
  id: ToolId;
  name: string;
  technicalName: string;
  description: string;
  estimatedSizeMb: number;
}

const TOOL_DEFINITIONS: Record<ToolId, ToolDefinition> = {
  ffmpeg: {
    id: 'ffmpeg',
    name: 'Motor de Video y Audio',
    technicalName: 'FFmpeg + FFprobe',
    description:
      'Corta silencios automáticamente, normaliza tu voz y adapta el video a 9:16 o 16:9.',
    estimatedSizeMb: 75
  },
  'whisper-engine': {
    id: 'whisper-engine',
    name: 'Motor de Transcripción',
    technicalName: 'whisper.cpp nativo',
    description:
      'Convierte voz en subtítulos palabra por palabra sin instalar Python.',
    estimatedSizeMb: 15
  },
  'whisper-model': {
    id: 'whisper-model',
    name: 'Modelo de Voz IA',
    technicalName: 'Whisper Small (q5_1)',
    description:
      'Modelo offline en español y multilingüe para subtítulos de alta precisión.',
    estimatedSizeMb: 190
  },
  'sfx-pack': {
    id: 'sfx-pack',
    name: 'Sonidos de Impacto',
    technicalName: 'Paquete SFX WAV (5)',
    description:
      'Efectos pop, whoosh, ding, riser y click listos para acentuar cortes y textos.',
    estimatedSizeMb: 1
  },
  'ai-agents': {
    id: 'ai-agents',
    name: 'Guía IA · 3 Agentes y Skills',
    technicalName: 'Antigravity + Gemini',
    description:
      'Instala las 3 skills de edición profesional (Ritmo, Subtítulos y QA) guiadas por IA.',
    estimatedSizeMb: 1
  }
};

const TOOL_ORDER: ToolId[] = [
  'ffmpeg',
  'whisper-engine',
  'whisper-model',
  'sfx-pack',
  'ai-agents'
];

interface ToolManifestEntry {
  version: string | null;
  installedPath: string | null;
  secondaryPath?: string | null;
  installedAt: string;
}

type ToolsManifest = Partial<Record<ToolId, ToolManifestEntry>>;

interface ActiveInstallState {
  controller: AbortController;
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  promise: Promise<ToolStatus>;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  assets?: GitHubReleaseAsset[];
}

const activeInstalls = new Map<ToolId, ActiveInstallState>();
const lastErrors = new Map<ToolId, string>();

function getToolsRootDir(): string {
  return path.join(app.getPath('userData'), 'fws-tools');
}

function getToolSubdir(toolId: ToolId): string {
  const folderMap: Record<ToolId, string> = {
    ffmpeg: 'ffmpeg',
    'whisper-engine': 'whisper',
    'whisper-model': 'models',
    'sfx-pack': 'sfx',
    'ai-agents': 'ai-agents'
  };
  return path.join(getToolsRootDir(), folderMap[toolId]);
}

function getManifestPath(): string {
  return path.join(getToolsRootDir(), 'manifest.json');
}

function readManifest(): ToolsManifest {
  const manifestPath = getManifestPath();
  if (!fs.existsSync(manifestPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    return JSON.parse(raw) as ToolsManifest;
  } catch {
    return {};
  }
}

function writeManifest(manifest: ToolsManifest): void {
  const rootDir = getToolsRootDir();
  fs.mkdirSync(rootDir, { recursive: true });
  const target = getManifestPath();
  const tmpPath = `${target}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
  fs.renameSync(tmpPath, target);
}

function fileExistsNonEmpty(filePath: string | null | undefined, minBytes = 1): boolean {
  if (!filePath) {
    return false;
  }
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size >= minBytes;
  } catch {
    return false;
  }
}

function findFileRecursive(
  dir: string,
  candidates: string[],
  maxDepth = 4
): string | null {
  for (const candidate of candidates) {
    const found = findSingleFileRecursive(dir, candidate.toLowerCase(), maxDepth);
    if (found) {
      return found;
    }
  }
  return null;
}

function findSingleFileRecursive(
  dir: string,
  targetLowerName: string,
  maxDepth: number
): string | null {
  if (maxDepth < 0 || !fs.existsSync(dir)) {
    return null;
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  for (const entry of entries) {
    if (entry.isFile() && entry.name.toLowerCase() === targetLowerName) {
      return path.join(dir, entry.name);
    }
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findSingleFileRecursive(
        path.join(dir, entry.name),
        targetLowerName,
        maxDepth - 1
      );
      if (found) {
        return found;
      }
    }
  }

  return null;
}

export function resolvePreferredWhisperBinary(
  candidatePath: string | null | undefined,
  whisperRootDir: string
): string | null {
  const preferredName =
    process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const orderedCandidates =
    process.platform === 'win32'
      ? ['whisper-cli.exe', 'main.exe']
      : ['whisper-cli', 'main'];

  if (candidatePath && fileExistsNonEmpty(candidatePath, 1024)) {
    const baseName = path.basename(candidatePath).toLowerCase();
    if (baseName === 'main.exe' || baseName === 'main') {
      const siblingPreferred = path.join(
        path.dirname(candidatePath),
        preferredName
      );
      if (fileExistsNonEmpty(siblingPreferred, 1024)) {
        return siblingPreferred;
      }
      const rootPreferred = findSingleFileRecursive(
        whisperRootDir,
        preferredName.toLowerCase(),
        4
      );
      if (rootPreferred && fileExistsNonEmpty(rootPreferred, 1024)) {
        return rootPreferred;
      }
    }
    return candidatePath;
  }

  const localFound = findFileRecursive(whisperRootDir, orderedCandidates);
  if (localFound && fileExistsNonEmpty(localFound, 1024)) {
    return localFound;
  }

  return null;
}

function resolveFfmpegPaths(manifest: ToolsManifest): {
  ffmpeg: string | null;
  ffprobe: string | null;
} {
  const dir = getToolSubdir('ffmpeg');
  const ext = process.platform === 'win32' ? '.exe' : '';
  const entry = manifest.ffmpeg;

  const ffmpegCandidate =
    entry?.installedPath && fileExistsNonEmpty(entry.installedPath, 1024)
      ? entry.installedPath
      : path.join(dir, `ffmpeg${ext}`);

  const ffprobeCandidate =
    entry?.secondaryPath && fileExistsNonEmpty(entry.secondaryPath, 1024)
      ? entry.secondaryPath
      : path.join(dir, `ffprobe${ext}`);

  return {
    ffmpeg: fileExistsNonEmpty(ffmpegCandidate, 1024) ? ffmpegCandidate : null,
    ffprobe: fileExistsNonEmpty(ffprobeCandidate, 1024) ? ffprobeCandidate : null
  };
}

export function resolveBundledWhisperPath(
  resourcesPath: string | undefined = process.resourcesPath
): string | null {
  if (!resourcesPath) {
    return null;
  }
  const binaryName =
    process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const bundledPath = path.join(resourcesPath, 'bundled-tools', binaryName);
  return fileExistsNonEmpty(bundledPath, 1024) ? bundledPath : null;
}

function resolveWhisperEnginePath(manifest: ToolsManifest): string | null {
  const bundled = resolveBundledWhisperPath();
  if (bundled) {
    return bundled;
  }

  const entry = manifest['whisper-engine'];
  const dir = getToolSubdir('whisper-engine');
  const resolved = resolvePreferredWhisperBinary(entry?.installedPath, dir);

  if (resolved) {
    if (entry && entry.installedPath !== resolved) {
      entry.installedPath = resolved;
      try {
        writeManifest(manifest);
      } catch {
        // Ignore non-fatal manifest persistence errors
      }
    }
    return resolved;
  }

  if (process.platform === 'darwin') {
    for (const brewPath of [
      '/opt/homebrew/bin/whisper-cli',
      '/usr/local/bin/whisper-cli'
    ]) {
      if (fileExistsNonEmpty(brewPath, 1024)) {
        return brewPath;
      }
    }
  }

  return null;
}

function resolveWhisperModelPath(manifest: ToolsManifest): string | null {
  const entry = manifest['whisper-model'];
  if (
    entry?.installedPath &&
    fileExistsNonEmpty(entry.installedPath, MIN_WHISPER_MODEL_BYTES)
  ) {
    return entry.installedPath;
  }

  const defaultPath = path.join(
    getToolSubdir('whisper-model'),
    WHISPER_MODEL_FILENAME
  );
  return fileExistsNonEmpty(defaultPath, MIN_WHISPER_MODEL_BYTES)
    ? defaultPath
    : null;
}

function resolveSfxDir(): string | null {
  const sfxDir = getToolSubdir('sfx-pack');
  const allPresent = VIRAL_SFX_FILES.every((file) =>
    fileExistsNonEmpty(path.join(sfxDir, file), 100)
  );
  return allPresent ? sfxDir : null;
}

export function getAiAgentsDir(): string {
  return getToolSubdir('ai-agents');
}

function resolveAiAgentsDir(): string | null {
  const dir = getAiAgentsDir();
  return isAiAgentsPackInstalled(dir) ? dir : null;
}

export function getInstalledToolPaths(): InstalledToolPaths {
  const manifest = readManifest();
  const ffmpegPaths = resolveFfmpegPaths(manifest);
  return {
    ffmpeg: ffmpegPaths.ffmpeg,
    ffprobe: ffmpegPaths.ffprobe,
    whisperCli: resolveWhisperEnginePath(manifest),
    whisperModel: resolveWhisperModelPath(manifest),
    sfxDir: resolveSfxDir(),
    aiAgentsDir: resolveAiAgentsDir()
  };
}

function buildToolStatus(toolId: ToolId, manifest: ToolsManifest): ToolStatus {
  const def = TOOL_DEFINITIONS[toolId];
  const active = activeInstalls.get(toolId);
  if (active) {
    return {
      ...def,
      state: 'installing',
      progressPct: active.progressPct,
      downloadedBytes: active.downloadedBytes,
      totalBytes: active.totalBytes,
      installedPath: null,
      version: null,
      errorMessage: null
    };
  }

  let installedPath: string | null = null;
  if (toolId === 'ffmpeg') {
    const { ffmpeg, ffprobe } = resolveFfmpegPaths(manifest);
    installedPath = ffmpeg && ffprobe ? ffmpeg : null;
  } else if (toolId === 'whisper-engine') {
    installedPath = resolveWhisperEnginePath(manifest);
  } else if (toolId === 'whisper-model') {
    installedPath = resolveWhisperModelPath(manifest);
  } else if (toolId === 'sfx-pack') {
    installedPath = resolveSfxDir();
  } else {
    installedPath = resolveAiAgentsDir();
  }

  if (installedPath) {
    const isBundledWhisper =
      toolId === 'whisper-engine' && installedPath === resolveBundledWhisperPath();
    return {
      ...def,
      state: 'installed',
      progressPct: 100,
      downloadedBytes: 0,
      totalBytes: 0,
      installedPath,
      version:
        manifest[toolId]?.version ?? (isBundledWhisper ? 'incluido' : null),
      errorMessage: null
    };
  }

  const err = lastErrors.get(toolId) ?? null;
  return {
    ...def,
    state: err ? 'error' : 'not-installed',
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    installedPath: null,
    version: null,
    errorMessage: err
  };
}

export function getToolsStatus(): ToolStatus[] {
  const manifest = readManifest();
  return TOOL_ORDER.map((id) => buildToolStatus(id, manifest));
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const combinedSignal =
    typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      : signal;
  const response = await fetch(url, {
    signal: combinedSignal,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/vnd.github+json'
    }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al consultar ${url}`);
  }
  return (await response.json()) as T;
}

async function downloadFileWithProgress(
  url: string,
  destinationPath: string,
  signal: AbortSignal,
  onProgress: (downloadedBytes: number, totalBytes: number) => void
): Promise<void> {
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  const tempPath = `${destinationPath}.part`;

  const response = await fetch(url, {
    signal,
    redirect: 'follow',
    headers: { 'User-Agent': USER_AGENT }
  });

  if (!response.ok || !response.body) {
    throw new Error(`No se pudo descargar (${response.status})`);
  }

  const totalBytes = Number.parseInt(
    response.headers.get('content-length') ?? '0',
    10
  );

  const fileStream = fs.createWriteStream(tempPath);
  fileStream.on('error', () => {});
  const reader = response.body.getReader();
  let downloadedBytes = 0;
  let lastReportAt = 0;

  const readChunkWithTimeout = async () => {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                'La descarga se detuvo por falta de conexión. Inténtalo de nuevo.'
              )
            );
          }, 45_000);
        })
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  };

  try {
    while (true) {
      if (signal.aborted) {
        throw new Error('INSTALL_CANCELLED');
      }
      const { done, value } = await readChunkWithTimeout();
      if (done) {
        break;
      }
      if (value) {
        downloadedBytes += value.byteLength;
        if (!fileStream.write(value)) {
          await new Promise<void>((resolve, reject) => {
            let settled = false;
            const cleanup = () => {
              fileStream.removeListener('drain', onDrain);
              fileStream.removeListener('error', onErr);
              fileStream.removeListener('close', onClose);
            };
            const finish = (err?: Error) => {
              if (settled) {
                return;
              }
              settled = true;
              cleanup();
              if (err) {
                reject(err);
              } else {
                resolve();
              }
            };
            const onDrain = () => finish();
            const onErr = (err: Error) => finish(err);
            const onClose = () =>
              finish(new Error('No se pudo seguir escribiendo la descarga en el disco.'));
            fileStream.once('drain', onDrain);
            fileStream.once('error', onErr);
            fileStream.once('close', onClose);
          });
        }

        const now = Date.now();
        if (now - lastReportAt >= PROGRESS_THROTTLE_MS) {
          lastReportAt = now;
          onProgress(downloadedBytes, totalBytes);
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      fileStream.on('error', reject);
      fileStream.end(() => resolve());
    });

    onProgress(downloadedBytes, totalBytes || downloadedBytes);
    if (fs.existsSync(destinationPath)) {
      fs.unlinkSync(destinationPath);
    }
    fs.renameSync(tempPath, destinationPath);
  } catch (err) {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
    fileStream.destroy();
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
    throw err;
  }
}

async function clearMacQuarantine(filePath: string): Promise<void> {
  if (process.platform !== 'darwin') {
    return;
  }
  try {
    await execFileAsync('xattr', ['-d', 'com.apple.quarantine', filePath]);
  } catch {
    // Attribute may not exist; safe to ignore
  }
}

async function downloadMaybeGzipped(
  url: string,
  destinationPath: string,
  signal: AbortSignal,
  onProgress: (downloadedBytes: number, totalBytes: number) => void
): Promise<void> {
  if (!url.endsWith('.gz')) {
    await downloadFileWithProgress(url, destinationPath, signal, onProgress);
    if (process.platform !== 'win32') {
      fs.chmodSync(destinationPath, 0o755);
      await clearMacQuarantine(destinationPath);
    }
    return;
  }

  const gzPath = `${destinationPath}.gz`;
  await downloadFileWithProgress(url, gzPath, signal, onProgress);
  try {
    await pipeline(
      fs.createReadStream(gzPath),
      zlib.createGunzip(),
      fs.createWriteStream(destinationPath)
    );
    if (process.platform !== 'win32') {
      fs.chmodSync(destinationPath, 0o755);
      await clearMacQuarantine(destinationPath);
    }
  } finally {
    if (fs.existsSync(gzPath)) {
      fs.unlinkSync(gzPath);
    }
  }
}

async function extractZipWithSystemTar(
  zipPath: string,
  targetDir: string
): Promise<void> {
  fs.mkdirSync(targetDir, { recursive: true });
  await execFileAsync('tar', ['-xf', zipPath, '-C', targetDir]);
}

function getPlatformArchTag(): string {
  return `${process.platform}-${process.arch}`;
}

function pickFfmpegAssetUrl(
  assets: GitHubReleaseAsset[],
  binaryName: 'ffmpeg' | 'ffprobe'
): string | null {
  const platArch = getPlatformArchTag();
  const ext = process.platform === 'win32' ? '.exe' : '';
  const preferredNames = [
    `${binaryName}-${platArch}${ext}.gz`,
    `${binaryName}-${platArch}${ext}`,
    `${binaryName}-${platArch}.gz`,
    `${binaryName}-${platArch}`
  ];

  for (const name of preferredNames) {
    const match = assets.find((asset) => asset.name === name);
    if (match) {
      return match.browser_download_url;
    }
  }
  return null;
}

async function performFfmpegInstall(
  signal: AbortSignal,
  report: (pct: number, dl: number, total: number, msg?: string) => void
): Promise<ToolManifestEntry> {
  const targetDir = getToolSubdir('ffmpeg');
  fs.mkdirSync(targetDir, { recursive: true });

  const platArch = getPlatformArchTag();
  const ext = process.platform === 'win32' ? '.exe' : '';

  let releaseTag = FFMPEG_RELEASE_TAG;
  let ffmpegUrl = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE_TAG}/ffmpeg-${platArch}${ext}`;
  let ffprobeUrl = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE_TAG}/ffprobe-${platArch}${ext}`;

  try {
    const release = await fetchJson<GitHubReleaseResponse>(
      `https://api.github.com/repos/eugeneware/ffmpeg-static/releases/tags/${FFMPEG_RELEASE_TAG}`,
      signal
    );
    const assets = release.assets ?? [];
    releaseTag = release.tag_name ?? FFMPEG_RELEASE_TAG;
    ffmpegUrl = pickFfmpegAssetUrl(assets, 'ffmpeg') ?? ffmpegUrl;
    ffprobeUrl = pickFfmpegAssetUrl(assets, 'ffprobe') ?? ffprobeUrl;
  } catch (err) {
    if (signal.aborted) {
      throw err;
    }
    // Fallback to direct release URLs
  }

  const ffmpegDest = path.join(targetDir, `ffmpeg${ext}`);
  const ffprobeDest = path.join(targetDir, `ffprobe${ext}`);

  try {
    await downloadMaybeGzipped(ffmpegUrl, ffmpegDest, signal, (dl, total) => {
      const pct = total > 0 ? Math.round((dl / total) * 55) : 25;
      report(pct, dl, total, 'Descargando FFmpeg…');
    });

    await downloadMaybeGzipped(ffprobeUrl, ffprobeDest, signal, (dl, total) => {
      const pct = 55 + (total > 0 ? Math.round((dl / total) * 45) : 25);
      report(Math.min(99, pct), dl, total, 'Descargando FFprobe…');
    });

    return {
      version: releaseTag,
      installedPath: ffmpegDest,
      secondaryPath: ffprobeDest,
      installedAt: new Date().toISOString()
    };
  } catch (err) {
    if (process.platform === 'darwin' && !signal.aborted) {
      for (const prefix of ['/opt/homebrew/bin', '/usr/local/bin']) {
        const brewFfmpeg = path.join(prefix, 'ffmpeg');
        const brewFfprobe = path.join(prefix, 'ffprobe');
        if (
          fileExistsNonEmpty(brewFfmpeg, 1024) &&
          fileExistsNonEmpty(brewFfprobe, 1024)
        ) {
          return {
            version: 'homebrew',
            installedPath: brewFfmpeg,
            secondaryPath: brewFfprobe,
            installedAt: new Date().toISOString()
          };
        }
      }
    }
    throw err;
  }
}

export function pickWhisperZipAsset(
  assets: GitHubReleaseAsset[]
): GitHubReleaseAsset | null {
  const zips = assets.filter((asset) => asset.name.toLowerCase().endsWith('.zip'));

  if (process.platform === 'win32') {
    if (process.arch === 'arm64') {
      return (
        zips.find((a) => /win.*cpu.*arm64|win.*arm64|arm64.*win/i.test(a.name)) ??
        zips.find((a) => a.name === 'whisper-bin-x64.zip') ??
        zips.find((a) => /bin-x64|win.*x64/i.test(a.name)) ??
        null
      );
    }
    return (
      zips.find((a) => a.name === 'whisper-bin-x64.zip') ??
      zips.find((a) => /whisper-bin-.*x64\.zip$/i.test(a.name)) ??
      zips.find((a) => /win.*x64|x64.*win/i.test(a.name)) ??
      null
    );
  }

  if (process.platform === 'darwin') {
    const archPattern = process.arch === 'arm64' ? /arm64/i : /x86_64|x64|intel/i;
    return (
      zips.find((a) => /mac|darwin|osx/i.test(a.name) && archPattern.test(a.name)) ??
      zips.find((a) => /mac|darwin|osx/i.test(a.name) && /universal/i.test(a.name)) ??
      zips.find((a) => /mac|darwin|osx/i.test(a.name)) ??
      null
    );
  }

  return null;
}

const WHISPER_FALLBACK_TAG = 'b5907';

async function performWhisperEngineInstall(
  signal: AbortSignal,
  report: (pct: number, dl: number, total: number, msg?: string) => void
): Promise<ToolManifestEntry> {
  const bundled = resolveBundledWhisperPath();
  if (bundled) {
    report(100, 1, 1, 'Incluido en el instalador');
    return {
      version: 'incluido',
      installedPath: bundled,
      installedAt: new Date().toISOString()
    };
  }

  const targetDir = getToolSubdir('whisper-engine');
  fs.mkdirSync(targetDir, { recursive: true });

  let matchedTag = WHISPER_FALLBACK_TAG;
  let asset: GitHubReleaseAsset | null = null;

  try {
    const releases = await fetchJson<GitHubReleaseResponse[]>(
      'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=15',
      signal
    );

    for (const release of releases) {
      const candidate = pickWhisperZipAsset(release.assets ?? []);
      if (candidate) {
        asset = candidate;
        matchedTag = release.tag_name ?? WHISPER_FALLBACK_TAG;
        break;
      }
    }
  } catch (err) {
    if (signal.aborted) {
      throw err;
    }
  }

  // Direct fallback URL for Windows if GitHub API rate-limits or returns no release list
  if (!asset && process.platform === 'win32') {
    const fallbackName =
      process.arch === 'arm64'
        ? 'whisper-bin-win-cpu-arm64.zip'
        : 'whisper-bin-x64.zip';
    asset = {
      name: fallbackName,
      browser_download_url: `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_FALLBACK_TAG}/${fallbackName}`,
      size: 0
    };
    matchedTag = WHISPER_FALLBACK_TAG;
  }

  if (!asset) {
    if (process.platform === 'darwin') {
      for (const brewCliPath of [
        '/opt/homebrew/bin/whisper-cli',
        '/usr/local/bin/whisper-cli'
      ]) {
        if (fileExistsNonEmpty(brewCliPath, 1024)) {
          return {
            version: 'homebrew',
            installedPath: brewCliPath,
            installedAt: new Date().toISOString()
          };
        }
      }

      const brewBin = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find((p) =>
        fileExistsNonEmpty(p, 128)
      );
      if (brewBin) {
        report(35, 0, 0, 'Instalando whisper.cpp con Homebrew…');
        await execFileAsync(brewBin, ['install', 'whisper-cpp']);
        for (const brewCliPath of [
          '/opt/homebrew/bin/whisper-cli',
          '/usr/local/bin/whisper-cli'
        ]) {
          if (fileExistsNonEmpty(brewCliPath, 1024)) {
            report(100, 1, 1, 'Listo');
            return {
              version: 'homebrew',
              installedPath: brewCliPath,
              installedAt: new Date().toISOString()
            };
          }
        }
      }

      throw new Error(
        'No se encontró un binario precompilado de whisper.cpp para macOS en GitHub. Instala Homebrew (brew.sh) y ejecuta `brew install whisper-cpp`.'
      );
    }
    throw new Error(
      `No se encontró un binario compatible de whisper.cpp para ${process.platform}-${process.arch}.`
    );
  }

  const zipPath = path.join(targetDir, asset.name);
  await downloadFileWithProgress(
    asset.browser_download_url,
    zipPath,
    signal,
    (dl, total) => {
      const effectiveTotal = total || asset.size;
      const pct =
        effectiveTotal > 0 ? Math.min(85, Math.round((dl / effectiveTotal) * 85)) : 45;
      report(pct, dl, effectiveTotal, 'Descargando whisper.cpp…');
    }
  );

  report(90, asset.size, asset.size, 'Extrayendo archivos…');
  await extractZipWithSystemTar(zipPath, targetDir);
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  const candidates =
    process.platform === 'win32'
      ? ['whisper-cli.exe', 'main.exe']
      : ['whisper-cli', 'main'];
  const exePath = findFileRecursive(targetDir, candidates);
  if (!exePath) {
    throw new Error(
      'Se extrajo el paquete pero no se encontró whisper-cli dentro de la carpeta.'
    );
  }

  if (process.platform !== 'win32') {
    fs.chmodSync(exePath, 0o755);
  }

  return {
    version: matchedTag,
    installedPath: exePath,
    installedAt: new Date().toISOString()
  };
}

async function performWhisperModelInstall(
  signal: AbortSignal,
  report: (pct: number, dl: number, total: number, msg?: string) => void
): Promise<ToolManifestEntry> {
  const targetDir = getToolSubdir('whisper-model');
  const modelPath = path.join(targetDir, WHISPER_MODEL_FILENAME);

  await downloadFileWithProgress(WHISPER_MODEL_URL, modelPath, signal, (dl, total) => {
    const pct = total > 0 ? Math.min(99, Math.round((dl / total) * 100)) : 50;
    report(pct, dl, total, 'Descargando modelo Whisper Small…');
  });

  if (!fileExistsNonEmpty(modelPath, MIN_WHISPER_MODEL_BYTES)) {
    if (fs.existsSync(modelPath)) {
      fs.unlinkSync(modelPath);
    }
    throw new Error('El modelo descargado está incompleto. Vuelve a intentarlo.');
  }

  return {
    version: 'small-q5_1',
    installedPath: modelPath,
    installedAt: new Date().toISOString()
  };
}

async function performSfxPackInstall(
  report: (pct: number, dl: number, total: number, msg?: string) => void
): Promise<ToolManifestEntry> {
  const sfxDir = getToolSubdir('sfx-pack');
  report(35, 0, 0, 'Generando efectos de sonido WAV…');
  generateViralSfxPack(sfxDir);
  report(100, 1, 1, 'Listo');

  return {
    version: '1.0.0',
    installedPath: sfxDir,
    installedAt: new Date().toISOString()
  };
}

async function performAiAgentsInstall(
  report: (pct: number, dl: number, total: number, msg?: string) => void
): Promise<ToolManifestEntry> {
  const aiDir = getAiAgentsDir();
  report(40, 0, 0, 'Instalando Skills y 3 Agentes de edición…');
  installAiAgentsPack(aiDir);
  report(100, 1, 1, 'Listo');

  return {
    version: AI_SKILLS_PACK_VERSION,
    installedPath: aiDir,
    installedAt: new Date().toISOString()
  };
}

export async function installTool(
  toolId: ToolId,
  emitProgress: (event: ToolProgressEvent) => void
): Promise<ToolStatus> {
  const existing = activeInstalls.get(toolId);
  if (existing) {
    return existing.promise;
  }

  lastErrors.delete(toolId);
  const controller = new AbortController();

  const report = (
    progressPct: number,
    downloadedBytes: number,
    totalBytes: number,
    message?: string
  ) => {
    const current = activeInstalls.get(toolId);
    if (current) {
      current.progressPct = progressPct;
      current.downloadedBytes = downloadedBytes;
      current.totalBytes = totalBytes;
    }
    emitProgress({
      id: toolId,
      state: 'installing',
      progressPct,
      downloadedBytes,
      totalBytes,
      message
    });
  };

  const runPromise = (async (): Promise<ToolStatus> => {
    emitProgress({
      id: toolId,
      state: 'installing',
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      message: 'Iniciando…'
    });

    try {
      let entry: ToolManifestEntry;
      if (toolId === 'ffmpeg') {
        entry = await performFfmpegInstall(controller.signal, report);
      } else if (toolId === 'whisper-engine') {
        entry = await performWhisperEngineInstall(controller.signal, report);
      } else if (toolId === 'whisper-model') {
        entry = await performWhisperModelInstall(controller.signal, report);
      } else if (toolId === 'sfx-pack') {
        entry = await performSfxPackInstall(report);
      } else {
        entry = await performAiAgentsInstall(report);
      }

      const manifest = readManifest();
      manifest[toolId] = entry;
      writeManifest(manifest);

      activeInstalls.delete(toolId);
      const finalStatus = buildToolStatus(toolId, manifest);
      emitProgress({
        id: toolId,
        state: finalStatus.state,
        progressPct: finalStatus.progressPct,
        downloadedBytes: finalStatus.downloadedBytes,
        totalBytes: finalStatus.totalBytes,
        installedPath: finalStatus.installedPath,
        version: finalStatus.version
      });
      return finalStatus;
    } catch (err) {
      activeInstalls.delete(toolId);
      const wasCancelled =
        controller.signal.aborted ||
        (err instanceof Error &&
          (err.name === 'AbortError' || err.message === 'INSTALL_CANCELLED'));

      if (wasCancelled) {
        lastErrors.delete(toolId);
        const status = buildToolStatus(toolId, readManifest());
        emitProgress({
          id: toolId,
          state: status.state,
          progressPct: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          errorMessage: null
        });
        return status;
      }

      const message = err instanceof Error ? err.message : String(err);
      lastErrors.set(toolId, message);
      const errorStatus = buildToolStatus(toolId, readManifest());
      emitProgress({
        id: toolId,
        state: 'error',
        progressPct: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        errorMessage: message
      });
      return errorStatus;
    }
  })();

  activeInstalls.set(toolId, {
    controller,
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    promise: runPromise
  });

  return runPromise;
}

export function cancelToolInstall(toolId: ToolId): void {
  const active = activeInstalls.get(toolId);
  if (active) {
    active.controller.abort();
  }
}

export function cancelAllToolInstalls(): void {
  for (const active of activeInstalls.values()) {
    active.controller.abort();
  }
}

export function uninstallTool(toolId: ToolId): ToolStatus {
  cancelToolInstall(toolId);
  lastErrors.delete(toolId);

  const dir = getToolSubdir(toolId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const manifest = readManifest();
  delete manifest[toolId];
  writeManifest(manifest);

  return buildToolStatus(toolId, manifest);
}
