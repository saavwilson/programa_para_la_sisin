import type {
  AspectRatio,
  BrandKit,
  CompanyLogoConfig,
  MotionScene,
  MotionStoryboardConfig,
  ReframeMode,
  TranscriptDocument
} from '@engine/types';

export interface RenderMotionFrameParams {
  width: number;
  height: number;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  currentTime: number;
  totalDuration?: number;
  storyboard: MotionStoryboardConfig;
  brandKit: BrandKit;
  transcript: TranscriptDocument | null;
  companyLogo?: CompanyLogoConfig | null;
  logoImageEl?: HTMLImageElement | null;
  videoEl?: HTMLVideoElement | null;
  personMaskCanvas?: HTMLCanvasElement | null;
  hasValidPersonMask?: boolean;
  fgScratchCanvas?: HTMLCanvasElement | null;
}

const FONT_STACK =
  '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Inter Variable", "Inter", system-ui, sans-serif';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) ** 3;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawReframedSourceFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  reframeMode: ReframeMode
): void {
  if (srcW <= 0 || srcH <= 0) {
    return;
  }

  if (reframeMode === 'fill') {
    const scale = Math.max(dstW / srcW, dstH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (dstW - drawW) / 2;
    const dy = (dstH - drawH) * 0.38;
    ctx.drawImage(source, dx, dy, drawW, drawH);
    return;
  }

  // Blur background + fitted foreground
  ctx.save();
  const bgScale = Math.max(dstW / srcW, dstH / srcH) * 1.1;
  const bgW = srcW * bgScale;
  const bgH = srcH * bgScale;
  ctx.filter = 'blur(20px) brightness(0.75)';
  ctx.drawImage(source, (dstW - bgW) / 2, (dstH - bgH) / 2, bgW, bgH);
  ctx.restore();

  const fgScale = Math.min(dstW / srcW, dstH / srcH);
  const fgW = srcW * fgScale;
  const fgH = srcH * fgScale;
  ctx.drawImage(source, (dstW - fgW) / 2, (dstH - fgH) / 2, fgW, fgH);
}

function drawGridStage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  brandKit: BrandKit,
  currentTime: number
): void {
  ctx.fillStyle = brandKit.stageBgColor;
  ctx.fillRect(0, 0, w, h);

  if (brandKit.showGrid) {
    const cell = Math.max(36, Math.round(Math.min(w, h) * 0.08));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += cell) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Soft decorative 4-point sparkles
  const stars = [
    { x: w * 0.14, y: h * 0.18, s: 14 },
    { x: w * 0.86, y: h * 0.22, s: 18 },
    { x: w * 0.18, y: h * 0.62, s: 12 }
  ];
  ctx.save();
  ctx.fillStyle = brandKit.secondaryColor;
  stars.forEach((star, idx) => {
    const pulse = 0.7 + 0.3 * Math.sin(currentTime * 4 + idx * 1.7);
    const sz = star.s * pulse;
    ctx.globalAlpha = 0.75 * pulse;
    ctx.beginPath();
    ctx.moveTo(star.x, star.y - sz);
    ctx.quadraticCurveTo(star.x, star.y, star.x + sz, star.y);
    ctx.quadraticCurveTo(star.x, star.y, star.x, star.y + sz);
    ctx.quadraticCurveTo(star.x, star.y, star.x - sz, star.y);
    ctx.quadraticCurveTo(star.x, star.y, star.x, star.y - sz);
    ctx.fill();
  });
  ctx.restore();
}

function drawFloatingPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  textColor: string,
  scale = 1
): void {
  ctx.save();
  ctx.font = `800 ${Math.round(20 * scale)}px ${FONT_STACK}`;
  const metrics = ctx.measureText(text);
  const padX = Math.round(22 * scale);
  const padY = Math.round(12 * scale);
  const pillW = Math.round(metrics.width + padX * 2);
  const pillH = Math.round(28 * scale + padY);
  const left = x - pillW / 2;
  const top = y - pillH / 2;

  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, left, top, pillW, pillH, pillH / 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function drawVoiceWave(
  ctx: CanvasRenderingContext2D,
  w: number,
  isVertical: boolean,
  brandKit: BrandKit,
  currentTime: number,
  isVoiceActive: boolean
): void {
  const pillW = 64;
  const pillH = 30;
  const rightPad = isVertical ? 16 : 22;
  const topPad = isVertical ? 16 : 14;
  const x = w - pillW - rightPad;
  const y = topPad;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, pillW, pillH, 15);
  ctx.fillStyle = 'rgba(22, 18, 36, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const seed = Math.floor(currentTime * 7);
  for (let i = 0; i < 5; i++) {
    const barH = isVoiceActive
      ? [8, 15, 20, 14, 9][(seed + i * 2) % 5]
      : 5 + (i % 3) * 2;
    const bx = x + 13 + i * 9;
    const by = y + (pillH - barH) / 2;
    drawRoundedRectPath(ctx, bx, by, 4, barH, 2);
    ctx.fillStyle =
      i === 2 && isVoiceActive
        ? brandKit.secondaryColor
        : isVoiceActive
          ? brandKit.accentColor
          : 'rgba(245,243,255,0.4)';
    ctx.fill();
  }
  ctx.restore();
}

function drawBehindSubjectScene(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  enter: number,
  exit: number
): void {
  const {
    width: w,
    height: h,
    brandKit,
    videoEl,
    personMaskCanvas,
    hasValidPersonMask,
    fgScratchCanvas,
    reframeMode,
    currentTime
  } = params;

  const alpha = Math.min(enter, exit);
  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Vibrant brand stage + grid
  drawGridStage(ctx, w, h, brandKit, currentTime);

  // 2. Giant repeating editorial typography BEHIND the speaker
  const textScale = Math.max(0.75, Math.min(1.4, brandKit.textScale || 1));
  const title = (scene.headline || 'IMPACTO').toUpperCase();
  const baseFontSize = Math.round(
    (params.aspectRatio === '9:16' ? w * 0.21 : w * 0.13) * textScale
  );

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${baseFontSize}px ${FONT_STACK}`;

  const slideOffset = (1 - enter) * 28;
  const heroY = h * 0.34 + slideOffset;

  // Ghost outline rows above and below
  ctx.lineWidth = Math.max(2, baseFontSize * 0.028);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.strokeText(title, w / 2, heroY - baseFontSize * 0.92);
  ctx.strokeText(title, w / 2, heroY + baseFontSize * 0.92);

  // Main solid giant headline
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 18;
  ctx.fillText(title, w / 2, heroY);
  ctx.restore();

  // 3. Composite segmented person foreground ON TOP of the text!
  if (
    params.storyboard.subjectCutoutEnabled &&
    videoEl &&
    videoEl.readyState >= 2 &&
    hasValidPersonMask &&
    personMaskCanvas &&
    fgScratchCanvas
  ) {
    if (fgScratchCanvas.width !== w || fgScratchCanvas.height !== h) {
      fgScratchCanvas.width = w;
      fgScratchCanvas.height = h;
    }
    const fgCtx = fgScratchCanvas.getContext('2d');
    if (fgCtx) {
      fgCtx.clearRect(0, 0, w, h);
      drawReframedSourceFrame(
        fgCtx,
        personMaskCanvas,
        personMaskCanvas.width,
        personMaskCanvas.height,
        w,
        h,
        reframeMode
      );
      fgCtx.globalCompositeOperation = 'source-in';
      drawReframedSourceFrame(
        fgCtx,
        videoEl,
        videoEl.videoWidth,
        videoEl.videoHeight,
        w,
        h,
        reframeMode
      );
      fgCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(fgScratchCanvas, 0, 0);
    }
  } else if (videoEl && videoEl.readyState >= 2) {
    // Graceful fallback if mask isn't ready yet: rounded framed video below headline
    const cardW = w * 0.72;
    const cardH = h * 0.48;
    const cardX = (w - cardW) / 2;
    const cardY = h * 0.44;
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.clip();
    drawReframedSourceFrame(
      ctx,
      videoEl,
      videoEl.videoWidth,
      videoEl.videoHeight,
      w,
      h,
      reframeMode
    );
    ctx.restore();
  }

  // 4. Foreground accent pill badge
  if (scene.pillLabel) {
    drawFloatingPill(
      ctx,
      w * 0.5,
      h * 0.74,
      scene.pillLabel,
      brandKit.secondaryColor,
      '#141020',
      w / 720
    );
  }

  ctx.restore();
}

function drawBeforeAfterRevealScene(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  progress: number,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit, videoEl, reframeMode } = params;
  const alpha = Math.min(enter, exit);
  const splitRatio = clamp01(0.15 + easeOutCubic(progress) * 0.85);
  const splitX = Math.round(w * splitRatio);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Desaturated grayscale half on the right side
  if (videoEl && videoEl.readyState >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, w - splitX, h);
    ctx.clip();
    ctx.filter = 'grayscale(100%) contrast(1.05) brightness(0.88)';
    drawReframedSourceFrame(
      ctx,
      videoEl,
      videoEl.videoWidth,
      videoEl.videoHeight,
      w,
      h,
      reframeMode
    );
    ctx.restore();
  }

  // Crisp glowing wipe bar
  ctx.fillStyle = brandKit.accentColor;
  ctx.fillRect(splitX - 3, 0, 6, h);

  // Comparison top badge
  const scale = w / 720;
  drawFloatingPill(
    ctx,
    w * 0.5,
    params.aspectRatio === '9:16' ? h * 0.14 : h * 0.12,
    scene.pillLabel || 'EN BRUTO → EDITADO',
    brandKit.cardBgColor,
    brandKit.cardTextColor,
    scale
  );

  ctx.restore();
}

function drawUiChecklistWindow(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  progress: number,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit } = params;
  const isVertical = params.aspectRatio === '9:16';
  const alpha = Math.min(enter, exit);
  const scale = w / 720;

  const winW = isVertical ? Math.round(w * 0.72) : Math.round(w * 0.34);
  const winH = Math.round(215 * scale);
  const x =
    scene.side === 'right'
      ? Math.round(w - winW - 28 * scale)
      : Math.round(28 * scale);
  const yBase = isVertical ? Math.round(h * 0.08) : Math.round(h * 0.14);
  const y = Math.round(yBase - (1 - enter) * 24);

  const items = (scene.items && scene.items.length > 0
    ? scene.items
    : [scene.headline, scene.subtext || 'Edición guiada', 'Listo para publicar']
  ).slice(0, 3);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  // Outer frame + subtle brand border
  drawRoundedRectPath(ctx, x, y, winW, winH, 20 * scale);
  ctx.fillStyle = brandKit.cardBgColor;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, 2.5 * scale);
  ctx.strokeStyle = brandKit.accentColor;
  ctx.stroke();

  // macOS top bar
  const barH = Math.round(34 * scale);
  const dotColors = ['#FF5F56', '#FFBD2E', '#27C93F'];
  dotColors.forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(x + (18 + i * 16) * scale, y + barH / 2, 5 * scale, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  });

  ctx.font = `700 ${Math.round(12 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = brandKit.accentColor;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(scene.badge.toUpperCase(), x + winW - 16 * scale, y + barH / 2);

  // Checklist items animating checked progressively
  items.forEach((item, idx) => {
    const itemY = y + barH + Math.round((14 + idx * 54) * scale);
    const itemX = x + Math.round(18 * scale);
    const itemW = winW - Math.round(36 * scale);
    const itemH = Math.round(42 * scale);

    drawRoundedRectPath(ctx, itemX, itemY, itemW, itemH, 10 * scale);
    ctx.fillStyle =
      brandKit.cardBgColor === '#FFFFFF'
        ? 'rgba(20,16,32,0.06)'
        : 'rgba(255,255,255,0.06)';
    ctx.fill();

    const checked = progress >= 0.18 + idx * 0.24;
    const boxSz = Math.round(20 * scale);
    const boxX = itemX + Math.round(12 * scale);
    const boxY = itemY + (itemH - boxSz) / 2;

    drawRoundedRectPath(ctx, boxX, boxY, boxSz, boxSz, 5 * scale);
    ctx.fillStyle = checked ? '#22C55E' : 'rgba(158,149,183,0.35)';
    ctx.fill();

    if (checked) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, 2.2 * scale);
      ctx.beginPath();
      ctx.moveTo(boxX + boxSz * 0.25, boxY + boxSz * 0.52);
      ctx.lineTo(boxX + boxSz * 0.45, boxY + boxSz * 0.72);
      ctx.lineTo(boxX + boxSz * 0.76, boxY + boxSz * 0.3);
      ctx.stroke();
    }

    ctx.font = `700 ${Math.round(17 * scale)}px ${FONT_STACK}`;
    ctx.fillStyle = brandKit.cardTextColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(item, boxX + boxSz + 12 * scale, itemY + itemH / 2);
  });

  ctx.restore();
}

function drawUiChatPromptScene(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  progress: number,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit } = params;
  const isVertical = params.aspectRatio === '9:16';
  const alpha = Math.min(enter, exit);
  const scale = w / 720;

  const boxW = isVertical ? Math.round(w * 0.76) : Math.round(w * 0.36);
  const boxH = Math.round(162 * scale);
  const x =
    scene.side === 'right'
      ? Math.round(w - boxW - 26 * scale)
      : Math.round(26 * scale);
  const y = Math.round((isVertical ? h * 0.08 : h * 0.14) - (1 - enter) * 20);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;

  drawRoundedRectPath(ctx, x, y, boxW, boxH, 20 * scale);
  ctx.fillStyle = brandKit.cardBgColor;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, 2.2 * scale);
  ctx.strokeStyle = brandKit.accentColor;
  ctx.stroke();

  // Header pill
  ctx.font = `800 ${Math.round(13 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = brandKit.accentColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`✦ ${scene.badge.toUpperCase()}`, x + 18 * scale, y + 16 * scale);

  // Prompt bubble with typing reveal
  const fullText = scene.headline || 'Edita con mi propio estilo';
  const visibleLen = Math.max(
    4,
    Math.round(fullText.length * Math.min(1, progress * 1.45))
  );
  const typed = fullText.slice(0, visibleLen);

  const innerY = y + 46 * scale;
  const innerH = Math.round(52 * scale);
  drawRoundedRectPath(
    ctx,
    x + 16 * scale,
    innerY,
    boxW - 32 * scale,
    innerH,
    12 * scale
  );
  ctx.fillStyle =
    brandKit.cardBgColor === '#FFFFFF'
      ? 'rgba(20,16,32,0.07)'
      : 'rgba(255,255,255,0.07)';
  ctx.fill();

  ctx.font = `700 ${Math.round(19 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = brandKit.cardTextColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(typed, x + 28 * scale, innerY + innerH / 2);

  // Footer micro-status
  ctx.font = `600 ${Math.round(13 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = brandKit.secondaryColor === '#FFFFFF' ? brandKit.accentColor : brandKit.secondaryColor;
  ctx.fillText(
    scene.subtext || 'Aplicando cambios…',
    x + 18 * scale,
    y + boxH - 28 * scale
  );

  ctx.restore();
}

function drawFloatingCardsCascade(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  progress: number,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit } = params;
  const isVertical = params.aspectRatio === '9:16';
  const alpha = Math.min(enter, exit);
  const scale = w / 720;

  const cards = (
    scene.items && scene.items.length > 0
      ? scene.items
      : ['Textos claros', 'Ritmo dinámico', 'Estilo propio']
  ).slice(0, 3);

  const cardW = isVertical ? Math.round(w * 0.64) : Math.round(w * 0.31);
  const cardH = Math.round(48 * scale);
  const baseX =
    scene.side === 'right'
      ? Math.round(w - cardW - 26 * scale)
      : Math.round(26 * scale);
  const baseY = isVertical ? Math.round(h * 0.09) : Math.round(h * 0.14);

  cards.forEach((label, idx) => {
    const localIn = easeOutCubic((progress - idx * 0.12) * 3.2);
    if (localIn <= 0.02) {
      return;
    }

    const offsetX = idx * Math.round(12 * scale) * (scene.side === 'right' ? -1 : 1);
    const cy = baseY + idx * Math.round(58 * scale) + (1 - localIn) * 18;

    ctx.save();
    ctx.globalAlpha = alpha * localIn;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;

    drawRoundedRectPath(ctx, baseX + offsetX, cy, cardW, cardH, 14 * scale);
    ctx.fillStyle = brandKit.cardBgColor;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Left accent strip
    drawRoundedRectPath(
      ctx,
      baseX + offsetX + 10 * scale,
      cy + 10 * scale,
      6 * scale,
      cardH - 20 * scale,
      3 * scale
    );
    ctx.fillStyle = idx === 0 ? brandKit.secondaryColor : brandKit.accentColor;
    ctx.fill();

    ctx.font = `800 ${Math.round(17 * scale)}px ${FONT_STACK}`;
    ctx.fillStyle = brandKit.cardTextColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      label,
      baseX + offsetX + 28 * scale,
      cy + cardH / 2
    );
    ctx.restore();
  });
}

function drawHandDrawnArrowCallout(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  progress: number,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit } = params;
  const isVertical = params.aspectRatio === '9:16';
  const alpha = Math.min(enter, exit);
  const scale = w / 720;
  const isRight = scene.side === 'right';

  const pillX = isRight ? w * 0.72 : w * 0.28;
  const pillY = isVertical ? h * 0.13 : h * 0.18;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Curved hand-drawn Bezier arrow pointing toward speaker face center
  const drawProg = easeOutCubic(Math.min(1, progress * 2.1));
  const startX = pillX;
  const startY = pillY + 34 * scale;
  const endX = w * 0.52;
  const endY = isVertical ? h * 0.3 : h * 0.34;
  const ctrlX = isRight ? w * 0.74 : w * 0.26;
  const ctrlY = isVertical ? h * 0.28 : h * 0.32;

  ctx.strokeStyle = brandKit.secondaryColor;
  ctx.lineWidth = Math.max(4, 5.5 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);

  const steps = 20;
  const maxStep = Math.max(1, Math.round(steps * drawProg));
  let tipX = startX;
  let tipY = startY;
  let prevX = startX;
  let prevY = startY;

  for (let s = 1; s <= maxStep; s++) {
    const t = s / steps;
    const inv = 1 - t;
    prevX = tipX;
    prevY = tipY;
    tipX = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
    tipY = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;
    ctx.lineTo(tipX, tipY);
  }
  ctx.stroke();

  if (drawProg > 0.55) {
    const angle = Math.atan2(tipY - prevY, tipX - prevX);
    const headLen = 16 * scale;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(
      tipX - headLen * Math.cos(angle - Math.PI / 6),
      tipY - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(
      tipX - headLen * Math.cos(angle + Math.PI / 6),
      tipY - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.stroke();
  }

  drawFloatingPill(
    ctx,
    pillX,
    pillY,
    scene.headline || scene.badge,
    brandKit.cardBgColor,
    brandKit.cardTextColor,
    scale
  );

  ctx.restore();
}

function drawCtaBrowserCard(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams,
  scene: MotionScene,
  enter: number,
  exit: number
): void {
  const { width: w, height: h, brandKit } = params;
  const isVertical = params.aspectRatio === '9:16';
  const alpha = Math.min(enter, exit);
  const scale = w / 720;

  const cardW = isVertical ? Math.round(w * 0.78) : Math.round(w * 0.44);
  const cardH = Math.round(138 * scale);
  const x = Math.round((w - cardW) / 2);
  const y = Math.round(
    (isVertical ? h * 0.08 : h * 0.1) - (1 - enter) * 24
  );

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  drawRoundedRectPath(ctx, x, y, cardW, cardH, 20 * scale);
  ctx.fillStyle = brandKit.cardBgColor;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, 2.5 * scale);
  ctx.strokeStyle = brandKit.secondaryColor;
  ctx.stroke();

  // Mini URL bar
  const urlH = Math.round(32 * scale);
  drawRoundedRectPath(
    ctx,
    x + 14 * scale,
    y + 12 * scale,
    cardW - 28 * scale,
    urlH,
    10 * scale
  );
  ctx.fillStyle = brandKit.accentColor;
  ctx.fill();

  ctx.font = `800 ${Math.round(14 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    scene.pillLabel || 'fws.studio',
    x + cardW / 2,
    y + 12 * scale + urlH / 2
  );

  ctx.font = `800 ${Math.round(21 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = brandKit.cardTextColor;
  ctx.fillText(scene.headline, x + cardW / 2, y + 76 * scale);

  if (scene.subtext) {
    ctx.font = `600 ${Math.round(14 * scale)}px ${FONT_STACK}`;
    ctx.fillStyle = brandKit.accentColor;
    ctx.fillText(scene.subtext, x + cardW / 2, y + 110 * scale);
  }

  ctx.restore();
}

export function drawCompanyLogoOverlay(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams
): void {
  const { width: w, height: h, currentTime, totalDuration, companyLogo, logoImageEl } =
    params;
  if (
    !companyLogo ||
    !companyLogo.enabled ||
    !logoImageEl ||
    !logoImageEl.complete ||
    logoImageEl.naturalWidth <= 0 ||
    logoImageEl.naturalHeight <= 0
  ) {
    return;
  }

  const dur = Math.max(4, totalDuration ?? 15);
  let visFactor = 1;

  if (companyLogo.visibility === 'intro-outro') {
    const inIntro = currentTime <= 3.5;
    const inOutro = currentTime >= Math.max(0, dur - 4.0);
    if (!inIntro && !inOutro) {
      return;
    }
    if (inIntro && currentTime > 3.1) {
      visFactor = clamp01((3.5 - currentTime) / 0.4);
    } else if (inOutro && currentTime < dur - 3.6) {
      visFactor = clamp01((currentTime - (dur - 4.0)) / 0.4);
    }
  } else if (companyLogo.visibility === 'outro-only') {
    const outroStart = Math.max(0, dur - 4.0);
    if (currentTime < outroStart) {
      return;
    }
    if (currentTime < outroStart + 0.4) {
      visFactor = clamp01((currentTime - outroStart) / 0.4);
    }
  }

  const isVertical = params.aspectRatio === '9:16';
  const sizeRatio = Math.max(0.08, Math.min(0.28, (companyLogo.sizePct || 14) / 100));
  const maxLogoW = Math.round(w * sizeRatio);
  const maxLogoH = Math.round(h * (isVertical ? sizeRatio * 0.65 : sizeRatio * 0.95));
  const imgAspect = logoImageEl.naturalWidth / logoImageEl.naturalHeight;

  let drawW = maxLogoW;
  let drawH = Math.round(drawW / imgAspect);
  if (drawH > maxLogoH) {
    drawH = maxLogoH;
    drawW = Math.round(drawH * imgAspect);
  }

  const marginX = Math.round(w * (isVertical ? 0.045 : 0.03));
  const marginTop = Math.round(h * (isVertical ? 0.032 : 0.04));
  // Keep bottom corners safely above bottom captions & TikTok/Reels overlays
  const marginBottom = Math.round(h * (isVertical ? 0.22 : 0.14));

  const pad = companyLogo.backdrop === 'none' ? 0 : Math.max(8, Math.round(drawW * 0.1));
  const boxW = drawW + pad * 2;
  const boxH = drawH + pad * 2;

  const boxX =
    companyLogo.corner === 'top-right' || companyLogo.corner === 'bottom-right'
      ? w - marginX - boxW
      : marginX;
  const boxY =
    companyLogo.corner === 'bottom-left' || companyLogo.corner === 'bottom-right'
      ? h - marginBottom - boxH
      : marginTop;

  const alpha = clamp01(((companyLogo.opacityPct ?? 92) / 100) * visFactor);
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  if (companyLogo.backdrop !== 'none') {
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, Math.min(18, boxH / 2));
    ctx.fillStyle =
      companyLogo.backdrop === 'light-pill'
        ? 'rgba(255, 255, 255, 0.9)'
        : 'rgba(13, 11, 20, 0.72)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle =
      companyLogo.backdrop === 'light-pill'
        ? 'rgba(0,0,0,0.08)'
        : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 8;
  }

  ctx.drawImage(logoImageEl, boxX + pad, boxY + pad, drawW, drawH);
  ctx.restore();
}

export function renderMotionCanvasFrame(
  ctx: CanvasRenderingContext2D,
  params: RenderMotionFrameParams
): void {
  const { width: w, height: h, currentTime, storyboard, brandKit, transcript } =
    params;
  ctx.clearRect(0, 0, w, h);

  if (storyboard.enabled) {
    const activeScene = storyboard.scenes.find(
      (s) => currentTime >= s.start && currentTime <= s.end
    );

    if (activeScene) {
      const dur = Math.max(0.4, activeScene.end - activeScene.start);
      const elapsed = currentTime - activeScene.start;
      const remaining = activeScene.end - currentTime;
      const progress = clamp01(elapsed / dur);
      const enter = easeOutCubic(Math.min(1, elapsed / 0.24));
      const exit = easeOutCubic(Math.min(1, remaining / 0.2));

      switch (activeScene.kind) {
        case 'behind-subject-title':
          drawBehindSubjectScene(ctx, params, activeScene, enter, exit);
          break;
        case 'before-after-reveal':
          drawBeforeAfterRevealScene(
            ctx,
            params,
            activeScene,
            progress,
            enter,
            exit
          );
          break;
        case 'ui-checklist-window':
          drawUiChecklistWindow(ctx, params, activeScene, progress, enter, exit);
          break;
        case 'ui-chat-prompt':
          drawUiChatPromptScene(ctx, params, activeScene, progress, enter, exit);
          break;
        case 'floating-cards-cascade':
          drawFloatingCardsCascade(
            ctx,
            params,
            activeScene,
            progress,
            enter,
            exit
          );
          break;
        case 'hand-drawn-arrow-callout':
          drawHandDrawnArrowCallout(
            ctx,
            params,
            activeScene,
            progress,
            enter,
            exit
          );
          break;
        case 'cta-browser-card':
          drawCtaBrowserCard(ctx, params, activeScene, enter, exit);
          break;
      }
    }

    if (storyboard.showVoiceWave) {
      const isVoiceActive = Boolean(
        transcript?.words.some(
          (word) => currentTime >= word.start - 0.12 && currentTime <= word.end + 0.12
        )
      );
      drawVoiceWave(
        ctx,
        w,
        params.aspectRatio === '9:16',
        brandKit,
        currentTime,
        isVoiceActive
      );
    }
  }

  drawCompanyLogoOverlay(ctx, params);
}
