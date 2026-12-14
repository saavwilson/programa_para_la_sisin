import type {
  MetricHeroCardData,
  QuoteCalloutCardData,
  SpeechSegment,
  StepListCardData,
  StepListItem,
  TranscriptDocument,
  TranscriptWord,
  TrendChartCardData,
  ViralCardItem,
  ViralCardPosition,
  ViralCardPresetStyle,
  ViralCardTemplate,
  ViralCardsPlan,
  VsSplitCardData
} from '../types';

export const VIRAL_CARD_CHAR_LIMITS = {
  metric_hero: {
    eyebrow: 24,
    prefix: 3,
    suffix: 4,
    caption: 34
  },
  trend_chart: {
    title: 24,
    highlight_value: 10,
    minPoints: 3,
    maxPoints: 6,
    maxLabelChars: 8
  },
  vs_split: {
    left_label: 18,
    left_sub: 22,
    right_label: 18,
    right_sub: 22
  },
  step_list: {
    title: 24,
    minItems: 2,
    maxItems: 4,
    itemText: 28
  },
  quote_callout: {
    tag: 22,
    headline: 34,
    body: 64
  }
} as const;

export interface ViralStylePresetMeta {
  id: ViralCardPresetStyle;
  name: string;
  subtitle: string;
  badgeText: string;
  cardBg: string;
  borderColor: string;
  accentColor: string;
  accentPop: string;
  textPrimary: string;
  textSecondary: string;
  fontStyle: 'sans' | 'serif' | 'mono' | 'pill';
}

export const VIRAL_STYLE_PRESET_METADATA: ViralStylePresetMeta[] = [
  {
    id: 'cyber-glass',
    name: 'Cyber Glass',
    subtitle: 'Tech / IA Viral · Cristal neón violeta y cian',
    badgeText: 'GLASS NEÓN',
    cardBg: 'rgba(17, 11, 32, 0.86)',
    borderColor: 'rgba(168, 85, 247, 0.55)',
    accentColor: '#9333EA',
    accentPop: '#38BDF8',
    textPrimary: '#F8FAFC',
    textSecondary: '#C4B5FD',
    fontStyle: 'sans'
  },
  {
    id: 'editorial-vox',
    name: 'Editorial Vox',
    subtitle: 'Micro-documental · Serif elegante y sombra sólida',
    badgeText: 'EDITORIAL',
    cardBg: '#120D1D',
    borderColor: '#7E22CE',
    accentColor: '#A855F7',
    accentPop: '#FACC15',
    textPrimary: '#F8FAFC',
    textSecondary: '#C4B5FD',
    fontStyle: 'serif'
  },
  {
    id: 'tactile-paper',
    name: 'Tactile Paper',
    subtitle: 'Storytelling · Papel lavanda claro y acento rosa',
    badgeText: 'PAPEL TÁCTIL',
    cardBg: '#F5F0FF',
    borderColor: 'rgba(88, 28, 135, 0.25)',
    accentColor: '#7C3AED',
    accentPop: '#EC4899',
    textPrimary: '#1E1035',
    textSecondary: '#5B21B6',
    fontStyle: 'mono'
  },
  {
    id: 'minimal-pro',
    name: 'Minimal Pro',
    subtitle: 'Marca Personal · Cápsula suave de cristal minimalista',
    badgeText: 'MINIMAL PRO',
    cardBg: 'rgba(10, 6, 20, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    accentColor: '#C084FC',
    accentPop: '#F472B6',
    textPrimary: '#F8FAFC',
    textSecondary: '#E9D5FF',
    fontStyle: 'pill'
  }
];

const VALID_PRESET_STYLES = new Set<ViralCardPresetStyle>([
  'cyber-glass',
  'editorial-vox',
  'tactile-paper',
  'minimal-pro'
]);

const VALID_TEMPLATES = new Set<ViralCardTemplate>([
  'metric_hero',
  'trend_chart',
  'vs_split',
  'step_list',
  'quote_callout'
]);

const VALID_POSITIONS = new Set<ViralCardPosition>([
  'left',
  'right',
  'center-back'
]);

function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  const cleaned =
    typeof raw === 'string'
      ? raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
  if (!cleaned) {
    return fallback.slice(0, maxLen);
  }
  return cleaned.length > maxLen
    ? `${cleaned.slice(0, Math.max(1, maxLen - 1)).trim()}…`
    : cleaned;
}

function clampFiniteNumber(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, n));
}

function sanitizeCardData(
  template: ViralCardTemplate,
  rawData: Record<string, unknown>,
  durationSec: number
): ViralCardItem['data'] {
  if (template === 'metric_hero') {
    const limits = VIRAL_CARD_CHAR_LIMITS.metric_hero;
    const data: MetricHeroCardData = {
      eyebrow: clampString(rawData.eyebrow, limits.eyebrow, 'DATO CLAVE'),
      value: Math.round(clampFiniteNumber(rawData.value, -999999, 999999, 85)),
      prefix: clampString(rawData.prefix, limits.prefix, ''),
      suffix: clampString(rawData.suffix, limits.suffix, ''),
      caption: clampString(rawData.caption, limits.caption, 'Impacto comprobado')
    };
    return data;
  }

  if (template === 'trend_chart') {
    const limits = VIRAL_CARD_CHAR_LIMITS.trend_chart;
    const rawPts = Array.isArray(rawData.points) ? rawData.points : [12, 34, 62, 94];
    const points = rawPts
      .slice(0, limits.maxPoints)
      .map((p) => clampFiniteNumber(p, -99999, 999999, 50));
    while (points.length < limits.minPoints) {
      const last = points[points.length - 1] ?? 20;
      points.push(last + 18);
    }
    const rawLabels = Array.isArray(rawData.labels) ? rawData.labels : undefined;
    const labels = rawLabels
      ? rawLabels
          .slice(0, points.length)
          .map((lbl, idx) => clampString(lbl, limits.maxLabelChars, `P${idx + 1}`))
      : undefined;
    const data: TrendChartCardData = {
      title: clampString(rawData.title, limits.title, 'Crecimiento'),
      points,
      ...(labels && labels.length > 0 ? { labels } : {}),
      highlight_value: clampString(
        rawData.highlight_value,
        limits.highlight_value,
        `${Math.round(points[points.length - 1])}`
      )
    };
    return data;
  }

  if (template === 'vs_split') {
    const limits = VIRAL_CARD_CHAR_LIMITS.vs_split;
    const data: VsSplitCardData = {
      left_label: clampString(rawData.left_label, limits.left_label, 'Antes'),
      left_sub: clampString(rawData.left_sub, limits.left_sub, 'Proceso lento'),
      right_label: clampString(rawData.right_label, limits.right_label, 'Con IA'),
      right_sub: clampString(rawData.right_sub, limits.right_sub, 'En segundos'),
      winner: rawData.winner === 'left' ? 'left' : 'right'
    };
    return data;
  }

  if (template === 'step_list') {
    const limits = VIRAL_CARD_CHAR_LIMITS.step_list;
    const rawItems = Array.isArray(rawData.items) ? rawData.items : [];
    const maxOffset = Math.max(0.4, durationSec - 0.6);
    const items: StepListItem[] = rawItems
      .slice(0, limits.maxItems)
      .map((item, idx) => {
        const rec =
          item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          text: clampString(
            typeof item === 'string' ? item : rec.text,
            limits.itemText,
            `Paso clave ${idx + 1}`
          ),
          at_offset: Number(
            clampFiniteNumber(rec.at_offset, 0.1, maxOffset, Math.min(maxOffset, 0.2 + idx * 0.55)).toFixed(2)
          )
        };
      });
    while (items.length < limits.minItems) {
      const idx = items.length;
      items.push({
        text: idx === 0 ? 'Gancho inicial claro' : 'Cierre con acción',
        at_offset: Number(Math.min(maxOffset, 0.2 + idx * 0.6).toFixed(2))
      });
    }
    const data: StepListCardData = {
      title: clampString(rawData.title, limits.title, 'Claves del video'),
      items
    };
    return data;
  }

  const limits = VIRAL_CARD_CHAR_LIMITS.quote_callout;
  const data: QuoteCalloutCardData = {
    tag: clampString(rawData.tag, limits.tag, 'CONCEPTO CLAVE'),
    headline: clampString(rawData.headline, limits.headline, 'Idea principal'),
    body: clampString(rawData.body, limits.body, 'Explicación clara y directa en pantalla.')
  };
  return data;
}

export function sanitizeViralCardsPlan(
  raw: unknown,
  fallbackPreset: ViralCardPresetStyle = 'cyber-glass',
  maxDurationSec = 180
): ViralCardsPlan {
  const safeMax = Math.max(4, Number.isFinite(maxDurationSec) ? maxDurationSec : 180);
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const presetStyle: ViralCardPresetStyle = VALID_PRESET_STYLES.has(
    obj.preset_style as ViralCardPresetStyle
  )
    ? (obj.preset_style as ViralCardPresetStyle)
    : VALID_PRESET_STYLES.has(fallbackPreset)
      ? fallbackPreset
      : 'cyber-glass';

  const rawCards = Array.isArray(obj.cards) ? obj.cards : [];
  const candidates: ViralCardItem[] = [];

  rawCards.slice(0, 14).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      return;
    }
    const rec = entry as Record<string, unknown>;
    const template: ViralCardTemplate = VALID_TEMPLATES.has(
      rec.template as ViralCardTemplate
    )
      ? (rec.template as ViralCardTemplate)
      : 'quote_callout';

    const position: ViralCardPosition = VALID_POSITIONS.has(
      rec.position as ViralCardPosition
    )
      ? (rec.position as ViralCardPosition)
      : template === 'vs_split'
        ? 'center-back'
        : idx % 2 === 0
          ? 'right'
          : 'left';

    const startSec = Number(
      clampFiniteNumber(rec.start_sec, 0.2, Math.max(0.5, safeMax - 2.0), 1.0 + idx * 4).toFixed(2)
    );
    const maxCardDur = Math.max(2.0, Math.min(6.0, safeMax - startSec));
    const durationSec = Number(
      clampFiniteNumber(rec.duration_sec, 2.0, maxCardDur, Math.min(3.2, maxCardDur)).toFixed(2)
    );

    const rawData =
      rec.data && typeof rec.data === 'object'
        ? (rec.data as Record<string, unknown>)
        : {};

    const sanitizedData = sanitizeCardData(template, rawData, durationSec);
    const id = clampString(rec.id, 24, `card_${String(idx + 1).padStart(2, '0')}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );

    candidates.push({
      id,
      template,
      start_sec: startSec,
      duration_sec: durationSec,
      position,
      data: sanitizedData
    } as ViralCardItem);
  });

  // Sort chronologically and ensure non-overlapping cards with at least 0.3s gap
  candidates.sort((a, b) => a.start_sec - b.start_sec);
  const resolved: ViralCardItem[] = [];
  let cursorEnd = 0;

  for (const card of candidates) {
    const startSec = Number(Math.max(card.start_sec, cursorEnd).toFixed(2));
    if (startSec >= safeMax - 1.6) {
      break;
    }
    const durationSec = Number(
      Math.min(card.duration_sec, Math.max(2.0, safeMax - startSec)).toFixed(2)
    );
    resolved.push({
      ...card,
      start_sec: startSec,
      duration_sec: durationSec
    });
    cursorEnd = startSec + durationSec + 0.3;
  }

  return {
    preset_style: presetStyle,
    cards: resolved
  };
}

export function remapViralCardsToSegments(
  cards: ViralCardItem[],
  segments: SpeechSegment[]
): ViralCardItem[] {
  if (!cards || cards.length === 0 || !segments || segments.length === 0) {
    return cards;
  }

  let acc = 0;
  const timeline = segments.map((seg) => {
    const item = { rawStart: seg.start, rawEnd: seg.end, newStart: acc };
    acc += seg.duration;
    return item;
  });
  const totalNewDuration = Math.max(0.5, acc);

  const mapRawTimestamp = (t: number): number | null => {
    for (const seg of timeline) {
      if (t >= seg.rawStart && t <= seg.rawEnd) {
        return seg.newStart + (t - seg.rawStart);
      }
      if (t < seg.rawStart) {
        return seg.newStart;
      }
    }
    return null;
  };

  const remapped: ViralCardItem[] = [];
  for (const card of cards) {
    const mappedStart = mapRawTimestamp(card.start_sec);
    if (mappedStart === null || mappedStart >= totalNewDuration - 1.2) {
      continue;
    }
    const clampedDur = Math.max(
      1.8,
      Math.min(card.duration_sec, totalNewDuration - mappedStart)
    );
    remapped.push({
      ...card,
      start_sec: Number(mappedStart.toFixed(2)),
      duration_sec: Number(clampedDur.toFixed(2))
    });
  }

  return remapped;
}

function buildSentenceChunks(
  words: TranscriptWord[]
): Array<{ start: number; end: number; text: string }> {
  const chunks: Array<{ start: number; end: number; text: string }> = [];
  let bucket: TranscriptWord[] = [];

  for (const w of words) {
    const prev = bucket[bucket.length - 1];
    const gap = prev ? w.start - prev.end : 0;
    if (bucket.length > 0 && (bucket.length >= 10 || gap > 0.65)) {
      chunks.push({
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        text: bucket.map((x) => x.word.trim()).join(' ')
      });
      bucket = [];
    }
    bucket.push(w);
    if (/[.!?]$/.test(w.word.trim()) && bucket.length >= 4) {
      chunks.push({
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        text: bucket.map((x) => x.word.trim()).join(' ')
      });
      bucket = [];
    }
  }

  if (bucket.length > 0) {
    chunks.push({
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      text: bucket.map((x) => x.word.trim()).join(' ')
    });
  }
  return chunks;
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function generateLocalViralCardsPlan(
  transcript: TranscriptDocument | null,
  presetStyle: ViralCardPresetStyle = 'cyber-glass',
  projectTitle = 'Tu Video'
): ViralCardsPlan {
  const totalDur = Math.max(8, transcript?.durationSeconds ?? 24);
  const words = transcript?.words ?? [];

  if (words.length === 0) {
    return sanitizeViralCardsPlan(
      {
        preset_style: presetStyle,
        cards: [
          {
            id: 'card_01',
            template: 'metric_hero',
            start_sec: 1.5,
            duration_sec: 3.0,
            position: 'right',
            data: {
              eyebrow: 'IMPACTO INICIAL',
              value: 3,
              prefix: '',
              suffix: 's',
              caption: 'Clave para captar atención'
            }
          },
          {
            id: 'card_02',
            template: 'quote_callout',
            start_sec: Math.min(7.5, totalDur * 0.45),
            duration_sec: 3.2,
            position: 'left',
            data: {
              tag: 'IDEA CENTRAL',
              headline: projectTitle.slice(0, 32) || 'Edición de alto impacto',
              body: 'Gráficos limpios sincronizados con tu mensaje.'
            }
          }
        ]
      },
      presetStyle,
      totalDur
    );
  }

  const sentences = buildSentenceChunks(words);
  const cards: Array<Record<string, unknown>> = [];
  let lastCardEnd = 0.2;
  let leftRightFlip = 0;

  const pickSide = (): ViralCardPosition => {
    const pos: ViralCardPosition = leftRightFlip % 2 === 0 ? 'right' : 'left';
    leftRightFlip++;
    return pos;
  };

  for (let i = 0; i < sentences.length && cards.length < 7; i++) {
    const sent = sentences[i];
    if (sent.start < lastCardEnd + 1.4 || sent.start > totalDur - 2.2) {
      continue;
    }

    const norm = normalizeForMatch(sent.text);
    const numMatch = sent.text.match(/([+$]?\d+(?:[.,]\d+)?)\s*(%|x|k|m|s|h)?/i);

    if (/(vs\b|versus|antes|despues|en lugar de|diferencia|manual|mejor que)/.test(norm)) {
      cards.push({
        id: `card_${String(cards.length + 1).padStart(2, '0')}`,
        template: 'vs_split',
        start_sec: sent.start,
        duration_sec: 3.2,
        position: 'center-back',
        data: {
          left_label: 'Antes',
          left_sub: 'Método tradicional',
          right_label: 'Ahora',
          right_sub: 'Con estrategia',
          winner: 'right'
        }
      });
      lastCardEnd = sent.start + 3.2;
      continue;
    }

    if (/(crec|sub|aument|escal|tendencia|mes|semana|resultado|ventas|vistas)/.test(norm)) {
      const targetVal = numMatch ? Number.parseFloat(numMatch[1].replace(',', '.')) || 92 : 92;
      const clampedVal = Math.max(20, Math.min(999, Math.round(targetVal)));
      cards.push({
        id: `card_${String(cards.length + 1).padStart(2, '0')}`,
        template: 'trend_chart',
        start_sec: sent.start,
        duration_sec: 3.4,
        position: pickSide(),
        data: {
          title: 'Evolución clave',
          points: [
            Math.round(clampedVal * 0.15),
            Math.round(clampedVal * 0.35),
            Math.round(clampedVal * 0.62),
            clampedVal
          ],
          labels: ['S1', 'S2', 'S3', 'S4'],
          highlight_value: numMatch ? `${clampedVal}${numMatch[2] || '%'}` : `${clampedVal}%`
        }
      });
      lastCardEnd = sent.start + 3.4;
      continue;
    }

    if (numMatch && Number.isFinite(Number.parseFloat(numMatch[1].replace(',', '.')))) {
      const rawNum = Number.parseFloat(numMatch[1].replace(',', '.'));
      cards.push({
        id: `card_${String(cards.length + 1).padStart(2, '0')}`,
        template: 'metric_hero',
        start_sec: sent.start,
        duration_sec: 2.9,
        position: pickSide(),
        data: {
          eyebrow: 'DATO DESTACADO',
          value: Math.round(rawNum),
          prefix: sent.text.includes('+') ? '+' : sent.text.includes('$') ? '$' : '',
          suffix: numMatch[2] ? numMatch[2] : sent.text.includes('%') ? '%' : '',
          caption: sent.text.split(/\s+/).slice(0, 5).join(' ')
        }
      });
      lastCardEnd = sent.start + 2.9;
      continue;
    }

    if (/(paso|clave|regla|punto|consejo|tip|secreto|primero|segundo)/.test(norm)) {
      const snippetWords = sent.text.split(/\s+/).filter(Boolean);
      cards.push({
        id: `card_${String(cards.length + 1).padStart(2, '0')}`,
        template: 'step_list',
        start_sec: sent.start,
        duration_sec: 4.0,
        position: pickSide(),
        data: {
          title: 'Puntos clave',
          items: [
            { text: snippetWords.slice(0, 4).join(' ') || 'Paso inicial', at_offset: 0.2 },
            { text: snippetWords.slice(4, 8).join(' ') || 'Ejecución rápida', at_offset: 1.1 },
            { text: snippetWords.slice(8, 12).join(' ') || 'Resultado medible', at_offset: 2.0 }
          ]
        }
      });
      lastCardEnd = sent.start + 4.0;
      continue;
    }

    if (i === 0 || cards.length === 0 || i === sentences.length - 2) {
      const wordsList = sent.text.split(/\s+/).filter(Boolean);
      cards.push({
        id: `card_${String(cards.length + 1).padStart(2, '0')}`,
        template: 'quote_callout',
        start_sec: sent.start,
        duration_sec: 3.1,
        position: pickSide(),
        data: {
          tag: 'CONCEPTO CLAVE',
          headline: wordsList.slice(0, 4).join(' ') || 'Punto clave',
          body: wordsList.slice(4, 12).join(' ') || sent.text
        }
      });
      lastCardEnd = sent.start + 3.1;
    }
  }

  return sanitizeViralCardsPlan(
    { preset_style: presetStyle, cards },
    presetStyle,
    totalDur
  );
}
