import type {
  BrandKit,
  MotionDensity,
  MotionScene,
  MotionSceneKind,
  MotionSfxType,
  MotionStoryboardConfig,
  SpeechSegment,
  TranscriptDocument,
  TranscriptWord
} from '../types';

export const DEFAULT_BRAND_KITS: BrandKit[] = [
  {
    id: 'editorial-magenta',
    name: 'Editorial Magenta',
    stageBgColor: '#7E1946',
    accentColor: '#FF4D8D',
    secondaryColor: '#FACC15',
    cardBgColor: '#FFFFFF',
    cardTextColor: '#141020',
    textScale: 1,
    showGrid: true
  },
  {
    id: 'fws-violet',
    name: 'FWS Morado',
    stageBgColor: '#2E1065',
    accentColor: '#A78BFA',
    secondaryColor: '#FACC15',
    cardBgColor: '#161224',
    cardTextColor: '#F5F3FF',
    textScale: 1,
    showGrid: true
  },
  {
    id: 'apple-clean',
    name: 'Apple Clean',
    stageBgColor: '#111827',
    accentColor: '#6366F1',
    secondaryColor: '#F5F3FF',
    cardBgColor: '#FFFFFF',
    cardTextColor: '#111827',
    textScale: 1,
    showGrid: false
  },
  {
    id: 'neo-mint',
    name: 'Neo Mint',
    stageBgColor: '#0F2922',
    accentColor: '#34D399',
    secondaryColor: '#FACC15',
    cardBgColor: '#111827',
    cardTextColor: '#F5F3FF',
    textScale: 1,
    showGrid: true
  }
];

export const DEFAULT_MOTION_STORYBOARD: MotionStoryboardConfig = {
  enabled: true,
  subjectCutoutEnabled: true,
  showVoiceWave: true,
  breathingSeconds: 2.4,
  density: 'balanced',
  scenes: []
};

const DENSITY_MAX_SCENES: Record<MotionDensity, number> = {
  minimal: 4,
  balanced: 7,
  dynamic: 11
};

const PROMPT_KEYWORDS = new Set([
  'ia',
  'prompt',
  'prompts',
  'chatgpt',
  'claude',
  'gemini',
  'preguntar',
  'sistema',
  'automatico',
  'instruccion',
  'guion'
]);

const CHECKLIST_KEYWORDS = new Set([
  'paso',
  'pasos',
  'truco',
  'trucos',
  'lista',
  'regla',
  'consejo',
  'tips',
  'sistema',
  'primero',
  'segundo',
  'tercero',
  'clave'
]);

const CARDS_KEYWORDS = new Set([
  'error',
  'errores',
  'problema',
  'problemas',
  'textos',
  'efectos',
  'tarjetas',
  'opciones',
  'razones',
  'horas',
  'pierdes',
  'nunca',
  'diminutos'
]);

const REVEAL_KEYWORDS = new Set([
  'resultado',
  'cambio',
  'cambia',
  'bruto',
  'editado',
  'antes',
  'despues',
  'diferencia',
  'real',
  'nuevo',
  'ahora',
  'devuelve'
]);

const ARROW_KEYWORDS = new Set([
  'arriba',
  'abajo',
  'medio',
  'mira',
  'ojo',
  'aqui',
  'clave',
  'fijate',
  'importante',
  'exacto',
  'duda'
]);

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function getPhraseWindow(
  words: TranscriptWord[],
  centerIndex: number,
  maxWords = 5
): string {
  const start = Math.max(0, centerIndex - 1);
  const end = Math.min(words.length, start + maxWords);
  return words
    .slice(start, end)
    .map((w) => w.word.replace(/[\r\n]+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

function extractChecklistItems(
  words: TranscriptWord[],
  startIdx: number
): string[] {
  const chunk = words
    .slice(startIdx, Math.min(words.length, startIdx + 12))
    .map((w) => w.word.trim());
  const first = chunk.slice(0, 3).join(' ') || 'Ritmo claro';
  const second = chunk.slice(3, 7).join(' ') || 'Estilo de marca';
  const third = chunk.slice(7, 11).join(' ') || 'Subtítulos vivos';
  return [first, second, third].map((s) =>
    s.length > 26 ? `${s.slice(0, 23).trim()}…` : s
  );
}

function detectCandidateSceneKind(
  words: TranscriptWord[],
  wordIdx: number
): {
  kind: MotionSceneKind;
  priority: number;
  badge: string;
  headline: string;
  subtext?: string;
  items?: string[];
  pillLabel?: string;
  useSubjectCutout?: boolean;
  sfx: MotionSfxType;
} | null {
  const raw = words[wordIdx].word.trim();
  const norm = normalizeToken(raw);
  if (!norm) {
    return null;
  }

  const phrase = getPhraseWindow(words, wordIdx, 4);
  const shortHeadline =
    phrase.length > 30 ? `${phrase.slice(0, 27).trim()}…` : phrase;

  if (/\d/.test(norm) || REVEAL_KEYWORDS.has(norm)) {
    return {
      kind: 'before-after-reveal',
      priority: 95,
      badge: 'TRANSFORMACIÓN',
      headline: shortHeadline,
      subtext: 'De crudo a edición profesional',
      pillLabel: 'EN BRUTO → EDITADO',
      sfx: 'whoosh'
    };
  }

  if (PROMPT_KEYWORDS.has(norm)) {
    return {
      kind: 'ui-chat-prompt',
      priority: 88,
      badge: 'DIRECTOR IA',
      headline: shortHeadline,
      subtext: 'Aplicando indicaciones en tiempo real…',
      pillLabel: 'CON TU PROPIO ESTILO',
      sfx: 'click'
    };
  }

  if (CHECKLIST_KEYWORDS.has(norm)) {
    return {
      kind: 'ui-checklist-window',
      priority: 85,
      badge: 'SISTEMA ACTIVO',
      headline: shortHeadline,
      items: extractChecklistItems(words, wordIdx),
      pillLabel: 'EDICIÓN GUIADA',
      sfx: 'ding'
    };
  }

  if (CARDS_KEYWORDS.has(norm)) {
    return {
      kind: 'floating-cards-cascade',
      priority: 82,
      badge: 'LO QUE CAMBIA',
      headline: shortHeadline,
      items: extractChecklistItems(words, wordIdx),
      pillLabel: 'SIN LÍNEAS COMPLEJAS',
      sfx: 'pop'
    };
  }

  if (ARROW_KEYWORDS.has(norm)) {
    return {
      kind: 'hand-drawn-arrow-callout',
      priority: 76,
      badge: 'MIRA ESTO',
      headline: shortHeadline,
      subtext: 'Detalle clave',
      pillLabel: raw.toUpperCase(),
      sfx: 'pop'
    };
  }

  return null;
}

export function generateLocalMotionStoryboard(
  transcript: TranscriptDocument,
  density: MotionDensity = 'balanced',
  breathingSeconds = 2.4
): MotionScene[] {
  const words = transcript.words;
  if (words.length === 0) {
    return [];
  }

  const totalDuration = Math.max(
    transcript.durationSeconds,
    words[words.length - 1].end + 0.5
  );
  const maxScenes = DENSITY_MAX_SCENES[density];
  const minGap = Math.max(1.0, Math.min(5.0, breathingSeconds));
  const selected: MotionScene[] = [];

  // 1. Opening hook behind the speaker ("TEXTO DETRÁS DE TI")
  const hookWords = words
    .slice(0, Math.min(3, words.length))
    .map((w) => w.word.replace(/[^\p{L}\p{N}%$]/gu, ''))
    .filter(Boolean);
  const hookHeadline = (hookWords.slice(0, 2).join(' ') || 'IMPACTO').toUpperCase();
  const hookEnd = Number(Math.min(totalDuration, Math.max(2.1, words[0].start + 2.4)).toFixed(2));

  selected.push({
    id: 'scene-hook-cutout',
    kind: 'behind-subject-title',
    start: Number(Math.max(0.05, words[0].start).toFixed(2)),
    end: hookEnd,
    side: 'full',
    badge: 'GANCHO INICIAL',
    headline: hookHeadline.slice(0, 18),
    pillLabel: words.slice(0, 5).map((w) => w.word).join(' ').slice(0, 32),
    useSubjectCutout: true,
    sfx: 'riser',
    triggerPhrase: hookHeadline
  });

  // Reserve closing window for CTA if video is long enough
  const hasClosingCta = totalDuration >= 12 && maxScenes >= 3;
  const middleBudgetEnd = hasClosingCta
    ? Math.max(hookEnd + minGap, totalDuration - 3.6)
    : totalDuration - 0.3;

  // 2. Gather contextual middle candidates, enforcing alternating types & breathing room
  const candidates: Array<{
    wordIdx: number;
    timeStart: number;
    info: NonNullable<ReturnType<typeof detectCandidateSceneKind>>;
  }> = [];

  for (let i = 2; i < words.length; i++) {
    const t = words[i].start;
    if (t < hookEnd + minGap || t > middleBudgetEnd - 1.5) {
      continue;
    }
    const info = detectCandidateSceneKind(words, i);
    if (info) {
      candidates.push({ wordIdx: i, timeStart: t, info });
    }
  }

  // Fallback evenly distributed scenes if few keywords matched
  const rotationKinds: MotionSceneKind[] = [
    'ui-checklist-window',
    'before-after-reveal',
    'floating-cards-cascade',
    'hand-drawn-arrow-callout',
    'ui-chat-prompt'
  ];

  let sideToggle: 'left' | 'right' = 'left';
  let cursorTime = hookEnd + minGap;
  let fallbackStep = 0;

  while (
    selected.length < (hasClosingCta ? maxScenes - 1 : maxScenes) &&
    cursorTime < middleBudgetEnd - 1.6
  ) {
    const lastKind = selected[selected.length - 1]?.kind;

    // Pick best matching candidate near cursorTime whose kind differs from lastKind
    const matching = candidates
      .filter(
        (c) =>
          c.timeStart >= cursorTime - 0.4 &&
          c.timeStart <= cursorTime + 4.5 &&
          c.info.kind !== lastKind
      )
      .sort((a, b) => b.info.priority - a.info.priority)[0];

    let sceneStart: number;
    let sceneEnd: number;
    let chosenKind: MotionSceneKind;
    let badge: string;
    let headline: string;
    let subtext: string | undefined;
    let items: string[] | undefined;
    let pillLabel: string | undefined;
    let useSubjectCutout: boolean | undefined;
    let sfx: MotionSfxType;
    let triggerPhrase: string;

    if (matching) {
      sceneStart = Number(Math.max(cursorTime, matching.timeStart).toFixed(2));
      sceneEnd = Number(Math.min(middleBudgetEnd, sceneStart + 2.75).toFixed(2));
      chosenKind = matching.info.kind;
      badge = matching.info.badge;
      headline = matching.info.headline;
      subtext = matching.info.subtext;
      items = matching.info.items;
      pillLabel = matching.info.pillLabel;
      useSubjectCutout = matching.info.useSubjectCutout;
      sfx = matching.info.sfx;
      triggerPhrase = words[matching.wordIdx].word;
    } else {
      // Synthesize a fresh non-repeating scene anchored to nearest spoken word at cursorTime
      const anchorIdx = Math.max(
        0,
        words.findIndex((w) => w.start >= cursorTime)
      );
      let kind = rotationKinds[fallbackStep % rotationKinds.length];
      if (kind === lastKind) {
        fallbackStep++;
        kind = rotationKinds[fallbackStep % rotationKinds.length];
      }
      fallbackStep++;

      const phrase = getPhraseWindow(words, anchorIdx, 4);
      sceneStart = Number(cursorTime.toFixed(2));
      sceneEnd = Number(Math.min(middleBudgetEnd, sceneStart + 2.6).toFixed(2));
      chosenKind = kind;
      badge =
        kind === 'ui-checklist-window'
          ? 'PUNTOS CLAVE'
          : kind === 'before-after-reveal'
            ? 'RESULTADO'
            : kind === 'ui-chat-prompt'
              ? 'ASISTENTE IA'
              : kind === 'floating-cards-cascade'
                ? 'EN DETALLE'
                : 'CLAVE';
      headline = phrase.length > 30 ? `${phrase.slice(0, 27).trim()}…` : phrase;
      subtext = 'Ritmo dinámico';
      items =
        kind === 'ui-checklist-window' || kind === 'floating-cards-cascade'
          ? extractChecklistItems(words, anchorIdx)
          : undefined;
      pillLabel =
        kind === 'before-after-reveal' ? 'CRUDO → PRO' : 'FWS SYSTEM';
      sfx =
        kind === 'ui-checklist-window'
          ? 'ding'
          : kind === 'before-after-reveal'
            ? 'whoosh'
            : kind === 'ui-chat-prompt'
              ? 'click'
              : 'pop';
      triggerPhrase = words[anchorIdx]?.word ?? '';
    }

    if (sceneEnd - sceneStart < 1.2) {
      break;
    }

    selected.push({
      id: `scene-${selected.length + 1}-${Math.round(sceneStart * 100)}`,
      kind: chosenKind,
      start: sceneStart,
      end: sceneEnd,
      side:
        chosenKind === 'behind-subject-title' || chosenKind === 'before-after-reveal'
          ? 'full'
          : sideToggle,
      badge,
      headline,
      subtext,
      items,
      pillLabel,
      useSubjectCutout,
      sfx,
      triggerPhrase
    });

    if (chosenKind !== 'behind-subject-title' && chosenKind !== 'before-after-reveal') {
      sideToggle = sideToggle === 'left' ? 'right' : 'left';
    }
    cursorTime = sceneEnd + minGap;
  }

  // 3. Optional closing CTA card
  if (hasClosingCta && selected.length < maxScenes) {
    const lastEnd = selected[selected.length - 1]?.end ?? 0;
    const ctaStart = Number(
      Math.max(lastEnd + minGap * 0.6, totalDuration - 2.9).toFixed(2)
    );
    const ctaEnd = Number(Math.max(ctaStart + 1.5, totalDuration - 0.1).toFixed(2));
    if (ctaEnd - ctaStart >= 1.3 && ctaEnd <= totalDuration + 0.1) {
      const closingPhrase = words
        .slice(-5)
        .map((w) => w.word)
        .join(' ')
        .slice(0, 32);
      selected.push({
        id: 'scene-cta-close',
        kind: 'cta-browser-card',
        start: ctaStart,
        end: ctaEnd,
        side: 'full',
        badge: 'SIGUIENTE PASO',
        headline: closingPhrase || 'Empieza tu próximo video',
        subtext: 'Editado con FWS Studio',
        pillLabel: 'fws.studio',
        sfx: 'ding',
        triggerPhrase: words[words.length - 1]?.word ?? ''
      });
    }
  }

  return selected.sort((a, b) => a.start - b.start);
}

export function remapMotionScenesToSegments(
  scenes: MotionScene[],
  segments: SpeechSegment[]
): MotionScene[] {
  if (scenes.length === 0 || segments.length === 0) {
    return scenes;
  }

  const remapped: MotionScene[] = [];
  for (const scene of scenes) {
    let offset = 0;
    for (const seg of segments) {
      const overlapStart = Math.max(scene.start, seg.start);
      const overlapEnd = Math.min(scene.end, seg.end);
      if (overlapEnd > overlapStart + 0.2) {
        const mappedStart = Number((offset + (overlapStart - seg.start)).toFixed(2));
        const mappedEnd = Number(
          Math.max(mappedStart + 0.8, offset + (overlapEnd - seg.start)).toFixed(2)
        );
        remapped.push({
          ...scene,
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
