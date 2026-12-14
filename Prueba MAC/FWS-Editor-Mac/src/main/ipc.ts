import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import {
  analyzeReferenceVideo,
  assembleProjectClips,
  DEFAULT_SUBTITLE_PRESETS,
  detectSpeechSegments,
  exportFinalMp4,
  generateLocalGraphicCues,
  generateLocalMotionStoryboard,
  generateThumbnail,
  getEngineStatus,
  getProjectAssetPath,
  getProjectWorkDir,
  loadProjectWorkspaceFile,
  loadStylePresetFile,
  loadTranscriptFile,
  probeVideo,
  saveProjectWorkspaceFile,
  saveStylePresetFile,
  saveTranscriptFile,
  scanVideoFolder,
  transcribeWithLocalWhisper
} from '../engine';
import type {
  ExportMp4Options,
  ExportProgressEvent,
  ProjectWorkspaceFile,
  StylePresetFile,
  TranscriptDocument
} from '../engine/types';
import type {
  AnalyzeAndTranscribeInput,
  AnalyzeAndTranscribeResult,
  AppInfo,
  AssembleClipsInput,
  AssembleClipsResult,
  AuthCapabilities,
  ClientBrandProfile,
  FirebasePublicConfig,
  LoadedProjectAssets,
  MotionOverlaySessionInput,
  RenderViralCardsInput,
  SourcePathInspection,
  ToolId
} from '../shared/types';
import {
  detectAntigravityCli,
  loadInstalledAiSkills
} from './ai-skills-pack';
import { cancelActiveGoogleSignIn, signInWithGoogleDesktop } from './auth';
import {
  deleteClientProfile,
  listClientProfiles,
  saveClientProfile
} from './client-profiles';
import { getDesktopAuthConfig, getFirebaseWebConfig } from './env';
import { authorizeMediaPath } from './media-protocol';
import {
  abortAllCardRenders,
  abortCardRender,
  renderViralCardsOverlay
} from './cards-renderer';
import {
  abortAllOverlaySessions,
  abortOverlaySession,
  finishOverlaySession,
  startOverlaySession,
  writeOverlayFrame
} from './overlay-encoder';
import {
  cancelToolInstall,
  getAiAgentsDir,
  getInstalledToolPaths,
  getToolsStatus,
  installTool,
  uninstallTool
} from './tools-installer';

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'console.cloud.google.com',
  'console.firebase.google.com',
  'firebase.google.com',
  'antigravity.google'
]);

const VALID_TOOL_IDS = new Set<ToolId>([
  'ffmpeg',
  'whisper-engine',
  'whisper-model',
  'sfx-pack',
  'ai-agents'
]);

const activeEngineTasks = new Map<string, AbortController>();

export function abortAllActiveEngineTasks(): void {
  abortAllCardRenders();
  abortAllOverlaySessions();
  for (const controller of activeEngineTasks.values()) {
    controller.abort();
  }
  activeEngineTasks.clear();
}

function assertToolId(toolId: string): ToolId {
  if (!VALID_TOOL_IDS.has(toolId as ToolId)) {
    throw new Error(`Invalid toolId: ${toolId}`);
  }
  return toolId as ToolId;
}

export function registerIpcHandlers(
  appVersion: string,
  getMainWindow: () => BrowserWindow | null
): void {
  const emitEngineProgress = (event: ExportProgressEvent) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('engine:progress', event);
    }
  };

  ipcMain.handle('app:get-info', (): AppInfo => {
    const paths = getInstalledToolPaths();
    return {
      name: 'FWS Editor',
      version: appVersion,
      platform: process.platform,
      electronVersion: process.versions.electron ?? 'unknown',
      nodeVersion: process.versions.node,
      phase: 4,
      engineStatus: getEngineStatus(
        Boolean(paths.ffmpeg && paths.ffprobe),
        Boolean(paths.whisperCli && paths.whisperModel)
      )
    };
  });

  ipcMain.handle('presets:list', () => {
    return DEFAULT_SUBTITLE_PRESETS;
  });

  ipcMain.handle('auth:capabilities', (): AuthCapabilities => {
    const desktop = getDesktopAuthConfig();
    const web = getFirebaseWebConfig();
    const hasFirebaseBridge = Boolean(
      web.apiKey && web.authDomain && web.projectId && web.appId
    );
    return {
      isReady: Boolean(desktop.clientId || hasFirebaseBridge),
      authMethod: desktop.clientId ? 'desktop-oauth' : 'firebase-bridge',
      firebaseProjectId: web.projectId || desktop.firebaseProjectId
    };
  });

  ipcMain.handle(
    'auth:google-sign-in',
    async (_event, firebaseConfig?: FirebasePublicConfig) => {
      return signInWithGoogleDesktop(getMainWindow(), firebaseConfig);
    }
  );

  ipcMain.handle('auth:google-cancel', () => {
    cancelActiveGoogleSignIn();
  });

  ipcMain.handle('dialog:pick-video', async () => {
    const parentWindow = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Selecciona tu toma cruda de video',
      properties: ['openFile'],
      filters: [
        {
          name: 'Videos',
          extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi']
        }
      ]
    };

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const pickedPath = result.filePaths[0];
    authorizeMediaPath(pickedPath);
    return pickedPath;
  });

  ipcMain.handle('dialog:pick-image', async () => {
    const parentWindow = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Elige el logo de la empresa o cliente',
      properties: ['openFile'],
      filters: [
        {
          name: 'Imágenes',
          extensions: ['png', 'webp', 'jpg', 'jpeg']
        }
      ]
    };

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const pickedPath = result.filePaths[0];
    authorizeMediaPath(pickedPath);
    return pickedPath;
  });

  ipcMain.handle(
    'dialog:save-cover-png',
    async (_event, defaultName: string, pngBytes: Uint8Array) => {
      const safeName =
        defaultName.replace(/[<>:"/\\|?*]+/g, '').trim() || 'FWS-Portada';
      const defaultDir = app.getPath('pictures');
      const parentWindow = getMainWindow();
      const options: Electron.SaveDialogOptions = {
        title: 'Guardar portada PNG',
        defaultPath: path.join(defaultDir, `${safeName}-portada.png`),
        filters: [{ name: 'Imagen PNG', extensions: ['png'] }]
      };

      const result = parentWindow
        ? await dialog.showSaveDialog(parentWindow, options)
        : await dialog.showSaveDialog(options);

      if (result.canceled || !result.filePath) {
        return null;
      }
      fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
      fs.writeFileSync(
        result.filePath,
        Buffer.from(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength)
      );
      return result.filePath;
    }
  );

  ipcMain.handle('dialog:pick-folder', async () => {
    const parentWindow = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Selecciona la carpeta con tus videos crudos',
      properties: ['openDirectory']
    };

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return result.filePaths[0];
  });

  ipcMain.handle('dialog:pick-audio', async () => {
    const parentWindow = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Elige tu canción o música de fondo',
      properties: ['openFile'],
      filters: [
        {
          name: 'Audio',
          extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']
        }
      ]
    };

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const pickedPath = result.filePaths[0];
    authorizeMediaPath(pickedPath);
    return pickedPath;
  });

  ipcMain.handle('dialog:pick-export-path', async (_event, defaultName: string) => {
    const safeName =
      defaultName.replace(/[<>:"/\\|?*]+/g, '').trim() || 'FWS-Editor-Video';
    const defaultDir = app.getPath('videos');
    const parentWindow = getMainWindow();
    const options: Electron.SaveDialogOptions = {
      title: 'Guardar video viral MP4',
      defaultPath: path.join(defaultDir, `${safeName}.mp4`),
      filters: [{ name: 'Video MP4', extensions: ['mp4'] }]
    };

    const result = parentWindow
      ? await dialog.showSaveDialog(parentWindow, options)
      : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return null;
    }
    return result.filePath;
  });

  ipcMain.handle('media:authorize-path', (_event, filePath: string) => {
    return authorizeMediaPath(filePath);
  });

  ipcMain.handle('shell:open-external', async (_event, rawUrl: string) => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || !ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) {
      throw new Error('Disallowed external URL');
    }
    await shell.openExternal(parsed.toString());
  });

  ipcMain.handle('shell:show-in-folder', (_event, filePath: string) => {
    if (filePath && typeof filePath === 'string') {
      shell.showItemInFolder(path.resolve(filePath));
    }
  });

  ipcMain.handle('tools:status', () => {
    return getToolsStatus();
  });

  ipcMain.handle('tools:install', (_event, rawToolId: string) => {
    const toolId = assertToolId(rawToolId);
    return installTool(toolId, (progressEvent) => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('tools:progress', progressEvent);
      }
    });
  });

  ipcMain.handle('tools:cancel', (_event, rawToolId: string) => {
    const toolId = assertToolId(rawToolId);
    cancelToolInstall(toolId);
  });

  ipcMain.handle('tools:uninstall', (_event, rawToolId: string) => {
    const toolId = assertToolId(rawToolId);
    return uninstallTool(toolId);
  });

  ipcMain.handle('engine:probe-video', async (_event, filePath: string) => {
    const tools = getInstalledToolPaths();
    if (!tools.ffprobe) {
      throw new Error('Instala el Motor de Video y Audio (FFmpeg) en el Inicio primero.');
    }
    authorizeMediaPath(filePath);
    return probeVideo(tools.ffprobe, filePath);
  });

  ipcMain.handle(
    'engine:inspect-source-path',
    (_event, targetPath: string): SourcePathInspection => {
      if (!targetPath || typeof targetPath !== 'string') {
        return { kind: 'missing', path: '' };
      }
      const resolved = path.resolve(targetPath);
      try {
        const stat = fs.statSync(resolved);
        if (stat.isDirectory()) {
          return { kind: 'folder', path: resolved };
        }
        if (stat.isFile()) {
          authorizeMediaPath(resolved);
          return { kind: 'file', path: resolved };
        }
      } catch {
        // missing
      }
      return { kind: 'missing', path: resolved };
    }
  );

  ipcMain.handle('engine:scan-folder', async (_event, folderPath: string) => {
    const tools = getInstalledToolPaths();
    const scanResult = await scanVideoFolder(tools.ffprobe, folderPath);
    for (const clip of scanResult.clips) {
      authorizeMediaPath(clip.path);
    }
    return scanResult;
  });

  ipcMain.handle(
    'engine:assemble-clips',
    async (_event, input: AssembleClipsInput): Promise<AssembleClipsResult> => {
      const tools = getInstalledToolPaths();
      if (!tools.ffmpeg) {
        throw new Error(
          'Instala el Motor de Video y Audio (FFmpeg) en el Inicio para unir clips.'
        );
      }

      activeEngineTasks.get(input.projectId)?.abort();
      const controller = new AbortController();
      activeEngineTasks.set(input.projectId, controller);

      try {
        const result = await assembleProjectClips(
          tools.ffmpeg,
          tools.ffprobe,
          input.projectId,
          input.clips,
          input.aspectRatio,
          input.reframeMode,
          input.existingSignature,
          (progressPct, message) => {
            emitEngineProgress({
              projectId: input.projectId,
              stage: 'assembling',
              progressPct,
              message
            });
          },
          controller.signal
        );
        authorizeMediaPath(result.outputPath);
        return result;
      } finally {
        if (activeEngineTasks.get(input.projectId) === controller) {
          activeEngineTasks.delete(input.projectId);
        }
      }
    }
  );

  ipcMain.handle(
    'engine:analyze-and-transcribe',
    async (
      _event,
      input: AnalyzeAndTranscribeInput
    ): Promise<AnalyzeAndTranscribeResult> => {
      const tools = getInstalledToolPaths();
      if (!tools.ffmpeg || !tools.ffprobe) {
        throw new Error(
          'Instala el Motor de Video y Audio (FFmpeg) en el Inicio antes de analizar.'
        );
      }

      activeEngineTasks.get(input.projectId)?.abort();
      const controller = new AbortController();
      activeEngineTasks.set(input.projectId, controller);

      try {
        let effectiveSourcePath = input.inputPath;
        let assembledSignature: string | null = input.existingSignature ?? null;

        const enabledClips = (input.clips ?? []).filter((c) => c.enabled);
        if (enabledClips.length >= 2) {
          const assembled = await assembleProjectClips(
            tools.ffmpeg,
            tools.ffprobe,
            input.projectId,
            enabledClips,
            input.aspectRatio ?? '9:16',
            input.reframeMode ?? 'fill',
            input.existingSignature,
            (progressPct, message) => {
              emitEngineProgress({
                projectId: input.projectId,
                stage: 'assembling',
                progressPct,
                message
              });
            },
            controller.signal
          );
          effectiveSourcePath = assembled.outputPath;
          assembledSignature = assembled.signature;
        } else if (enabledClips.length === 1) {
          effectiveSourcePath = enabledClips[0].path;
        }

        authorizeMediaPath(effectiveSourcePath);

        const shouldRunSilence = input.runSilenceAnalysis !== false;
        const shouldRunTranscription = input.runTranscription !== false;

        emitEngineProgress({
          projectId: input.projectId,
          stage: 'analyzing',
          progressPct: 26,
          message: shouldRunSilence
            ? 'Analizando video y detectando silencios…'
            : 'Preparando video para transcripción…'
        });

        const metadata = await probeVideo(tools.ffprobe, effectiveSourcePath);
        const silenceAnalysis = shouldRunSilence
          ? await detectSpeechSegments(
              tools.ffmpeg,
              effectiveSourcePath,
              metadata.durationSeconds,
              input.pacing,
              metadata.hasAudio,
              -32,
              controller.signal
            )
          : null;

        let transcript: TranscriptDocument | null = null;
        let transcriptPath: string | null = null;
        let warningMessage: string | null = null;

        if (shouldRunTranscription) {
          if (!metadata.hasAudio) {
            warningMessage =
              'Este video no tiene pista de audio; se omitió la transcripción.';
          } else if (!tools.whisperCli || !tools.whisperModel) {
            warningMessage = shouldRunSilence
              ? 'Cortes inteligentes listos. Instala el Motor y el Modelo Whisper en el Inicio para generar subtítulos automáticos.'
              : 'Instala el Motor y el Modelo Whisper en el Inicio para generar subtítulos automáticos.';
          } else {
            emitEngineProgress({
              projectId: input.projectId,
              stage: 'transcribing',
              progressPct: 34,
              message: 'Transcribiendo voz palabra por palabra…'
            });

            transcript = await transcribeWithLocalWhisper({
              whisperCliPath: tools.whisperCli,
              modelPath: tools.whisperModel,
              ffmpegPath: tools.ffmpeg,
              inputPath: effectiveSourcePath,
              workDir: getProjectWorkDir(input.projectId),
              language: input.language ?? 'auto',
              signal: controller.signal,
              onProgress: (pct, message) => {
                const scaled = 34 + Math.round((pct / 100) * 62);
                emitEngineProgress({
                  projectId: input.projectId,
                  stage: 'transcribing',
                  progressPct: scaled,
                  message
                });
              }
            });

            transcriptPath = saveTranscriptFile(input.projectId, transcript);
          }
        }

        const graphicCues = transcript
          ? generateLocalGraphicCues(
              transcript,
              input.graphicsIntensity ?? 'dynamic'
            )
          : [];
        const motionScenes = transcript
          ? generateLocalMotionStoryboard(transcript, 'balanced', 2.4)
          : [];

        if (tools.ffmpeg && fs.existsSync(effectiveSourcePath)) {
          const thumbPath = getProjectAssetPath(input.projectId, 'thumb.jpg');
          void generateThumbnail(tools.ffmpeg, effectiveSourcePath, thumbPath).catch(
            () => {}
          );
        }

        emitEngineProgress({
          projectId: input.projectId,
          stage: 'done',
          progressPct: 100,
          message: 'Análisis listo.'
        });

        return {
          effectiveSourcePath,
          assembledSignature,
          metadata,
          silenceAnalysis,
          transcript,
          transcriptPath,
          graphicCues,
          motionScenes,
          warningMessage
        };
      } catch (err) {
        const isCancelled =
          controller.signal.aborted ||
          (err instanceof Error && err.message === 'TASK_CANCELLED');
        emitEngineProgress({
          projectId: input.projectId,
          stage: isCancelled ? 'cancelled' : 'error',
          progressPct: 0,
          message: isCancelled ? 'Análisis cancelado.' : 'Error durante el análisis.',
          errorMessage: isCancelled
            ? null
            : err instanceof Error
              ? err.message
              : String(err)
        });
        throw err;
      } finally {
        if (activeEngineTasks.get(input.projectId) === controller) {
          activeEngineTasks.delete(input.projectId);
        }
      }
    }
  );

  ipcMain.handle('engine:analyze-reference', async (_event, filePath: string) => {
    const tools = getInstalledToolPaths();
    if (!tools.ffmpeg || !tools.ffprobe) {
      throw new Error(
        'Instala el Motor de Video y Audio (FFmpeg) en el Inicio para clonar referencias.'
      );
    }
    return analyzeReferenceVideo(tools.ffprobe, tools.ffmpeg, filePath);
  });

  ipcMain.handle(
    'engine:load-project-assets',
    (_event, projectId: string): LoadedProjectAssets => {
      const workspace = loadProjectWorkspaceFile(projectId);
      if (workspace) {
        for (const clip of workspace.clips) {
          authorizeMediaPath(clip.path);
        }
        if (workspace.assembledVideoPath) {
          authorizeMediaPath(workspace.assembledVideoPath);
        }
        if (workspace.backgroundMusic.filePath) {
          authorizeMediaPath(workspace.backgroundMusic.filePath);
        }
        if (workspace.companyLogo?.filePath) {
          authorizeMediaPath(workspace.companyLogo.filePath);
        }
      }
      return {
        transcript: loadTranscriptFile(projectId),
        stylePreset: loadStylePresetFile(projectId),
        workspace
      };
    }
  );

  ipcMain.handle(
    'engine:save-workspace',
    (_event, projectId: string, workspace: ProjectWorkspaceFile) => {
      return saveProjectWorkspaceFile(projectId, workspace);
    }
  );

  ipcMain.handle(
    'engine:save-style-preset',
    (_event, projectId: string, stylePreset: StylePresetFile) => {
      return saveStylePresetFile(projectId, stylePreset);
    }
  );

  ipcMain.handle(
    'engine:save-transcript',
    (_event, projectId: string, transcript: TranscriptDocument) => {
      return saveTranscriptFile(projectId, transcript);
    }
  );

  ipcMain.handle('engine:export-mp4', async (_event, options: ExportMp4Options) => {
    const tools = getInstalledToolPaths();
    activeEngineTasks.get(options.projectId)?.abort();
    const controller = new AbortController();
    activeEngineTasks.set(options.projectId, controller);

    try {
      const result = await exportFinalMp4(
        tools,
        options,
        (progressPct, message) => {
          emitEngineProgress({
            projectId: options.projectId,
            stage: 'rendering',
            progressPct,
            message
          });
        },
        controller.signal
      );

      emitEngineProgress({
        projectId: options.projectId,
        stage: 'done',
        progressPct: 100,
        message: 'Video MP4 exportado con éxito.',
        outputPath: result.outputPath
      });
      return result;
    } catch (err) {
      const isCancelled =
        controller.signal.aborted ||
        (err instanceof Error && err.message === 'TASK_CANCELLED');
      emitEngineProgress({
        projectId: options.projectId,
        stage: isCancelled ? 'cancelled' : 'error',
        progressPct: 0,
        message: isCancelled ? 'Exportación cancelada.' : 'Error al exportar MP4.',
        errorMessage: isCancelled
          ? null
          : err instanceof Error
            ? err.message
            : String(err)
      });
      throw err;
    } finally {
      if (activeEngineTasks.get(options.projectId) === controller) {
        activeEngineTasks.delete(options.projectId);
      }
    }
  });

  ipcMain.handle(
    'engine:overlay-start',
    (_event, input: MotionOverlaySessionInput) => {
      const tools = getInstalledToolPaths();
      if (!tools.ffmpeg) {
        throw new Error(
          'Instala el Motor de Video y Audio (FFmpeg) en el Inicio primero.'
        );
      }
      startOverlaySession({
        ffmpegPath: tools.ffmpeg,
        projectId: input.projectId,
        width: input.width,
        height: input.height,
        fps: input.fps,
        fileName: input.fileName
      });
    }
  );

  ipcMain.handle(
    'engine:overlay-frame',
    async (_event, projectId: string, rgba: Uint8Array, fileName?: string) => {
      await writeOverlayFrame(projectId, rgba, fileName);
    }
  );

  ipcMain.handle(
    'engine:overlay-finish',
    async (_event, projectId: string, fileName?: string) => {
      return finishOverlaySession(projectId, fileName);
    }
  );

  ipcMain.handle('engine:overlay-abort', (_event, projectId: string) => {
    abortOverlaySession(projectId);
  });

  ipcMain.handle(
    'engine:render-viral-cards',
    async (_event, input: RenderViralCardsInput) => {
      const tools = getInstalledToolPaths();
      if (!tools.ffmpeg) {
        throw new Error(
          'Instala el Motor de Video y Audio (FFmpeg) en el Inicio primero.'
        );
      }
      const controller = new AbortController();
      activeEngineTasks.set(input.projectId, controller);
      try {
        return await renderViralCardsOverlay(
          {
            ...input,
            ffmpegPath: tools.ffmpeg
          },
          (progressPct, message) => {
            emitEngineProgress({
              projectId: input.projectId,
              stage: 'rendering',
              progressPct,
              message
            });
          },
          controller.signal
        );
      } finally {
        if (activeEngineTasks.get(input.projectId) === controller) {
          activeEngineTasks.delete(input.projectId);
        }
      }
    }
  );

  ipcMain.handle('engine:cancel-task', (_event, projectId: string) => {
    abortCardRender(projectId);
    abortOverlaySession(projectId);
    activeEngineTasks.get(projectId)?.abort();
    activeEngineTasks.delete(projectId);
  });

  ipcMain.handle('ai:load-skills', () => {
    return loadInstalledAiSkills(getAiAgentsDir());
  });

  ipcMain.handle('ai:detect-antigravity', () => {
    return detectAntigravityCli();
  });

  ipcMain.handle('clients:list', () => {
    const profiles = listClientProfiles();
    for (const p of profiles) {
      if (p.companyLogo?.filePath) {
        authorizeMediaPath(p.companyLogo.filePath);
      }
      if (p.defaultMusicPath) {
        authorizeMediaPath(p.defaultMusicPath);
      }
    }
    return profiles;
  });

  ipcMain.handle('clients:save', (_event, profile: ClientBrandProfile) => {
    const updated = saveClientProfile(profile);
    if (profile.companyLogo?.filePath) {
      authorizeMediaPath(profile.companyLogo.filePath);
    }
    return updated;
  });

  ipcMain.handle('clients:delete', (_event, profileId: string) => {
    return deleteClientProfile(profileId);
  });

  ipcMain.handle(
    'engine:ensure-thumbnail',
    async (_event, projectId: string, sourceVideoPath: string) => {
      if (!sourceVideoPath || !fs.existsSync(sourceVideoPath)) {
        return null;
      }
      const thumbPath = getProjectAssetPath(projectId, 'thumb.jpg');
      if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 500) {
        return authorizeMediaPath(thumbPath);
      }
      const tools = getInstalledToolPaths();
      if (!tools.ffmpeg) {
        return null;
      }
      try {
        await generateThumbnail(tools.ffmpeg, sourceVideoPath, thumbPath);
        return authorizeMediaPath(thumbPath);
      } catch {
        return null;
      }
    }
  );

  ipcMain.handle('engine:get-thumbnails', (_event, projectIds: string[]) => {
    const map: Record<string, string> = {};
    for (const id of projectIds) {
      const thumbPath = getProjectAssetPath(id, 'thumb.jpg');
      if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 500) {
        const url = authorizeMediaPath(thumbPath);
        if (url) {
          map[id] = url;
        }
      }
    }
    return map;
  });
}
