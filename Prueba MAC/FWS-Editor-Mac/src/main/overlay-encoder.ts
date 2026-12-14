import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getProjectWorkDir } from '../engine/project-files';

interface OverlaySession {
  proc: ChildProcess;
  overlayPath: string;
  donePromise: Promise<void>;
  stderrTail: string;
}

const activeSessions = new Map<string, OverlaySession>();
const WRITE_DRAIN_TIMEOUT_MS = 30_000;

const ALLOWED_OVERLAY_FILENAMES = new Set([
  'motion-overlay.mov',
  'subject-cutout.mov'
]);

export interface StartOverlaySessionInput {
  ffmpegPath: string;
  projectId: string;
  width: number;
  height: number;
  fps: number;
  fileName?: 'motion-overlay.mov' | 'subject-cutout.mov';
}

export function startOverlaySession(input: StartOverlaySessionInput): void {
  const safeFileName =
    input.fileName && ALLOWED_OVERLAY_FILENAMES.has(input.fileName)
      ? input.fileName
      : 'motion-overlay.mov';
  const sessionKey = `${input.projectId}::${safeFileName}`;
  abortOverlaySession(sessionKey);

  const workDir = getProjectWorkDir(input.projectId);
  const overlayPath = path.join(workDir, safeFileName);
  if (fs.existsSync(overlayPath)) {
    fs.unlinkSync(overlayPath);
  }

  const proc = spawn(
    input.ffmpegPath,
    [
      '-y',
      '-hide_banner',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${input.width}x${input.height}`,
      '-r',
      String(input.fps),
      '-i',
      'pipe:0',
      '-c:v',
      'png',
      '-compression_level',
      '1',
      '-pix_fmt',
      'rgba',
      overlayPath
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] }
  );

  // Prevent unhandled EPIPE if ffmpeg exits before stdin closes
  proc.stdin?.on('error', () => {});

  const session: OverlaySession = {
    proc,
    overlayPath,
    donePromise: Promise.resolve(),
    stderrTail: ''
  };

  proc.stderr?.on('data', (chunk: Buffer) => {
    session.stderrTail = (session.stderrTail + chunk.toString('utf-8')).slice(-700);
  });

  session.donePromise = new Promise<void>((resolve, reject) => {
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(overlayPath)) {
        resolve();
      } else {
        reject(
          new Error(
            `Overlay encoder finalizó con código ${code}: ${session.stderrTail.slice(-220)}`
          )
        );
      }
    });
  });

  // Prevent unhandledRejection if aborted mid-stream before finishOverlaySession runs
  session.donePromise.catch(() => {});

  activeSessions.set(sessionKey, session);
}

function findSession(projectId: string, fileName?: string): { key: string; session: OverlaySession } | null {
  if (fileName && ALLOWED_OVERLAY_FILENAMES.has(fileName)) {
    const key = `${projectId}::${fileName}`;
    const found = activeSessions.get(key);
    return found ? { key, session: found } : null;
  }
  const defaultKey = `${projectId}::motion-overlay.mov`;
  const def = activeSessions.get(defaultKey);
  if (def) {
    return { key: defaultKey, session: def };
  }
  for (const [k, s] of activeSessions.entries()) {
    if (k.startsWith(`${projectId}::`)) {
      return { key: k, session: s };
    }
  }
  return null;
}

export async function writeOverlayFrame(
  projectId: string,
  rgba: Uint8Array,
  fileName?: string
): Promise<void> {
  const found = findSession(projectId, fileName);
  const session = found?.session;
  if (!session || !session.proc.stdin || session.proc.stdin.destroyed) {
    throw new Error('No hay una sesión de overlay activa para escribir frames.');
  }

  const stdin = session.proc.stdin;
  const proc = session.proc;
  const buf = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);

  if (!stdin.write(buf)) {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        stdin.removeListener('drain', onDrain);
        stdin.removeListener('error', onErr);
        stdin.removeListener('close', onClose);
        proc.removeListener('exit', onExit);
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
        finish(new Error('El flujo del overlay se cerró antes de completar.'));
      const onExit = () =>
        finish(new Error('El codificador de escenas se cerró inesperadamente.'));
      const timer = setTimeout(() => {
        finish(new Error('Tiempo de espera agotado al escribir frames del overlay.'));
      }, WRITE_DRAIN_TIMEOUT_MS);

      stdin.once('drain', onDrain);
      stdin.once('error', onErr);
      stdin.once('close', onClose);
      proc.once('exit', onExit);
    });
  }
}

export async function finishOverlaySession(
  projectId: string,
  fileName?: string
): Promise<string> {
  const found = findSession(projectId, fileName);
  if (!found) {
    throw new Error('La sesión de overlay no existe.');
  }
  const { key, session } = found;

  try {
    session.proc.stdin?.end();
    await session.donePromise;
    return session.overlayPath;
  } finally {
    activeSessions.delete(key);
  }
}

export function abortOverlaySession(projectIdOrKey: string): void {
  const keysToAbort = activeSessions.has(projectIdOrKey)
    ? [projectIdOrKey]
    : Array.from(activeSessions.keys()).filter((k) =>
        k.startsWith(`${projectIdOrKey}::`)
      );

  for (const key of keysToAbort) {
    const session = activeSessions.get(key);
    if (!session) {
      continue;
    }
    activeSessions.delete(key);
    try {
      session.proc.stdin?.destroy();
      session.proc.kill('SIGTERM');
    } catch {
      // ignore kill errors
    }
    if (fs.existsSync(session.overlayPath)) {
      try {
        fs.unlinkSync(session.overlayPath);
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

export function abortAllOverlaySessions(): void {
  for (const projectId of Array.from(activeSessions.keys())) {
    abortOverlaySession(projectId);
  }
}
