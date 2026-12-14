import type {
  AspectRatio,
  ReactiveGraphicCue,
  ReactiveGraphicsConfig,
  SubtitlePreset,
  TranscriptDocument,
  TranscriptWord
} from '../types';

const TARGET_PLAY_RES: Record<AspectRatio, { x: number; y: number }> = {
  '9:16': { x: 1080, y: 1920 },
  '16:9': { x: 1920, y: 1080 }
};

export function buildRoundedRectAssDrawing(
  width: number,
  height: number,
  radius: number
): string {
  const w = Math.max(4, Math.round(width));
  const h = Math.max(4, Math.round(height));
  const r = Math.max(0, Math.min(Math.round(radius), Math.floor(Math.min(w, h) / 2)));

  if (r === 0) {
    return `m 0 0 l ${w} 0 l ${w} ${h} l 0 ${h} l 0 0`;
  }

  return [
    `m ${r} 0`,
    `l ${w - r} 0`,
    `b ${w} 0 ${w} 0 ${w} ${r}`,
    `l ${w} ${h - r}`,
    `b ${w} ${h} ${w} ${h} ${w - r} ${h}`,
    `l ${r} ${h}`,
    `b 0 ${h} 0 ${h} 0 ${h - r}`,
    `l 0 ${r}`,
    `b 0 0 0 0 ${r} 0`
  ].join(' ');
}

export function hexToAssColor(hex: string, alphaByte = '00'): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `&H${alphaByte}FFFFFF&`;
  }
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H${alphaByte}${b}${g}${r}`;
}

export function formatAssTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const centiseconds = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));

  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const cc = String(centiseconds).padStart(2, '0');
  return `${hours}:${mm}:${ss}.${cc}`;
}

export function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, ' ');
}

export function escapeAssFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function groupTranscriptIntoChunks(
  words: TranscriptWord[],
  maxWordsPerChunk: number
): TranscriptWord[][] {
  if (words.length === 0) {
    return [];
  }

  const chunkLimit = Math.max(1, maxWordsPerChunk);
  const chunks: TranscriptWord[][] = [];
  let current: TranscriptWord[] = [];

  for (let i = 0; i < words.length; i++) {
    const item = words[i];
    const prev = current[current.length - 1];
    const gap = prev ? item.start - prev.end : 0;

    if (current.length > 0 && (current.length >= chunkLimit || gap > 0.55)) {
      chunks.push(current);
      current = [];
    }

    current.push(item);

    if (/[.!?]$/.test(item.word.trim()) && current.length >= 2) {
      chunks.push(current);
      current = [];
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function getCueAccentAssColor(accent: ReactiveGraphicCue['accentColor']): string {
  if (accent === 'amber') {
    return hexToAssColor('#FACC15', '00');
  }
  if (accent === 'violet') {
    return hexToAssColor('#6D28D9', '00');
  }
  return hexToAssColor('#A78BFA', '00');
}

function buildReactiveCueAssEvents(
  cues: ReactiveGraphicCue[],
  aspectRatio: AspectRatio
): string[] {
  const res = TARGET_PLAY_RES[aspectRatio];
  const isVertical = aspectRatio === '9:16';
  const cardW = isVertical ? 860 : 780;
  const cardH = isVertical ? 190 : 156;
  const cardLeft = Math.round((res.x - cardW) / 2);
  const topBaseY = isVertical ? 220 : 95;
  const upperCenterY = isVertical ? 360 : 190;

  const surfaceAss = hexToAssColor('#161224', '00');
  const barTrackAss = hexToAssColor('#26203A', '00');
  const textPrimaryAss = hexToAssColor('#F5F3FF', '00');
  const textSecondaryAss = hexToAssColor('#9E95B7', '00');

  const cardShape = buildRoundedRectAssDrawing(cardW, cardH, 24);
  const events: string[] = [];

  for (const cue of cues) {
    const start = Math.max(0, cue.start);
    const end = Math.max(start + 0.5, cue.end);
    const startTs = formatAssTime(start);
    const endTs = formatAssTime(end);
    const cardTop = cue.position === 'upper-center' ? upperCenterY : topBaseY;
    const accentAss = getCueAccentAssColor(cue.accentColor);

    // Layer 1: Dark translucent glass card with colored border
    events.push(
      `Dialogue: 1,${startTs},${endTs},GfxShape,,0,0,0,,{\\an7\\pos(${cardLeft},${cardTop})\\bord2.5\\shad0\\1c${surfaceAss}&\\1a&H28&\\3c${accentAss}&\\fad(180,180)\\fscx96\\fscy96\\t(0,160,\\fscx100\\fscy100)\\p1}${cardShape}{\\p0}`
    );

    // Layer 2: Left accent strip or metric progress bar
    const stripShape = buildRoundedRectAssDrawing(8, cardH - 36, 4);
    events.push(
      `Dialogue: 2,${startTs},${endTs},GfxShape,,0,0,0,,{\\an7\\pos(${cardLeft + 20},${cardTop + 18})\\bord0\\shad0\\1c${accentAss}&\\1a&H00&\\fad(180,180)\\p1}${stripShape}{\\p0}`
    );

    const textLeft = cardLeft + 48;
    const badgeTop = cardTop + 20;
    const headlineTop = cardTop + (isVertical ? 58 : 48);
    const subtextTop = cardTop + (isVertical ? 124 : 104);

    // Layer 3: Badge + Headline + Subtext or Stat bar
    const badgeText = escapeAssText(cue.badge.toUpperCase());
    events.push(
      `Dialogue: 3,${startTs},${endTs},GfxBadge,,0,0,0,,{\\an7\\pos(${textLeft},${badgeTop})\\1c${accentAss}&\\fad(180,180)}${badgeText}`
    );

    const headlineText = escapeAssText(cue.headline);
    events.push(
      `Dialogue: 3,${startTs},${endTs},GfxHeadline,,0,0,0,,{\\an7\\pos(${textLeft},${headlineTop})\\1c${textPrimaryAss}&\\fad(180,180)}${headlineText}`
    );

    if (cue.kind === 'stat-counter' && typeof cue.metricValue === 'number') {
      const clampedMetric = Math.max(8, Math.min(100, Math.round(cue.metricValue)));
      const trackW = cardW - 190;
      const fillW = Math.max(16, Math.round((trackW * clampedMetric) / 100));
      const trackY = subtextTop + 10;
      const trackShape = buildRoundedRectAssDrawing(trackW, 12, 6);
      const fillShape = buildRoundedRectAssDrawing(fillW, 12, 6);

      events.push(
        `Dialogue: 2,${startTs},${endTs},GfxShape,,0,0,0,,{\\an7\\pos(${textLeft},${trackY})\\bord0\\shad0\\1c${barTrackAss}&\\1a&H20&\\fad(180,180)\\p1}${trackShape}{\\p0}`
      );
      events.push(
        `Dialogue: 3,${startTs},${endTs},GfxShape,,0,0,0,,{\\an7\\pos(${textLeft},${trackY})\\bord0\\shad0\\1c${accentAss}&\\1a&H00&\\fad(180,180)\\fscx20\\t(60,420,\\fscx100)\\p1}${fillShape}{\\p0}`
      );
      events.push(
        `Dialogue: 3,${startTs},${endTs},GfxSubtext,,0,0,0,,{\\an7\\pos(${textLeft + trackW + 16},${subtextTop - 2})\\1c${accentAss}&\\fad(180,180)}${clampedMetric}%`
      );
    } else if (cue.subtext) {
      const subText = escapeAssText(cue.subtext);
      events.push(
        `Dialogue: 3,${startTs},${endTs},GfxSubtext,,0,0,0,,{\\an7\\pos(${textLeft},${subtextTop})\\1c${textSecondaryAss}&\\fad(180,180)}${subText}`
      );
    }
  }

  return events;
}

function buildVoiceWaveAssEvents(
  transcript: TranscriptDocument,
  aspectRatio: AspectRatio
): string[] {
  if (transcript.words.length === 0) {
    return [];
  }

  const res = TARGET_PLAY_RES[aspectRatio];
  const isVertical = aspectRatio === '9:16';
  const waveLeft = res.x - (isVertical ? 148 : 170);
  const waveTop = isVertical ? 96 : 64;
  const lavenderAss = hexToAssColor('#A78BFA', '00');
  const amberAss = hexToAssColor('#FACC15', '00');

  // Group words into ~0.35s animation buckets to keep ASS file lightweight
  const buckets: Array<{ start: number; end: number; seed: number }> = [];
  let bucketStart = transcript.words[0].start;
  let bucketEnd = transcript.words[0].end;

  for (let i = 1; i < transcript.words.length; i++) {
    const w = transcript.words[i];
    if (w.start - bucketStart >= 0.35 || w.start - bucketEnd > 0.25) {
      buckets.push({
        start: bucketStart,
        end: Math.max(bucketStart + 0.14, bucketEnd),
        seed: buckets.length
      });
      bucketStart = w.start;
      bucketEnd = w.end;
    } else {
      bucketEnd = Math.max(bucketEnd, w.end);
    }
  }
  buckets.push({
    start: bucketStart,
    end: Math.max(bucketStart + 0.14, bucketEnd),
    seed: buckets.length
  });

  const events: string[] = [];
  const barPatterns = [
    [16, 34, 44, 28, 18],
    [28, 44, 22, 40, 26],
    [18, 28, 46, 36, 16],
    [36, 22, 34, 44, 24]
  ];

  for (const bucket of buckets) {
    const pattern = barPatterns[bucket.seed % barPatterns.length];
    const startTs = formatAssTime(bucket.start);
    const endTs = formatAssTime(bucket.end);

    for (let barIdx = 0; barIdx < pattern.length; barIdx++) {
      const h = pattern[barIdx];
      const x = waveLeft + barIdx * 13;
      const y = waveTop + Math.round((48 - h) / 2);
      const shape = buildRoundedRectAssDrawing(7, h, 3);
      const barColor = barIdx === 2 ? amberAss : lavenderAss;
      events.push(
        `Dialogue: 2,${startTs},${endTs},GfxWave,,0,0,0,,{\\an7\\pos(${x},${y})\\bord0\\shad0\\1c${barColor}&\\1a&H18&\\p1}${shape}{\\p0}`
      );
    }
  }

  return events;
}

export function generateAssSubtitles(
  transcript: TranscriptDocument | null,
  preset: SubtitlePreset,
  aspectRatio: AspectRatio,
  reactiveGraphics?: ReactiveGraphicsConfig | null
): string {
  const res = TARGET_PLAY_RES[aspectRatio];
  const layout = preset.layoutByAspect[aspectRatio];
  const marginV = Math.round((res.y * layout.safeMarginBottomPct) / 100);
  const marginX = Math.round((res.x * layout.safeMarginXPercent) / 100);

  const primaryAss = hexToAssColor(preset.textColor, '00');
  const activeAss = hexToAssColor(preset.activeWordColor, '00');
  const lavenderGlowAss = hexToAssColor(preset.glowColor ?? '#A78BFA', '30');
  const darkOutlineAss = '&H00140B0D';
  const capsuleBackAss = '&H440D0B14';
  const softShadowAss = '&H660D0B14';

  const isBold = preset.fontWeight >= 600 ? -1 : 0;
  const borderStyle = preset.id === 'editorial-capsule' ? 3 : 1;
  const outline =
    preset.id === 'editorial-capsule'
      ? 14
      : preset.id === 'hormozi'
        ? 5
        : preset.id === 'neon-karaoke'
          ? 3.5
          : 2;
  const shadow = preset.id === 'apple-minimal' ? 2 : 1.5;
  const outlineColour =
    preset.id === 'editorial-capsule'
      ? capsuleBackAss
      : preset.id === 'neon-karaoke'
        ? lavenderGlowAss
        : darkOutlineAss;
  const backColour =
    preset.id === 'editorial-capsule' ? capsuleBackAss : softShadowAss;

  const badgeSize = aspectRatio === '9:16' ? 24 : 20;
  const headlineSize = aspectRatio === '9:16' ? 42 : 34;
  const subtextSize = aspectRatio === '9:16' ? 26 : 22;

  const headerLines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${res.x}`,
    `PlayResY: ${res.y}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 2',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Base,Arial,${layout.fontSizePx},${primaryAss},${activeAss},${outlineColour},${backColour},${isBold},0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},2,${marginX},${marginX},${marginV},1`,
    `Style: GfxShape,Arial,20,&H00FFFFFF,&H00FFFFFF,&H00A78BFA,&H00000000,0,0,0,0,100,100,0,0,1,2,0,7,0,0,0,1`,
    `Style: GfxBadge,Arial,${badgeSize},&H00FACC15,&H00FACC15,&H00140B0D,&H00000000,-1,0,0,0,100,100,1.2,0,1,0,0,7,0,0,0,1`,
    `Style: GfxHeadline,Arial,${headlineSize},&H00F5F3FF,&H00F5F3FF,&H00140B0D,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: GfxSubtext,Arial,${subtextSize},&H009E95B7,&H009E95B7,&H00140B0D,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: GfxWave,Arial,20,&H00A78BFA,&H00A78BFA,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ];

  const events: string[] = [];

  if (transcript && transcript.words.length > 0) {
    const chunks = groupTranscriptIntoChunks(transcript.words, preset.wordsPerChunk);

    for (const chunk of chunks) {
      for (let activeIdx = 0; activeIdx < chunk.length; activeIdx++) {
        const currentWord = chunk[activeIdx];
        const nextWord = chunk[activeIdx + 1];
        const eventStart = Math.max(0, currentWord.start);
        const eventEnd = Math.max(
          eventStart + 0.08,
          nextWord ? Math.max(currentWord.end, nextWord.start) : currentWord.end + 0.08
        );

        const renderedTokens = chunk.map((token, idx) => {
          const raw = preset.uppercase ? token.word.toUpperCase() : token.word;
          const safeWord = escapeAssText(raw.trim());

          if (idx === activeIdx) {
            if (preset.id === 'hormozi') {
              return `{\\1c${activeAss}&\\fscx108\\fscy108\\t(0,95,\\fscx100\\fscy100)}${safeWord}{\\r}`;
            }
            if (preset.id === 'neon-karaoke') {
              return `{\\1c${activeAss}&\\3c${lavenderGlowAss}&}${safeWord}{\\r}`;
            }
            if (preset.id === 'apple-minimal') {
              return `{\\alpha&H00&}${safeWord}{\\r}`;
            }
            return `{\\1c${activeAss}&}${safeWord}{\\r}`;
          }

          if (preset.id === 'neon-karaoke' && idx < activeIdx) {
            const lavText = hexToAssColor('#A78BFA', '00');
            return `{\\1c${lavText}&}${safeWord}{\\r}`;
          }

          if (preset.id === 'apple-minimal') {
            return `{\\alpha&H33&}${safeWord}{\\r}`;
          }

          return safeWord;
        });

        const prefixTag =
          preset.id === 'apple-minimal' ? '{\\fad(90,90)}' : '';

        events.push(
          `Dialogue: 0,${formatAssTime(eventStart)},${formatAssTime(
            eventEnd
          )},Base,,0,0,0,,${prefixTag}${renderedTokens.join(' ')}`
        );
      }
    }
  }

  if (reactiveGraphics?.enabled) {
    if (reactiveGraphics.cues.length > 0) {
      events.push(...buildReactiveCueAssEvents(reactiveGraphics.cues, aspectRatio));
    }
    if (reactiveGraphics.showVoiceWave && transcript && transcript.words.length > 0) {
      events.push(...buildVoiceWaveAssEvents(transcript, aspectRatio));
    }
  }

  return [...headerLines, ...events].join('\n');
}
