import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
  Camera,
  Music,
  Pause,
  Play,
  Scissors,
  Sparkles,
  Volume2,
  VolumeX
} from 'lucide-react';
import type {
  AspectRatio,
  AudioEnhancePreset,
  BackgroundMusicConfig,
  BrandKit,
  CompanyLogoConfig,
  MotionStoryboardConfig,
  ReframeMode,
  SpeechSegment,
  SubtitlePreset,
  TranscriptDocument,
  TranscriptWord,
  ViralCardsConfig
} from '@engine/types';
import { captureCoverPngBytes } from '../motion/overlay-exporter';
import { segmentVideoFrameToMask } from '../motion/person-segmenter';
import {
  drawReframedSourceFrame,
  renderMotionCanvasFrame
} from '../motion/scene-renderer';
import { ViralCardsPreviewOverlay } from './ViralCardsPreviewOverlay';

interface LiveVideoPreviewProps {
  videoUrl: string | null;
  musicUrl: string | null;
  logoUrl: string | null;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  dynamicZoom: boolean;
  audioEnhance: AudioEnhancePreset;
  backgroundMusic: BackgroundMusicConfig;
  brandKit: BrandKit;
  companyLogo: CompanyLogoConfig;
  motionStoryboard: MotionStoryboardConfig;
  viralCards?: ViralCardsConfig;
  activePreset: SubtitlePreset;
  subtitlesEnabled: boolean;
  transcript: TranscriptDocument | null;
  speechSegments: SpeechSegment[];
  previewJumpCuts: boolean;
  onToggleJumpCuts: (next: boolean) => void;
  seekRequest?: { time: number; nonce: number } | null;
  captureCoverNonce?: number;
  onCurrentTimeChange?: (time: number) => void;
  onSaveCoverPng?: (pngBytes: Uint8Array) => Promise<void>;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface CaptionChunk {
  start: number;
  end: number;
  words: TranscriptWord[];
}

function buildCaptionChunks(
  words: TranscriptWord[],
  wordsPerChunk: number
): CaptionChunk[] {
  if (words.length === 0) {
    return [];
  }

  const limit = Math.max(1, wordsPerChunk);
  const chunks: CaptionChunk[] = [];
  let bucket: TranscriptWord[] = [];

  for (const w of words) {
    const prev = bucket[bucket.length - 1];
    const gap = prev ? w.start - prev.end : 0;
    if (bucket.length > 0 && (bucket.length >= limit || gap > 0.55)) {
      chunks.push({
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        words: bucket
      });
      bucket = [];
    }
    bucket.push(w);
    if (/[.!?]$/.test(w.word.trim()) && bucket.length >= 2) {
      chunks.push({
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        words: bucket
      });
      bucket = [];
    }
  }

  if (bucket.length > 0) {
    chunks.push({
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      words: bucket
    });
  }

  return chunks;
}

export const LiveVideoPreview: FC<LiveVideoPreviewProps> = ({
  videoUrl,
  musicUrl,
  logoUrl,
  aspectRatio,
  reframeMode,
  dynamicZoom,
  audioEnhance,
  backgroundMusic,
  brandKit,
  companyLogo,
  motionStoryboard,
  viralCards,
  activePreset,
  subtitlesEnabled,
  transcript,
  speechSegments,
  previewJumpCuts,
  onToggleJumpCuts,
  seekRequest,
  captureCoverNonce = 0,
  onCurrentTimeChange,
  onSaveCoverPng
}) => {
  const mainVideoRef = useRef<HTMLVideoElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const musicAudioRef = useRef<HTMLAudioElement>(null);
  const motionCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoImageRef = useRef<HTMLImageElement | null>(null);
  const currentTimeRef = useRef(0);
  const hasValidMaskRef = useRef(false);
  const isSegmentingRef = useRef(false);
  const lastSegmentAtRef = useRef(0);
  const lastCaptureNonceRef = useRef(captureCoverNonce);
  const [isCapturingCover, setIsCapturingCover] = useState(false);

  // Load company logo HTMLImageElement cleanly when logoUrl changes
  useEffect(() => {
    if (!logoUrl) {
      logoImageRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      logoImageRef.current = img;
    };
    img.onerror = () => {
      logoImageRef.current = null;
    };
    img.src = logoUrl;
  }, [logoUrl]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [activeSegmentIndex, setActiveSegmentIndex] = useState(0);

  const isVertical = aspectRatio === '9:16';
  const layout = activePreset.layoutByAspect[aspectRatio];

  const captionChunks = useMemo(
    () => buildCaptionChunks(transcript?.words ?? [], activePreset.wordsPerChunk),
    [transcript, activePreset.wordsPerChunk]
  );

  const isVoiceActiveNow = useMemo(() => {
    if (!isPlaying) {
      return false;
    }
    if (transcript && transcript.words.length > 0) {
      return transcript.words.some(
        (w) => currentTime >= w.start - 0.15 && currentTime <= w.end + 0.15
      );
    }
    if (speechSegments.length > 0) {
      return speechSegments.some(
        (seg) => currentTime >= seg.start && currentTime <= seg.end
      );
    }
    return isPlaying;
  }, [isPlaying, transcript, speechSegments, currentTime]);

  useEffect(() => {
    setIsPlaying(false);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setActiveSegmentIndex(0);
  }, [videoUrl]);

  // Honor external seek requests (e.g., clicking a reactive graphic cue)
  useEffect(() => {
    if (!seekRequest || !mainVideoRef.current) {
      return;
    }
    const target = Math.max(0, seekRequest.time);
    mainVideoRef.current.currentTime = target;
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = target;
    }
    if (musicAudioRef.current) {
      const musicOffset = backgroundMusic.startOffsetSeconds + target;
      if (Number.isFinite(musicOffset)) {
        musicAudioRef.current.currentTime = musicOffset;
      }
    }
    currentTimeRef.current = target;
    setCurrentTime(target);
  }, [seekRequest, backgroundMusic.startOffsetSeconds]);

  // Update live music volume + ducking
  useEffect(() => {
    const audioEl = musicAudioRef.current;
    if (!audioEl) {
      return;
    }
    audioEl.muted = isMuted;
    const baseGain = Math.max(0, Math.min(1, backgroundMusic.volumePct / 100));
    const duckFactor =
      backgroundMusic.autoDucking && isVoiceActiveNow ? 0.45 : 1.0;
    audioEl.volume = Number((baseGain * duckFactor).toFixed(3));
  }, [
    isMuted,
    backgroundMusic.volumePct,
    backgroundMusic.autoDucking,
    isVoiceActiveNow
  ]);

  useEffect(() => {
    const mainEl = mainVideoRef.current;
    const bgEl = bgVideoRef.current;
    const musicEl = musicAudioRef.current;
    if (!mainEl) {
      return;
    }

    const syncBgTime = () => {
      if (bgEl && Math.abs(bgEl.currentTime - mainEl.currentTime) > 0.12) {
        bgEl.currentTime = mainEl.currentTime;
      }
    };

    const handleTimeUpdate = () => {
      const t = mainEl.currentTime;
      currentTimeRef.current = t;
      setCurrentTime(t);
      onCurrentTimeChange?.(t);

      if (speechSegments.length > 0) {
        const idx = speechSegments.findIndex(
          (seg) => t >= seg.start - 0.04 && t <= seg.end + 0.04
        );
        if (idx >= 0) {
          setActiveSegmentIndex(idx);
        } else if (previewJumpCuts && !mainEl.paused) {
          const nextSegIdx = speechSegments.findIndex((seg) => seg.start > t);
          if (nextSegIdx >= 0) {
            mainEl.currentTime = speechSegments[nextSegIdx].start;
            setActiveSegmentIndex(nextSegIdx);
          } else {
            mainEl.pause();
            mainEl.currentTime = speechSegments[0].start;
          }
        }
      }

      syncBgTime();
    };

    const handleLoadedMetadata = () => {
      setDuration(mainEl.duration || 0);
    };
    const handlePlay = () => {
      setIsPlaying(true);
      if (bgEl) {
        bgEl.currentTime = mainEl.currentTime;
        void bgEl.play().catch(() => {});
      }
      if (musicEl && musicUrl) {
        const desiredMusicTime =
          backgroundMusic.startOffsetSeconds + mainEl.currentTime;
        if (
          Number.isFinite(musicEl.duration) &&
          musicEl.duration > 0
        ) {
          musicEl.currentTime = desiredMusicTime % musicEl.duration;
        } else {
          musicEl.currentTime = desiredMusicTime;
        }
        void musicEl.play().catch(() => {});
      }
    };
    const handlePause = () => {
      setIsPlaying(false);
      bgEl?.pause();
      musicEl?.pause();
    };
    const handleEnded = () => {
      setIsPlaying(false);
      bgEl?.pause();
      musicEl?.pause();
    };

    mainEl.addEventListener('timeupdate', handleTimeUpdate);
    mainEl.addEventListener('loadedmetadata', handleLoadedMetadata);
    mainEl.addEventListener('play', handlePlay);
    mainEl.addEventListener('pause', handlePause);
    mainEl.addEventListener('ended', handleEnded);

    return () => {
      mainEl.removeEventListener('timeupdate', handleTimeUpdate);
      mainEl.removeEventListener('loadedmetadata', handleLoadedMetadata);
      mainEl.removeEventListener('play', handlePlay);
      mainEl.removeEventListener('pause', handlePause);
      mainEl.removeEventListener('ended', handleEnded);
    };
  }, [
    previewJumpCuts,
    speechSegments,
    reframeMode,
    videoUrl,
    musicUrl,
    backgroundMusic.startOffsetSeconds,
    onCurrentTimeChange
  ]);

  const togglePlay = () => {
    const el = mainVideoRef.current;
    if (!el || !videoUrl) {
      return;
    }
    if (el.paused) {
      if (
        previewJumpCuts &&
        speechSegments.length > 0 &&
        el.currentTime < speechSegments[0].start
      ) {
        el.currentTime = speechSegments[0].start;
      }
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const toggleMute = () => {
    const el = mainVideoRef.current;
    if (!el) {
      return;
    }
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const handleSeek = (nextTime: number) => {
    const el = mainVideoRef.current;
    if (!el) {
      return;
    }
    el.currentTime = nextTime;
    currentTimeRef.current = nextTime;
    setCurrentTime(nextTime);
    onCurrentTimeChange?.(nextTime);
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = nextTime;
    }
    if (musicAudioRef.current) {
      const musicOffset = backgroundMusic.startOffsetSeconds + nextTime;
      if (
        Number.isFinite(musicAudioRef.current.duration) &&
        musicAudioRef.current.duration > 0
      ) {
        musicAudioRef.current.currentTime =
          musicOffset % musicAudioRef.current.duration;
      } else {
        musicAudioRef.current.currentTime = musicOffset;
      }
    }
  };

  const activeChunk = useMemo(() => {
    if (captionChunks.length === 0) {
      return null;
    }
    return (
      captionChunks.find(
        (chunk) => currentTime >= chunk.start - 0.05 && currentTime <= chunk.end + 0.12
      ) ?? null
    );
  }, [captionChunks, currentTime]);

  const activeWordIndex = useMemo(() => {
    if (!activeChunk) {
      return -1;
    }
    const exactIdx = activeChunk.words.findIndex(
      (w) => currentTime >= w.start - 0.04 && currentTime <= w.end + 0.06
    );
    if (exactIdx >= 0) {
      return exactIdx;
    }
    const passed = activeChunk.words.filter((w) => currentTime >= w.start).length;
    return Math.max(0, Math.min(activeChunk.words.length - 1, passed - 1));
  }, [activeChunk, currentTime]);

  const shouldZoomIn = dynamicZoom && activeSegmentIndex % 2 === 1;

  // Live Canvas2D motion scenes + subject cutout ("Texto detrás de ti") loop
  useEffect(() => {
    const canvas = motionCanvasRef.current;
    if (!canvas) {
      return;
    }

    const canvasW = isVertical ? 540 : 960;
    const canvasH = isVertical ? 960 : 540;
    if (canvas.width !== canvasW || canvas.height !== canvasH) {
      canvas.width = canvasW;
      canvas.height = canvasH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const hasActiveCenterBackCard = Boolean(
      viralCards?.enabled &&
        viralCards.subjectCutoutForCenterBack &&
        viralCards.cards.some((c) => c.position === 'center-back')
    );

    if (
      !motionStoryboard.enabled &&
      !(companyLogo.enabled && logoUrl) &&
      !hasActiveCenterBackCard
    ) {
      ctx.clearRect(0, 0, canvasW, canvasH);
      return;
    }

    if (!maskCanvasRef.current) {
      maskCanvasRef.current = document.createElement('canvas');
    }
    if (!fgScratchCanvasRef.current) {
      fgScratchCanvasRef.current = document.createElement('canvas');
    }

    let rafId = 0;
    let alive = true;

    const renderTick = () => {
      if (!alive) {
        return;
      }

      const videoEl = mainVideoRef.current;
      const t = videoEl ? videoEl.currentTime : currentTimeRef.current;
      const activeScene = motionStoryboard.scenes.find(
        (s) => t >= s.start && t <= s.end
      );
      const activeCenterBackCard = viralCards?.enabled
        ? viralCards.cards.find(
            (c) =>
              c.position === 'center-back' &&
              t >= c.start_sec &&
              t <= c.start_sec + c.duration_sec
          )
        : undefined;

      const needsMaskNow =
        videoEl &&
        videoEl.readyState >= 2 &&
        ((activeScene?.kind === 'behind-subject-title' &&
          motionStoryboard.subjectCutoutEnabled) ||
          Boolean(
            activeCenterBackCard && viralCards?.subjectCutoutForCenterBack
          ));

      if (needsMaskNow && videoEl) {
        const now = performance.now();
        if (!isSegmentingRef.current && now - lastSegmentAtRef.current >= 55) {
          lastSegmentAtRef.current = now;
          isSegmentingRef.current = true;
          void segmentVideoFrameToMask(videoEl, maskCanvasRef.current!)
            .then((ok) => {
              if (ok) {
                hasValidMaskRef.current = true;
              }
            })
            .finally(() => {
              isSegmentingRef.current = false;
            });
        }
      }

      try {
        renderMotionCanvasFrame(ctx, {
          width: canvasW,
          height: canvasH,
          aspectRatio,
          reframeMode,
          currentTime: t,
          totalDuration: duration || 15,
          storyboard: motionStoryboard,
          brandKit,
          transcript,
          companyLogo,
          logoImageEl: logoImageRef.current,
          videoEl,
          personMaskCanvas: maskCanvasRef.current,
          hasValidPersonMask: hasValidMaskRef.current,
          fgScratchCanvas: fgScratchCanvasRef.current
        });

        // Capa 3 en vivo: si hay tarjeta "center-back" activa y no la dibujó ya behind-subject-title,
        // dibujamos el sujeto recortado encima de ViralCardsPreviewOverlay (z-[15]).
        if (
          activeCenterBackCard &&
          viralCards?.subjectCutoutForCenterBack &&
          activeScene?.kind !== 'behind-subject-title' &&
          videoEl &&
          videoEl.readyState >= 2 &&
          hasValidMaskRef.current &&
          maskCanvasRef.current &&
          fgScratchCanvasRef.current
        ) {
          const fgCanvas = fgScratchCanvasRef.current;
          if (fgCanvas.width !== canvasW || fgCanvas.height !== canvasH) {
            fgCanvas.width = canvasW;
            fgCanvas.height = canvasH;
          }
          const fgCtx = fgCanvas.getContext('2d');
          if (fgCtx) {
            fgCtx.clearRect(0, 0, canvasW, canvasH);
            fgCtx.save();
            fgCtx.filter = 'blur(2px)';
            drawReframedSourceFrame(
              fgCtx,
              maskCanvasRef.current,
              maskCanvasRef.current.width,
              maskCanvasRef.current.height,
              canvasW,
              canvasH,
              reframeMode
            );
            fgCtx.restore();
            fgCtx.save();
            fgCtx.globalCompositeOperation = 'source-in';
            drawReframedSourceFrame(
              fgCtx,
              videoEl,
              videoEl.videoWidth,
              videoEl.videoHeight,
              canvasW,
              canvasH,
              reframeMode
            );
            fgCtx.restore();
            ctx.drawImage(fgCanvas, 0, 0);
          }
        }
      } catch (err) {
        console.warn('Motion frame render warning:', err);
      }

      rafId = window.requestAnimationFrame(renderTick);
    };

    rafId = window.requestAnimationFrame(renderTick);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [
    isVertical,
    aspectRatio,
    reframeMode,
    motionStoryboard,
    viralCards,
    brandKit,
    companyLogo,
    logoUrl,
    transcript,
    videoUrl,
    duration
  ]);

  const handleCaptureCover = async () => {
    if (!onSaveCoverPng || !videoUrl || isCapturingCover) {
      return;
    }
    setIsCapturingCover(true);
    try {
      const bytes = await captureCoverPngBytes({
        videoEl: mainVideoRef.current,
        aspectRatio,
        reframeMode,
        currentTime: currentTimeRef.current,
        totalDuration: duration || 15,
        storyboard: motionStoryboard,
        brandKit,
        transcript,
        companyLogo,
        logoImageEl: logoImageRef.current
      });
      await onSaveCoverPng(bytes);
    } catch (err) {
      console.error('Cover capture failed:', err);
    } finally {
      setIsCapturingCover(false);
    }
  };

  useEffect(() => {
    if (captureCoverNonce > lastCaptureNonceRef.current) {
      lastCaptureNonceRef.current = captureCoverNonce;
      void handleCaptureCover();
    }
  });

  return (
    <section
      aria-label="Vista previa en vivo"
      className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Vista Previa en Vivo</h2>
          <p className="text-xs text-text-secondary">
            {isVertical ? '1080 × 1920 · Vertical' : '1920 × 1080 · Horizontal'} ·{' '}
            {reframeMode === 'fill' ? 'Rellenar pantalla' : 'Fondo difuminado'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {audioEnhance !== 'off' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[10px] font-semibold text-brand-lavender">
              {audioEnhance === 'studio-podcast' ? 'Voz Estudio' : 'Voz Limpia'}
            </span>
          )}
          {musicUrl && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[10px] font-semibold text-brand-lavender">
              <Music className="h-3 w-3" aria-hidden="true" />
              Música
            </span>
          )}
          {viralCards?.enabled && viralCards.cards.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-brand-lavender/40 bg-brand-violet/20 px-2.5 py-1 text-[10px] font-semibold text-brand-lavender">
              {viralCards.cards.length} tarjetas · {viralCards.presetStyle}
            </span>
          )}
          {motionStoryboard.enabled && motionStoryboard.scenes.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-brand-lavender/40 bg-brand-violet/20 px-2.5 py-1 text-[10px] font-semibold text-brand-lavender">
              {motionStoryboard.scenes.length} escenas IA
            </span>
          )}
          {!subtitlesEnabled && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[10px] font-semibold text-text-secondary">
              Sin subtítulos
            </span>
          )}

          {speechSegments.length > 1 && (
            <button
              type="button"
              onClick={() => onToggleJumpCuts(!previewJumpCuts)}
              aria-pressed={previewJumpCuts}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                previewJumpCuts
                  ? 'border-brand-lavender/50 bg-brand-violet/25 text-brand-lavender'
                  : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
              }`}
            >
              <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
              Saltar silencios: {previewJumpCuts ? 'Sí' : 'No'}
            </button>
          )}
        </div>
      </div>

      {musicUrl && (
        <audio
          ref={musicAudioRef}
          src={musicUrl}
          loop
          preload="metadata"
          className="hidden"
        />
      )}

      <div className="fws-dark-stage flex min-h-[420px] items-center justify-center rounded-2xl border p-4">
        <div
          className={`luma-aspect-transition relative flex flex-col items-center justify-end overflow-hidden rounded-2xl border border-white/15 bg-[#120F1F] text-[#F5F3FF] shadow-2xl shadow-brand-violet/25 transition-all duration-300 ${
            isVertical ? 'aspect-[9/16] h-[390px]' : 'aspect-video w-full max-w-[540px]'
          }`}
        >
          {videoUrl ? (
            <>
              {reframeMode === 'blur-bg' && (
                <video
                  ref={bgVideoRef}
                  src={videoUrl}
                  muted
                  playsInline
                  preload="metadata"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl brightness-65"
                />
              )}

              <video
                ref={mainVideoRef}
                src={videoUrl}
                playsInline
                preload="metadata"
                onClick={togglePlay}
                onError={() => setIsPlaying(false)}
                className={`absolute inset-0 z-10 h-full w-full cursor-pointer transition-transform duration-300 ${
                  reframeMode === 'fill'
                    ? 'object-cover object-[50%_38%]'
                    : 'object-contain'
                }`}
                style={{
                  transform: shouldZoomIn ? 'scale(1.07)' : 'scale(1)'
                }}
              />
            </>
          ) : (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/35 bg-[#1D1830] px-3 py-1 text-[11px] font-medium text-[#C4B5FD]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {activePreset.name}
              </span>
              <p className="max-w-[26ch] text-xs text-[#C7BEDD]">
                Elige tu carpeta en la Etapa 1 para ver los cortes y subtítulos en
                tiempo real.
              </p>
            </div>
          )}

          {/* Capa 2: Tarjetas Virales Transparentes (cards-engine) */}
          {viralCards && (
            <ViralCardsPreviewOverlay
              viralCards={viralCards}
              aspectRatio={aspectRatio}
              currentTime={currentTime}
            />
          )}

          {/* Capa 3: Recorte de sujeto delante + escenas Canvas2D + Logo */}
          <canvas
            ref={motionCanvasRef}
            onClick={togglePlay}
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          />

          {/* Live word-by-word captions overlay (bottom safe area) */}
          {subtitlesEnabled && (
            <div
              className="pointer-events-none relative z-30 flex w-full justify-center text-center"
              style={{
                paddingBottom: `${layout.safeMarginBottomPct}%`,
                paddingInline: `${layout.safeMarginXPercent}%`
              }}
            >
              <LiveCaptionRender
                preset={activePreset}
                isVertical={isVertical}
                words={
                  activeChunk
                    ? activeChunk.words.map((w) => w.word)
                    : videoUrl && transcript
                      ? []
                      : activePreset.sampleWords
                }
                activeIndex={
                  activeChunk ? activeWordIndex : activePreset.activeSampleIndex
                }
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-subtle bg-canvas/70 px-3.5 py-2.5">
        <button
          type="button"
          disabled={!videoUrl}
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pausar vista previa' : 'Reproducir vista previa'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-violet text-white transition-colors hover:bg-brand-indigo disabled:opacity-40"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.05}
          value={Math.min(currentTime, Math.max(duration, 0.1))}
          disabled={!videoUrl}
          onChange={(e) => handleSeek(Number.parseFloat(e.target.value))}
          aria-label="Posición del video"
          className="h-1.5 flex-1 cursor-pointer accent-brand-lavender disabled:opacity-40"
        />

        <span className="min-w-[76px] text-right text-[11px] tabular-nums text-text-secondary">
          {formatClock(currentTime)} / {formatClock(duration)}
        </span>

        <button
          type="button"
          disabled={!videoUrl}
          onClick={toggleMute}
          aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary transition-colors hover:text-text-primary disabled:opacity-40"
        >
          {isMuted ? (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {onSaveCoverPng && (
          <button
            type="button"
            disabled={!videoUrl || isCapturingCover}
            onClick={() => void handleCaptureCover()}
            title="Guardar fotograma actual con diseño y logo como Portada PNG"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-brand-lavender transition-colors hover:border-brand-lavender/50 disabled:opacity-40"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {isCapturingCover ? 'Guardando…' : 'Portada PNG'}
          </button>
        )}
      </div>
    </section>
  );
};

interface LiveCaptionRenderProps {
  preset: SubtitlePreset;
  isVertical: boolean;
  words: string[];
  activeIndex: number;
}

const LiveCaptionRender: FC<LiveCaptionRenderProps> = ({
  preset,
  isVertical,
  words,
  activeIndex
}) => {
  if (words.length === 0) {
    return null;
  }

  const sizeClass = isVertical ? 'text-base sm:text-lg' : 'text-lg sm:text-xl';

  if (preset.id === 'editorial-capsule') {
    return (
      <span
        className={`luma-editorial-capsule inline-flex flex-wrap justify-center gap-1.5 rounded-full px-4 py-1.5 ${sizeClass} font-semibold`}
      >
        {words.map((word, index) => (
          <span
            key={`${word}-${index}`}
            style={{
              color:
                index === activeIndex ? preset.activeWordColor : preset.textColor
            }}
          >
            {word}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex flex-wrap justify-center gap-1.5 leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${sizeClass} ${
        preset.uppercase ? 'uppercase tracking-wide' : 'tracking-tight'
      } ${preset.id === 'neon-karaoke' ? 'luma-neon-glow' : ''}`}
      style={{ fontWeight: preset.fontWeight }}
    >
      {words.map((word, index) => {
        const isActive = index === activeIndex;
        const isPassed = preset.id === 'neon-karaoke' && index < activeIndex;
        return (
          <span
            key={`${word}-${index}`}
            className={isActive && preset.animation === 'pop' ? 'luma-word-pop' : undefined}
            style={{
              color: isActive
                ? preset.activeWordColor
                : isPassed
                  ? '#A78BFA'
                  : preset.textColor,
              opacity: preset.id === 'apple-minimal' && !isActive ? 0.85 : 1
            }}
          >
            {word}
          </span>
        );
      })}
    </span>
  );
};
