import type {
  GraphicCueKind,
  GraphicIntensity,
  ReactiveGraphicCue,
  SpeechSegment,
  TranscriptDocument,
  TranscriptWord
} from '../types';

const INTENSITY_LIMITS: Record<
  GraphicIntensity,
  { maxCues: number; minGapSeconds: number }
> = {
  subtle: { maxCues: 4, minGapSeconds: 7.5 },
  dynamic: { maxCues: 8, minGapSeconds: 4.2 },
  viral: { maxCues: 14, minGapSeconds: 2.6 }
};

const WARNING_KEYWORDS = new Set([
  'error',
  'errores',
  'nunca',
  'cuidado',
  'peligro',
  'trampa',
  'mito',
  'falso',
  'problema',
  'mal',
  'prohibido',
  'evita',
  'pierdes',
  'perder'
]);

const STEP_KEYWORDS = new Set([
  'paso',
  'pasos',
  'clave',
  'truco',
  'secreto',
  'regla',
  'consejo',
  'tip',
  'tips',
  'primero',
  'segundo',
  'tercero',
  'lista',
  'metodo',
  'estrategia'
]);

const IMPACT_KEYWORDS = new Set([
  'viral',
  'gratis',
  'ahora',
  'rapido',
  'nuevo',
  'real',
  'mejor',
  'exito',
  'resultados',
  'clientes',
  'dinero',
  'tiempo',
  'ganar',
  'importante',
  'atencion',
  'increible',
  'facil'
]);

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%$€]+/g, '');
}

function buildPhraseSnippet(
  words: TranscriptWord[],
  centerIndex: number,
  maxWords = 4
): string {
  const startIdx = Math.max(0, centerIndex - 1);
  const endIdx = Math.min(words.length, startIdx + maxWords);
  const snippet = words
    .slice(startIdx, endIdx)
    .map((w) => w.word.replace(/[\r\n]+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
  return snippet.length > 34 ? `${snippet.slice(0, 31).trim()}…` : snippet;
}

function parseMetricValue(rawToken: string): number {
  const numMatch = /\d+(?:[.,]\d+)?/.exec(rawToken);
  if (!numMatch) {
    return 82;
  }
  const parsed = Number.parseFloat(numMatch[0].replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 78;
  }
  if (rawToken.includes('%')) {
    return Math.max(12, Math.min(100, Math.round(parsed)));
  }
  if (parsed <= 10) {
    return Math.max(50, Math.min(100, Math.round(parsed * 10)));
  }
  if (parsed <= 100) {
    return Math.max(50, Math.round(parsed));
  }
  return 92;
}

interface CandidateCue {
  wordIndex: number;
  priority: number;
  kind: GraphicCueKind;
  badge: string;
  headline: string;
  subtext?: string;
  metricValue?: number;
  accentColor: 'amber' | 'lavender' | 'violet';
  triggerWord: string;
}

export function generateLocalGraphicCues(
  transcript: TranscriptDocument,
  intensity: GraphicIntensity = 'dynamic'
): ReactiveGraphicCue[] {
  const words = transcript.words;
  if (words.length === 0) {
    return [];
  }

  const totalDuration = Math.max(
    transcript.durationSeconds,
    words[words.length - 1].end + 0.5
  );
  const { maxCues, minGapSeconds } = INTENSITY_LIMITS[intensity];

  const candidates: CandidateCue[] = [];

  for (let i = 0; i < words.length; i++) {
    const raw = words[i].word.trim();
    const norm = normalizeToken(raw);
    if (!norm) {
      continue;
    }

    if (/\d/.test(norm) || raw.includes('%') || raw.includes('$')) {
      candidates.push({
        wordIndex: i,
        priority: 100,
        kind: 'stat-counter',
        badge: 'DATO REAL',
        headline: buildPhraseSnippet(words, i, 4),
        subtext: 'Dato mencionado en voz',
        metricValue: parseMetricValue(raw),
        accentColor: 'amber',
        triggerWord: raw
      });
      continue;
    }

    if (WARNING_KEYWORDS.has(norm)) {
      candidates.push({
        wordIndex: i,
        priority: 90,
        kind: 'callout-alert',
        badge: '¡OJO!',
        headline: buildPhraseSnippet(words, i, 4),
        subtext: 'Punto de alerta clave',
        accentColor: 'amber',
        triggerWord: raw
      });
      continue;
    }

    if (STEP_KEYWORDS.has(norm)) {
      candidates.push({
        wordIndex: i,
        priority: 82,
        kind: 'checklist-card',
        badge: 'PASO CLAVE',
        headline: buildPhraseSnippet(words, i, 4),
        subtext: 'Acción recomendada',
        accentColor: 'lavender',
        triggerWord: raw
      });
      continue;
    }

    if (IMPACT_KEYWORDS.has(norm)) {
      candidates.push({
        wordIndex: i,
        priority: 70,
        kind: 'keyword-callout',
        badge: 'CLAVE',
        headline: buildPhraseSnippet(words, i, 4),
        subtext: 'Concepto destacado',
        accentColor: i % 2 === 0 ? 'lavender' : 'violet',
        triggerWord: raw
      });
    }
  }

  // Always seed an opening hook card near start if not already covered, plus midpoint takeaway
  if (words.length >= 3) {
    candidates.push({
      wordIndex: 0,
      priority: 55,
      kind: 'quote-highlight',
      badge: 'IDEA CLAVE',
      headline: buildPhraseSnippet(words, 0, 5),
      subtext: 'Gancho inicial',
      accentColor: 'lavender',
      triggerWord: words[0].word.trim()
    });
  }

  if (words.length >= 12) {
    const midIdx = Math.floor(words.length * 0.55);
    candidates.push({
      wordIndex: midIdx,
      priority: 50,
      kind: 'keyword-callout',
      badge: 'EN RESUMEN',
      headline: buildPhraseSnippet(words, midIdx, 4),
      subtext: 'Refuerzo visual',
      accentColor: 'violet',
      triggerWord: words[midIdx].word.trim()
    });
  }

  // Pick non-overlapping cues sorted by priority, then sort chronologically
  const byPriority = [...candidates].sort((a, b) => b.priority - a.priority);
  const selected: ReactiveGraphicCue[] = [];

  for (const cand of byPriority) {
    if (selected.length >= maxCues) {
      break;
    }
    const anchor = words[cand.wordIndex];
    const start = Number(Math.max(0, anchor.start - 0.1).toFixed(2));
    const end = Number(Math.min(totalDuration, start + 2.75).toFixed(2));
    if (end - start < 0.9) {
      continue;
    }

    const overlaps = selected.some(
      (existing) =>
        start < existing.end + minGapSeconds &&
        end + minGapSeconds > existing.start
    );
    if (overlaps) {
      continue;
    }

    selected.push({
      id: `gfx-${cand.wordIndex}-${Math.round(start * 100)}`,
      kind: cand.kind,
      start,
      end,
      badge: cand.badge,
      headline: cand.headline,
      subtext: cand.subtext,
      metricValue: cand.metricValue,
      accentColor: cand.accentColor,
      position: selected.length % 2 === 0 ? 'top' : 'upper-center',
      triggerWord: cand.triggerWord
    });
  }

  return selected.sort((a, b) => a.start - b.start);
}

export function remapGraphicCuesToSegments(
  cues: ReactiveGraphicCue[],
  segments: SpeechSegment[]
): ReactiveGraphicCue[] {
  if (cues.length === 0 || segments.length === 0) {
    return cues;
  }

  const remapped: ReactiveGraphicCue[] = [];

  for (const cue of cues) {
    let offset = 0;
    for (const seg of segments) {
      const overlapStart = Math.max(cue.start, seg.start);
      const overlapEnd = Math.min(cue.end, seg.end);
      if (overlapEnd > overlapStart + 0.15) {
        const mappedStart = Number(
          (offset + (overlapStart - seg.start)).toFixed(2)
        );
        const mappedEnd = Number(
          Math.max(mappedStart + 0.6, offset + (overlapEnd - seg.start)).toFixed(2)
        );
        remapped.push({
          ...cue,
          id: remapped.some((r) => r.id === cue.id)
            ? `${cue.id}-seg`
            : cue.id,
          start: mappedStart,
          end: mappedEnd
        });
        break;
      }
      offset += seg.duration;
    }
  }

  return remapped.sort((a, b) => a.start - b.start);
}
