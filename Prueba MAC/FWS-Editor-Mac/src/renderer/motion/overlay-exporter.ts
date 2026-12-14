import { remapMotionScenesToSegments } from '@engine/motion/storyboard-generator';
import { remapViralCardsToSegments } from '@engine/motion/viral-cards-generator';
import type {
  AspectRatio,
  BrandKit,
  CompanyLogoConfig,
  ExportQuality,
  MotionStoryboardConfig,
  ReframeMode,
  SpeechSegment,
  TranscriptDocument,
  ViralCardItem
} from '@engine/types';
import {
  resetSegmenterTimestamp,
  segmentVideoFrameToMask
} from './person-segmenter';
import {
  drawReframedSourceFrame,
  renderMotionCanvasFrame
} from './scene-renderer';

export interface ExportMotionOverlayInput {
  projectId: string;
  videoUrl: string;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  segments: SpeechSegment[];
  durationSeconds: number;
  storyboard: MotionStoryboardConfig;
  brandKit: BrandKit;
  transcript: TranscriptDocument | null;
  companyLogo?: CompanyLogoConfig | null;
  logoUrl?: string | null;
  onProgress: (pct: number, message: string) => void;
  signal?: AbortSignal;
}

function mapCompressedTimeToSourceTime(
  compressedTime: number,
  segments: SpeechSegment[]
): number {
  if (segments.length === 0) {
    return compressedTime;
  }
  let cursor = 0;
  for (const seg of segments) {
    if (compressedTime <= cursor + seg.duration) {
      return seg.start + Math.max(0, compressedTime - cursor);
    }
    cursor += seg.duration;
  }
  const last = segments[segments.length - 1];
  return last.end;
}

async function seekVideoElement(
  videoEl: HTMLVideoElement,
  targetTime: number
): Promise<void> {
  const clamped = Math.max(0, Math.min(targetTime, Math.max(0, videoEl.duration - 0.04)));
  if (Math.abs(videoEl.currentTime - clamped) < 0.015) {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      videoEl.removeEventListener('seeked', onSeeked);
      resolve();
    }, 1500);
    const onSeeked = () => {
      window.clearTimeout(timer);
      resolve();
    };
    videoEl.addEventListener('seeked', onSeeked, { once: true });
    videoEl.currentTime = clamped;
  });
}

async function loadHiddenVideo(videoUrl: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onErr);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Tiempo agotado al abrir el video para escenas IA.'));
    }, 15000);
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      const detail = video.error?.message ? ` (${video.error.message})` : '';
      cleanup();
      reject(
        new Error(
          `No se pudo abrir el video para renderizar las escenas IA${detail}.`
        )
      );
    };
    video.addEventListener('loadeddata', onLoaded, { once: true });
    video.addEventListener('error', onErr, { once: true });
  });
  return video;
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function renderMotionOverlayForExport(
  input: ExportMotionOverlayInput
): Promise<string | null> {
  const bridge = window.lumacut;
  const hasLogo = Boolean(input.companyLogo?.enabled && input.logoUrl);
  if (!bridge || (!input.storyboard.enabled && !hasLogo)) {
    return null;
  }

  const effectiveSegments =
    input.segments.length > 0 && input.segments.length <= 60
      ? input.segments
      : [
          {
            start: 0,
            end: Math.max(0.5, input.durationSeconds),
            duration: Math.max(0.5, input.durationSeconds)
          }
        ];

  const remappedScenes = input.storyboard.enabled
    ? remapMotionScenesToSegments(input.storyboard.scenes, effectiveSegments)
    : [];
  if (
    remappedScenes.length === 0 &&
    !(input.storyboard.enabled && input.storyboard.showVoiceWave) &&
    !hasLogo
  ) {
    return null;
  }

  const totalDuration = Math.max(
    0.5,
    effectiveSegments.reduce((acc, s) => acc + s.duration, 0)
  );
  const fps = totalDuration > 180 ? 10 : totalDuration > 90 ? 15 : 24;
  const width =
    totalDuration > 180
      ? input.aspectRatio === '9:16'
        ? 540
        : 960
      : input.aspectRatio === '9:16'
        ? 720
        : 1280;
  const height =
    totalDuration > 180
      ? input.aspectRatio === '9:16'
        ? 960
        : 540
      : input.aspectRatio === '9:16'
        ? 1280
        : 720;
  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));

  const renderStoryboard: MotionStoryboardConfig = {
    ...input.storyboard,
    scenes: remappedScenes
  };

  const needsVideoFrames = remappedScenes.some(
    (s) => s.kind === 'behind-subject-title' || s.kind === 'before-after-reveal'
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  const maskCanvas = document.createElement('canvas');
  const fgScratchCanvas = document.createElement('canvas');
  const emptyFrame = new Uint8Array(width * height * 4);

  const logoImageEl =
    hasLogo && input.logoUrl ? await loadImageFromUrl(input.logoUrl) : null;

  let hiddenVideo: HTMLVideoElement | null = null;
  if (needsVideoFrames) {
    input.onProgress(6, 'Preparando recorte de persona IA para exportar…');
    try {
      hiddenVideo = await loadHiddenVideo(input.videoUrl);
      resetSegmenterTimestamp();
    } catch (err) {
      console.warn('No se pudo cargar video oculto para recorte IA; continuando sin máscara:', err);
      hiddenVideo = null;
    }
  }

  await bridge.startMotionOverlaySession({
    projectId: input.projectId,
    width,
    height,
    fps
  });

  try {
    let lastReportAt = 0;
    let cachedLogoOnlyFrame: Uint8Array | null = null;
    let cachedLogoOnlyVisible: boolean | null = null;

    const isLogoVisibleAt = (t: number): boolean => {
      if (!logoImageEl || !input.companyLogo?.enabled) {
        return false;
      }
      const vis = input.companyLogo.visibility;
      if (vis === 'always') {
        return true;
      }
      const introWindow = Math.min(3.5, totalDuration * 0.22);
      const outroStart = Math.max(0, totalDuration - Math.min(4.0, totalDuration * 0.25));
      if (vis === 'intro-outro') {
        return t <= introWindow || t >= outroStart;
      }
      return t >= outroStart;
    };

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (input.signal?.aborted) {
        throw new Error('TASK_CANCELLED');
      }

      const t = frameIdx / fps;
      const activeScene = remappedScenes.find((s) => t >= s.start && t <= s.end);
      const isVoiceActive = Boolean(
        input.storyboard.enabled &&
          input.storyboard.showVoiceWave &&
          input.transcript?.words.some(
            (word) => t >= word.start - 0.12 && t <= word.end + 0.12
          )
      );
      const logoVisibleNow = isLogoVisibleAt(t);

      if (
        !activeScene &&
        !(input.storyboard.enabled && input.storyboard.showVoiceWave) &&
        !isVoiceActive &&
        !logoVisibleNow
      ) {
        await bridge.writeMotionOverlayFrame(input.projectId, emptyFrame);
      } else if (
        !activeScene &&
        !(input.storyboard.enabled && input.storyboard.showVoiceWave) &&
        !isVoiceActive &&
        logoVisibleNow
      ) {
        if (!cachedLogoOnlyFrame || cachedLogoOnlyVisible !== true) {
          renderMotionCanvasFrame(ctx, {
            width,
            height,
            aspectRatio: input.aspectRatio,
            reframeMode: input.reframeMode,
            currentTime: t,
            totalDuration,
            storyboard: renderStoryboard,
            brandKit: input.brandKit,
            transcript: input.transcript,
            companyLogo: input.companyLogo,
            logoImageEl,
            videoEl: null,
            personMaskCanvas: maskCanvas,
            hasValidPersonMask: false,
            fgScratchCanvas
          });
          const imgData = ctx.getImageData(0, 0, width, height);
          cachedLogoOnlyFrame = new Uint8Array(imgData.data);
          cachedLogoOnlyVisible = true;
        }
        await bridge.writeMotionOverlayFrame(input.projectId, cachedLogoOnlyFrame);
      } else {
        let hasValidPersonMask = false;
        if (
          hiddenVideo &&
          activeScene &&
          (activeScene.kind === 'behind-subject-title' ||
            activeScene.kind === 'before-after-reveal')
        ) {
          const rawTime = mapCompressedTimeToSourceTime(t, effectiveSegments);
          await seekVideoElement(hiddenVideo, rawTime);
          if (
            activeScene.kind === 'behind-subject-title' &&
            input.storyboard.subjectCutoutEnabled
          ) {
            hasValidPersonMask = await segmentVideoFrameToMask(
              hiddenVideo,
              maskCanvas
            );
          }
        }

        renderMotionCanvasFrame(ctx, {
          width,
          height,
          aspectRatio: input.aspectRatio,
          reframeMode: input.reframeMode,
          currentTime: t,
          totalDuration,
          storyboard: renderStoryboard,
          brandKit: input.brandKit,
          transcript: input.transcript,
          companyLogo: input.companyLogo,
          logoImageEl,
          videoEl: hiddenVideo,
          personMaskCanvas: maskCanvas,
          hasValidPersonMask,
          fgScratchCanvas
        });

        const imgData = ctx.getImageData(0, 0, width, height);
        const rgbaBytes = new Uint8Array(
          imgData.data.buffer,
          imgData.data.byteOffset,
          imgData.data.byteLength
        );
        await bridge.writeMotionOverlayFrame(input.projectId, rgbaBytes);
      }

      const now = Date.now();
      if (now - lastReportAt >= 200 || frameIdx === totalFrames - 1) {
        lastReportAt = now;
        const pct = Math.min(44, 8 + Math.round((frameIdx / totalFrames) * 36));
        input.onProgress(
          pct,
          `Renderizando escenas y recorte IA (${pct}%)…`
        );
      }
    }

    const overlayPath = await bridge.finishMotionOverlaySession(input.projectId);
    return overlayPath;
  } catch (err) {
    await bridge.abortMotionOverlaySession(input.projectId).catch(() => {});
    throw err;
  } finally {
    if (hiddenVideo) {
      hiddenVideo.pause();
      hiddenVideo.removeAttribute('src');
      hiddenVideo.load();
    }
  }
}

export interface CaptureCoverPngInput {
  videoEl: HTMLVideoElement | null;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  currentTime: number;
  totalDuration: number;
  storyboard: MotionStoryboardConfig;
  brandKit: BrandKit;
  transcript: TranscriptDocument | null;
  companyLogo?: CompanyLogoConfig | null;
  logoImageEl?: HTMLImageElement | null;
  coverHeadline?: string;
}

export async function captureCoverPngBytes(
  input: CaptureCoverPngInput
): Promise<Uint8Array> {
  const width = input.aspectRatio === '9:16' ? 1080 : 1920;
  const height = input.aspectRatio === '9:16' ? 1920 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para la portada.');
  }

  ctx.fillStyle = input.brandKit.stageBgColor;
  ctx.fillRect(0, 0, width, height);

  if (input.videoEl && input.videoEl.readyState >= 2) {
    drawReframedSourceFrame(
      ctx,
      input.videoEl,
      input.videoEl.videoWidth,
      input.videoEl.videoHeight,
      width,
      height,
      input.reframeMode
    );
  }

  const overlayCanvas = document.createElement('canvas');
  overlayCanvas.width = width;
  overlayCanvas.height = height;
  const overlayCtx = overlayCanvas.getContext('2d');
  if (overlayCtx) {
    const maskCanvas = document.createElement('canvas');
    const fgScratchCanvas = document.createElement('canvas');
    let hasValidPersonMask = false;
    if (input.videoEl && input.videoEl.readyState >= 2 && input.storyboard.subjectCutoutEnabled) {
      hasValidPersonMask = await segmentVideoFrameToMask(input.videoEl, maskCanvas);
    }

    renderMotionCanvasFrame(overlayCtx, {
      width,
      height,
      aspectRatio: input.aspectRatio,
      reframeMode: input.reframeMode,
      currentTime: input.currentTime,
      totalDuration: input.totalDuration,
      storyboard: input.storyboard,
      brandKit: input.brandKit,
      transcript: input.transcript,
      companyLogo: input.companyLogo,
      logoImageEl: input.logoImageEl,
      videoEl: input.videoEl,
      personMaskCanvas: maskCanvas,
      hasValidPersonMask,
      fgScratchCanvas
    });
    ctx.drawImage(overlayCanvas, 0, 0);
  }

  const headline = input.coverHeadline?.trim();
  const hasActiveScene =
    input.storyboard.enabled &&
    input.storyboard.scenes.some(
      (s) => input.currentTime >= s.start && input.currentTime <= s.end
    );
  if (headline && !hasActiveScene) {
    const fontSize = input.aspectRatio === '9:16' ? 76 : 68;
    ctx.save();
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textY = Math.round(height * 0.78);
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(13, 11, 20, 0.85)';
    ctx.strokeText(headline.toUpperCase().slice(0, 28), width / 2, textY);
    ctx.fillStyle = input.brandKit.secondaryColor;
    ctx.fillText(headline.toUpperCase().slice(0, 28), width / 2, textY);
    ctx.restore();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo codificar la portada PNG.'))),
      'image/png'
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export interface ExportSubjectCutoutInput {
  projectId: string;
  videoUrl: string;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  dynamicZoom: boolean;
  exportQuality: ExportQuality;
  fps: number;
  segments: SpeechSegment[];
  durationSeconds: number;
  cards: ViralCardItem[];
  onProgress: (pct: number, message: string) => void;
  signal?: AbortSignal;
}

export async function renderSubjectCutoutForCenterBack(
  input: ExportSubjectCutoutInput
): Promise<string | null> {
  const bridge = window.lumacut;
  if (!bridge) {
    return null;
  }

  const effectiveSegments =
    input.segments.length > 0 && input.segments.length <= 60
      ? input.segments
      : [
          {
            start: 0,
            end: Math.max(0.5, input.durationSeconds),
            duration: Math.max(0.5, input.durationSeconds)
          }
        ];

  const remappedCards = remapViralCardsToSegments(input.cards, effectiveSegments);
  const centerBackWindows = remappedCards
    .filter((c) => c.position === 'center-back')
    .map((c) => ({
      start: Math.max(0, c.start_sec - 0.08),
      end: c.start_sec + c.duration_sec + 0.08
    }));

  if (centerBackWindows.length === 0) {
    return null;
  }

  const totalDuration = Math.max(
    0.5,
    effectiveSegments.reduce((acc, s) => acc + s.duration, 0)
  );
  const fps = Math.max(10, Math.min(60, Math.round(input.fps || 30)));
  const isFast = input.exportQuality === 'fast';
  const width =
    input.aspectRatio === '9:16' ? (isFast ? 720 : 1080) : isFast ? 1280 : 1920;
  const height =
    input.aspectRatio === '9:16' ? (isFast ? 1280 : 1920) : isFast ? 720 : 1080;
  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  const maskCanvas = document.createElement('canvas');
  const smoothMaskCanvas = document.createElement('canvas');
  smoothMaskCanvas.width = width;
  smoothMaskCanvas.height = height;
  const smoothCtx = smoothMaskCanvas.getContext('2d');
  const emptyFrame = new Uint8Array(width * height * 4);

  input.onProgress(35, 'Preparando recorte de sujeto IA (Capa 3)…');
  let hiddenVideo: HTMLVideoElement | null = null;
  try {
    hiddenVideo = await loadHiddenVideo(input.videoUrl);
    resetSegmenterTimestamp();
  } catch (err) {
    console.warn('No se pudo abrir video para Capa 3 sujeto:', err);
    return null;
  }

  // Build compressed segment boundaries so zoomed segments match Layer 1
  const segmentBounds: Array<{ start: number; end: number; zoom: boolean }> = [];
  let cursor = 0;
  effectiveSegments.forEach((seg, idx) => {
    segmentBounds.push({
      start: cursor,
      end: cursor + seg.duration,
      zoom: Boolean(input.dynamicZoom && idx % 2 === 1)
    });
    cursor += seg.duration;
  });

  await bridge.startMotionOverlaySession({
    projectId: input.projectId,
    width,
    height,
    fps,
    fileName: 'subject-cutout.mov'
  });

  try {
    let lastReportAt = 0;
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (input.signal?.aborted) {
        throw new Error('TASK_CANCELLED');
      }

      const t = frameIdx / fps;
      const needsCutout = centerBackWindows.some(
        (win) => t >= win.start && t <= win.end
      );

      if (!needsCutout) {
        await bridge.writeMotionOverlayFrame(
          input.projectId,
          emptyFrame,
          'subject-cutout.mov'
        );
      } else {
        const rawTime = mapCompressedTimeToSourceTime(t, effectiveSegments);
        await seekVideoElement(hiddenVideo, rawTime);
        const hasMask = await segmentVideoFrameToMask(hiddenVideo, maskCanvas);

        ctx.clearRect(0, 0, width, height);
        if (hasMask && smoothCtx) {
          const isZoomSeg = segmentBounds.some(
            (b) => t >= b.start && t <= b.end && b.zoom
          );
          const drawReFrame = (targetCtx: CanvasRenderingContext2D, src: CanvasImageSource) => {
            targetCtx.save();
            if (isZoomSeg) {
              targetCtx.translate(width / 2, height / 2);
              targetCtx.scale(1.07, 1.07);
              targetCtx.translate(-width / 2, -height / 2);
            }
            const srcW =
              src === hiddenVideo ? hiddenVideo!.videoWidth : maskCanvas.width;
            const srcH =
              src === hiddenVideo ? hiddenVideo!.videoHeight : maskCanvas.height;
            drawReframedSourceFrame(
              targetCtx,
              src,
              srcW,
              srcH,
              width,
              height,
              input.aspectRatio === '9:16' && input.reframeMode === 'blur-bg'
                ? 'blur-bg'
                : input.reframeMode
            );
            targetCtx.restore();
          };

          smoothCtx.clearRect(0, 0, width, height);
          smoothCtx.save();
          smoothCtx.filter = 'blur(2.5px)';
          drawReFrame(smoothCtx, maskCanvas);
          smoothCtx.restore();

          ctx.save();
          ctx.drawImage(smoothMaskCanvas, 0, 0);
          ctx.globalCompositeOperation = 'source-in';
          drawReFrame(ctx, hiddenVideo);
          ctx.restore();
        }

        const imgData = ctx.getImageData(0, 0, width, height);
        const rgbaBytes = new Uint8Array(
          imgData.data.buffer,
          imgData.data.byteOffset,
          imgData.data.byteLength
        );
        await bridge.writeMotionOverlayFrame(
          input.projectId,
          rgbaBytes,
          'subject-cutout.mov'
        );
      }

      const now = Date.now();
      if (now - lastReportAt >= 200 || frameIdx === totalFrames - 1) {
        lastReportAt = now;
        const pct = Math.min(48, 35 + Math.round((frameIdx / totalFrames) * 13));
        input.onProgress(pct, `Recortando sujeto (Capa 3 · ${pct}%)…`);
      }
    }

    return await bridge.finishMotionOverlaySession(
      input.projectId,
      'subject-cutout.mov'
    );
  } catch (err) {
    await bridge.abortMotionOverlaySession(input.projectId).catch(() => {});
    throw err;
  } finally {
    hiddenVideo.pause();
    hiddenVideo.removeAttribute('src');
    hiddenVideo.load();
  }
}
