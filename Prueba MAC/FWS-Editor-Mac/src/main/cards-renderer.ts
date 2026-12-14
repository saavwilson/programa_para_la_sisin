import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';
import { getProjectWorkDir } from '../engine/project-files';
import type {
  AspectRatio,
  ExportQuality,
  ViralCardItem,
  ViralCardPresetStyle
} from '../engine/types';

export interface RenderViralCardsInput {
  ffmpegPath: string;
  projectId: string;
  aspectRatio: AspectRatio;
  exportQuality: ExportQuality;
  fps: number;
  totalDurationSeconds: number;
  presetStyle: ViralCardPresetStyle;
  cards: ViralCardItem[];
}

interface ActiveCardRender {
  proc: ChildProcess | null;
  win: BrowserWindow | null;
  outputPath: string;
  aborted: boolean;
}

const activeRenders = new Map<string, ActiveCardRender>();
const WRITE_DRAIN_TIMEOUT_MS = 30_000;

function resolveCardsEngineHtmlPath(): string {
  const candidates = [
    path.join(__dirname, '..', 'renderer', 'cards-engine.html'),
    path.join(app.getAppPath(), 'dist', 'renderer', 'cards-engine.html'),
    path.join(app.getAppPath(), 'src', 'renderer', 'public', 'cards-engine.html'),
    path.join(process.resourcesPath || '', 'renderer', 'cards-engine.html')
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    'No se encontró la plantilla cards-engine.html para renderizar las tarjetas virales.'
  );
}

async function writeChunkWithBackpressure(
  proc: ChildProcess,
  buf: Buffer
): Promise<void> {
  const stdin = proc.stdin;
  if (!stdin || stdin.destroyed) {
    throw new Error('El flujo de cards-overlay.mov se cerró antes de terminar.');
  }
  if (stdin.write(buf)) {
    return;
  }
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
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve();
    };
    const onDrain = () => finish();
    const onErr = (err: Error) => finish(err);
    const onClose = () =>
      finish(new Error('El flujo de FFmpeg se cerró al escribir tarjetas.'));
    const onExit = () =>
      finish(new Error('FFmpeg terminó inesperadamente al renderizar tarjetas.'));
    const timer = setTimeout(() => {
      finish(new Error('Tiempo de espera agotado al escribir frames de tarjetas.'));
    }, WRITE_DRAIN_TIMEOUT_MS);

    stdin.once('drain', onDrain);
    stdin.once('error', onErr);
    stdin.once('close', onClose);
    proc.once('exit', onExit);
  });
}

export function abortCardRender(projectId: string): void {
  const session = activeRenders.get(projectId);
  if (!session) {
    return;
  }
  session.aborted = true;
  activeRenders.delete(projectId);
  try {
    session.proc?.stdin?.destroy();
    session.proc?.kill('SIGTERM');
  } catch {
    // ignore kill errors
  }
  try {
    if (session.win && !session.win.isDestroyed()) {
      session.win.destroy();
    }
  } catch {
    // ignore window cleanup errors
  }
  if (fs.existsSync(session.outputPath)) {
    try {
      fs.unlinkSync(session.outputPath);
    } catch {
      // ignore unlink error
    }
  }
}

export function abortAllCardRenders(): void {
  for (const projectId of Array.from(activeRenders.keys())) {
    abortCardRender(projectId);
  }
}

export async function renderViralCardsOverlay(
  input: RenderViralCardsInput,
  onProgress: (pct: number, message: string) => void,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new Error('TASK_CANCELLED');
  }

  abortCardRender(input.projectId);

  const cardsHtmlPath = resolveCardsEngineHtmlPath();
  const workDir = getProjectWorkDir(input.projectId);
  const outputPath = path.join(workDir, 'cards-overlay.mov');
  if (fs.existsSync(outputPath)) {
    fs.unlinkSync(outputPath);
  }

  const fps = Math.max(10, Math.min(60, Math.round(input.fps || 30)));
  const totalDuration = Math.max(0.5, input.totalDurationSeconds || 1);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));

  const logicalW = input.aspectRatio === '9:16' ? 1080 : 1920;
  const logicalH = input.aspectRatio === '9:16' ? 1920 : 1080;
  const scale = input.exportQuality === 'fast' ? 2 / 3 : 1;

  const session: ActiveCardRender = {
    proc: null,
    win: null,
    outputPath,
    aborted: false
  };
  activeRenders.set(input.projectId, session);

  const onAbort = () => {
    abortCardRender(input.projectId);
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  let cdpAttached = false;
  let procDonePromise: Promise<void> | null = null;

  try {
    onProgress(8, 'Iniciando motor transparente de tarjetas virales…');

    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      width: 540,
      height: 640,
      webPreferences: {
        offscreen: true,
        contextIsolation: false,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    session.win = win;

    await win.loadFile(cardsHtmlPath);
    if (signal?.aborted || session.aborted) {
      throw new Error('TASK_CANCELLED');
    }

    win.webContents.debugger.attach('1.3');
    cdpAttached = true;

    await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: logicalW,
      height: logicalH,
      deviceScaleFactor: scale,
      mobile: false
    });
    await win.webContents.debugger.sendCommand(
      'Emulation.setDefaultBackgroundColorOverride',
      { color: { r: 0, g: 0, b: 0, a: 0 } }
    );

    await win.webContents.executeJavaScript(
      `window.ViralEngine.setTheme(${JSON.stringify(input.presetStyle)});` +
        `window.ViralEngine.setAspectRatio(${JSON.stringify(input.aspectRatio)});` +
        `window.ViralEngine.clear();`
    );

    const captureCurrentPng = async (): Promise<Buffer> => {
      const res = (await win.webContents.debugger.sendCommand(
        'Page.captureScreenshot',
        { format: 'png', fromSurface: true }
      )) as { data: string };
      return Buffer.from(res.data, 'base64');
    };

    const emptyPngBuf = await captureCurrentPng();

    const proc = spawn(
      input.ffmpegPath,
      [
        '-y',
        '-hide_banner',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        '-r',
        String(fps),
        '-i',
        'pipe:0',
        '-c:v',
        'copy',
        outputPath
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    session.proc = proc;
    proc.stdin?.on('error', () => {});

    let stderrTail = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-700);
    });

    procDonePromise = new Promise<void>((resolve, reject) => {
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(
            new Error(
              `Renderizador de tarjetas finalizó con código ${code}: ${stderrTail.slice(-220)}`
            )
          );
        }
      });
    });
    procDonePromise.catch(() => {});

    const sortedCards = [...input.cards].sort((a, b) => a.start_sec - b.start_sec);
    let lastCardId: string | null = null;
    let lastCardPng: Buffer | null = null;
    let lastReportAt = 0;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted || session.aborted) {
        throw new Error('TASK_CANCELLED');
      }

      const t = frameIdx / fps;
      const activeCard = sortedCards.find(
        (c) => t >= c.start_sec && t <= c.start_sec + c.duration_sec
      );

      if (!activeCard) {
        lastCardId = null;
        lastCardPng = null;
        await writeChunkWithBackpressure(proc, emptyPngBuf);
      } else {
        const elapsed = Math.max(0, t - activeCard.start_sec);
        const stateInfo = (await win.webContents.executeJavaScript(
          `(() => { const c = ${JSON.stringify(activeCard)}; return window.ViralEngine.isDynamicAt(c, ${elapsed.toFixed(4)}); })()`
        )) as boolean;

        if (!stateInfo && lastCardId === activeCard.id && lastCardPng) {
          await writeChunkWithBackpressure(proc, lastCardPng);
        } else {
          await win.webContents.executeJavaScript(
            `window.ViralEngine.seekFrame(${JSON.stringify(activeCard)}, ${elapsed.toFixed(4)}, ${JSON.stringify(input.aspectRatio)});`
          );
          const framePng = await captureCurrentPng();
          lastCardId = activeCard.id;
          lastCardPng = framePng;
          await writeChunkWithBackpressure(proc, framePng);
        }
      }

      const now = Date.now();
      if (now - lastReportAt >= 200 || frameIdx === totalFrames - 1) {
        lastReportAt = now;
        const pct = Math.min(34, 8 + Math.round((frameIdx / totalFrames) * 26));
        onProgress(pct, `Renderizando tarjetas transparentes (${pct}%)…`);
      }
    }

    proc.stdin?.end();
    await procDonePromise;
    return outputPath;
  } catch (err) {
    if (fs.existsSync(outputPath)) {
      try {
        fs.unlinkSync(outputPath);
      } catch {
        // ignore cleanup
      }
    }
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    activeRenders.delete(input.projectId);
    if (cdpAttached && session.win && !session.win.isDestroyed()) {
      try {
        session.win.webContents.debugger.detach();
      } catch {
        // ignore detach error
      }
    }
    if (session.win && !session.win.isDestroyed()) {
      try {
        session.win.destroy();
      } catch {
        // ignore destroy error
      }
    }
  }
}
