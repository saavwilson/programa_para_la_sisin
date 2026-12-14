import { getGenerativeModel } from 'firebase/ai';
import { generateLocalGraphicCues } from '@engine/graphics/cue-generator';
import { generateLocalMotionStoryboard } from '@engine/motion/storyboard-generator';
import {
  VIRAL_CARD_CHAR_LIMITS,
  generateLocalViralCardsPlan,
  sanitizeViralCardsPlan
} from '@engine/motion/viral-cards-generator';
import type {
  AspectRatio,
  AudioEnhancePreset,
  BrandKit,
  CutPacing,
  GraphicCueKind,
  GraphicIntensity,
  GraphicPosition,
  LogoVisibility,
  MotionDensity,
  MotionScene,
  MotionSceneKind,
  MotionSfxType,
  MotionStoryboardConfig,
  ReactiveGraphicCue,
  ReframeMode,
  SfxIntensity,
  SilenceAnalysisResult,
  SubtitlePresetId,
  TranscriptDocument,
  VideoMetadata,
  ViralCardPresetStyle,
  ViralCardsPlan
} from '@engine/types';
import type {
  AiEditorialReview,
  AiReviewProgressEvent,
  AiSkillDefinition,
  FinalQaAgentOutput,
  RetentionAgentOutput,
  StylistAgentOutput
} from '@shared/types';
import { ai, auth } from './firebase';

export interface RunAgentsInput {
  projectTitle: string;
  aspectRatio: AspectRatio;
  currentPresetId: SubtitlePresetId;
  currentPacing: CutPacing;
  currentReframeMode: ReframeMode;
  currentDynamicZoom: boolean;
  currentSfxIntensity: SfxIntensity;
  videoMetadata: VideoMetadata | null;
  silenceAnalysis: SilenceAnalysisResult | null;
  transcript: TranscriptDocument | null;
}

const DEFAULT_AI_MODEL =
  import.meta.env.VITE_FIREBASE_AI_MODEL?.trim() || 'gemini-2.5-flash';
const FALLBACK_AI_MODEL = 'gemini-2.5-flash-lite';
const AI_REQUEST_TIMEOUT_MS = 25_000;

async function generateContentWithTimeout(
  model: ReturnType<typeof getGenerativeModel>,
  prompt: string,
  timeoutMs = AI_REQUEST_TIMEOUT_MS
) {
  let timer: number | undefined;
  try {
    return await Promise.race([
      model.generateContent(prompt),
      new Promise<never>((_resolve, reject) => {
        timer = window.setTimeout(() => {
          reject(new Error('AI_REQUEST_TIMEOUT'));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
  }
}

function parseJsonBlock<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function generateAgentJson<T>(
  skill: AiSkillDefinition,
  prompt: string
): Promise<{ data: T; modelUsed: string }> {
  if (!ai) {
    throw new Error('FIREBASE_AI_NOT_INITIALIZED');
  }

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  let lastError: unknown;
  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        systemInstruction: `${skill.instructions}\nResponde únicamente con un objeto JSON válido sin markdown.`,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.35,
          maxOutputTokens: 1400
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const text = result.response.text();
      return { data: parseJsonBlock<T>(text), modelUsed: modelName };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function buildLocalFallbackReview(
  input: RunAgentsInput,
  reasonMessage: string
): AiEditorialReview {
  const words = input.transcript?.words ?? [];
  const fullText = words.map((w) => w.word).join(' ');
  const firstTenWords = words
    .slice(0, 10)
    .map((w) => w.word)
    .join(' ');
  const isVertical = input.aspectRatio === '9:16';
  const duration =
    input.silenceAnalysis?.resultingDurationSeconds ??
    input.videoMetadata?.durationSeconds ??
    30;

  const recommendedPacing: CutPacing =
    isVertical && duration < 55 ? 'fast' : isVertical ? 'viral' : 'smooth';

  const orientationMismatch =
    Boolean(input.videoMetadata) &&
    ((isVertical && input.videoMetadata!.orientation === 'horizontal') ||
      (!isVertical && input.videoMetadata!.orientation === 'vertical'));

  const recommendedPresetId: SubtitlePresetId = isVertical
    ? 'hormozi'
    : 'apple-minimal';

  const recommendedReframeMode: ReframeMode =
    orientationMismatch && input.videoMetadata?.orientation === 'horizontal'
      ? 'blur-bg'
      : 'fill';

  const recommendedSfxIntensity: SfxIntensity = isVertical ? 'medium' : 'low';

  const retention: RetentionAgentOutput = {
    hookScore: words.length > 0 ? 74 : 62,
    hookDiagnosis: firstTenWords
      ? `Tu arranque dice: "${firstTenWords}…". Asegúrate de entregar la promesa principal en los primeros 3 segundos.`
      : 'Aún no hay transcripción de voz; analiza el audio primero para evaluar tu gancho inicial.',
    suggestedHookLine:
      firstTenWords || 'Esto es lo que cambia por completo tus videos:',
    recommendedPacing,
    recommendedDynamicZoom: isVertical,
    pacingReason: isVertical
      ? `Ritmo ${recommendedPacing} recomendado para mantener retención en formato vertical (${duration.toFixed(
          1
        )}s).`
      : 'Ritmo suave recomendado para formato horizontal 16:9 sin cortes bruscos.'
  };

  const stylist: StylistAgentOutput = {
    recommendedPresetId,
    recommendedReframeMode,
    styleReason: isVertical
      ? 'Impacto Viral resalta la palabra clave en ámbar dorado (#FACC15) sobre bloques dinámicos.'
      : 'Minimalista Limpio ofrece lectura descansada para formato panorámico 16:9.',
    wordCorrections: []
  };

  const finalQa: FinalQaAgentOutput = {
    readinessScore: words.length > 0 ? 86 : 70,
    recommendedSfxIntensity,
    qaChecklist: [
      `Formato ${input.aspectRatio} con reencuadre ${
        recommendedReframeMode === 'fill' ? 'Rellenar pantalla' : 'Fondo difuminado'
      }.`,
      input.silenceAnalysis
        ? `Se eliminaron ${input.silenceAnalysis.removedSilenceSeconds}s de pausas.`
        : 'Ejecuta Auto-cortes para eliminar pausas > 0.4s antes de exportar.',
      fullText
        ? `${words.length} palabras listas para subtítulos.`
        : 'Sin subtítulos transcritos todavía.'
    ],
    suggestedTitle: input.projectTitle || 'Nuevo video viral',
    suggestedDescription:
      fullText.slice(0, 140) ||
      'Video editado en minutos con FWS Editor y subtítulos dinámicos.',
    suggestedHashtags: isVertical
      ? ['#Reels', '#TikTok', '#Shorts', '#FWSEditor']
      : ['#YouTube', '#Creadores', '#EdicionDeVideo', '#FWSEditor']
  };

  return {
    source: 'local-skill-fallback',
    modelUsed: 'skills-locales',
    generatedAt: new Date().toISOString(),
    notice: reasonMessage,
    retention,
    stylist,
    finalQa
  };
}

function isValidPacing(val: unknown): val is CutPacing {
  return val === 'smooth' || val === 'viral' || val === 'fast';
}

function isValidPreset(val: unknown): val is SubtitlePresetId {
  return (
    val === 'hormozi' ||
    val === 'apple-minimal' ||
    val === 'neon-karaoke' ||
    val === 'editorial-capsule'
  );
}

function isValidReframe(val: unknown): val is ReframeMode {
  return val === 'fill' || val === 'blur-bg';
}

function isValidSfx(val: unknown): val is SfxIntensity {
  return val === 'low' || val === 'medium' || val === 'high';
}

export async function runThreeAgentsEditorialReview(
  input: RunAgentsInput,
  onProgress: (event: AiReviewProgressEvent) => void
): Promise<AiEditorialReview> {
  if (!auth?.currentUser) {
    throw new Error('GOOGLE_AUTH_REQUIRED');
  }

  const bridge = window.lumacut;
  if (!bridge) {
    throw new Error('ELECTRON_BRIDGE_REQUIRED');
  }

  const bundle = await bridge.loadAiSkills();
  if (!bundle.installed || bundle.skills.length < 3) {
    throw new Error('AI_SKILLS_NOT_INSTALLED');
  }

  const skillRetention = bundle.skills.find((s) => s.id === 'retention-director')!;
  const skillStylist = bundle.skills.find((s) => s.id === 'subtitle-stylist')!;
  const skillFinalQa = bundle.skills.find((s) => s.id === 'final-qa')!;

  const indexedWords = (input.transcript?.words ?? [])
    .slice(0, 220)
    .map((w, idx) => `${idx}:${w.word}`);

  const baseContext = {
    projectTitle: input.projectTitle,
    targetAspectRatio: input.aspectRatio,
    currentSettings: {
      presetId: input.currentPresetId,
      pacing: input.currentPacing,
      reframeMode: input.currentReframeMode,
      dynamicZoom: input.currentDynamicZoom,
      sfxIntensity: input.currentSfxIntensity
    },
    videoMetadata: input.videoMetadata,
    silenceSummary: input.silenceAnalysis
      ? {
          originalDuration: input.silenceAnalysis.durationSeconds,
          removedSilenceSeconds: input.silenceAnalysis.removedSilenceSeconds,
          resultingDurationSeconds: input.silenceAnalysis.resultingDurationSeconds,
          segmentCount: input.silenceAnalysis.segments.length
        }
      : null,
    transcriptText: (input.transcript?.words ?? []).map((w) => w.word).join(' ')
  };

  try {
    onProgress({
      agentId: 'retention-director',
      step: 1,
      totalSteps: 3,
      pct: 20,
      message: 'Agente 1 · Director de Ritmo analizando gancho y cortes…'
    });

    const retentionPrompt = `Contexto del proyecto:\n${JSON.stringify(
      baseContext
    )}\n\nDevuelve un JSON con exactamente estas claves:
{
  "hookScore": number (0 a 100),
  "hookDiagnosis": string,
  "suggestedHookLine": string,
  "recommendedPacing": "smooth" | "viral" | "fast",
  "recommendedDynamicZoom": boolean,
  "pacingReason": string
}`;

    const retentionRes = await generateAgentJson<RetentionAgentOutput>(
      skillRetention,
      retentionPrompt
    );

    onProgress({
      agentId: 'subtitle-stylist',
      step: 2,
      totalSteps: 3,
      pct: 55,
      message: 'Agente 2 · Diseñador eligiendo estilo y puliendo subtítulos…'
    });

    const stylistPrompt = `Contexto del proyecto:\n${JSON.stringify(
      baseContext
    )}\nPalabras indexadas (indice:palabra):\n${indexedWords.join(
      ' '
    )}\n\nRecomendación del Director de Ritmo:\n${JSON.stringify(
      retentionRes.data
    )}\n\nDevuelve un JSON con exactamente estas claves:
{
  "recommendedPresetId": "hormozi" | "apple-minimal" | "neon-karaoke" | "editorial-capsule",
  "recommendedReframeMode": "fill" | "blur-bg",
  "styleReason": string,
  "wordCorrections": [{ "index": number, "correctedWord": string }]
}`;

    const stylistRes = await generateAgentJson<StylistAgentOutput>(
      skillStylist,
      stylistPrompt
    );

    onProgress({
      agentId: 'final-qa',
      step: 3,
      totalSteps: 3,
      pct: 85,
      message: 'Agente 3 · Supervisor QA revisando sonido y metadatos…'
    });

    const qaPrompt = `Contexto del proyecto:\n${JSON.stringify(
      baseContext
    )}\nDirector:\n${JSON.stringify(retentionRes.data)}\nDiseñador:\n${JSON.stringify(
      stylistRes.data
    )}\n\nDevuelve un JSON con exactamente estas claves:
{
  "readinessScore": number (0 a 100),
  "recommendedSfxIntensity": "low" | "medium" | "high",
  "qaChecklist": string[],
  "suggestedTitle": string,
  "suggestedDescription": string,
  "suggestedHashtags": string[]
}`;

    const qaRes = await generateAgentJson<FinalQaAgentOutput>(
      skillFinalQa,
      qaPrompt
    );

    onProgress({
      agentId: 'final-qa',
      step: 3,
      totalSteps: 3,
      pct: 100,
      message: 'Los 3 agentes finalizaron su guía profesional.'
    });

    const safeRetention: RetentionAgentOutput = {
      hookScore: Number(retentionRes.data.hookScore) || 75,
      hookDiagnosis: String(retentionRes.data.hookDiagnosis ?? ''),
      suggestedHookLine: String(retentionRes.data.suggestedHookLine ?? ''),
      recommendedPacing: isValidPacing(retentionRes.data.recommendedPacing)
        ? retentionRes.data.recommendedPacing
        : input.currentPacing,
      recommendedDynamicZoom: Boolean(retentionRes.data.recommendedDynamicZoom),
      pacingReason: String(retentionRes.data.pacingReason ?? '')
    };

    const safeStylist: StylistAgentOutput = {
      recommendedPresetId: isValidPreset(stylistRes.data.recommendedPresetId)
        ? stylistRes.data.recommendedPresetId
        : input.currentPresetId,
      recommendedReframeMode: isValidReframe(stylistRes.data.recommendedReframeMode)
        ? stylistRes.data.recommendedReframeMode
        : input.currentReframeMode,
      styleReason: String(stylistRes.data.styleReason ?? ''),
      wordCorrections: Array.isArray(stylistRes.data.wordCorrections)
        ? stylistRes.data.wordCorrections.filter(
            (c) =>
              typeof c?.index === 'number' &&
              typeof c?.correctedWord === 'string' &&
              c.correctedWord.trim().length > 0 &&
              !c.correctedWord.includes(' ')
          )
        : []
    };

    const safeQa: FinalQaAgentOutput = {
      readinessScore: Number(qaRes.data.readinessScore) || 85,
      recommendedSfxIntensity: isValidSfx(qaRes.data.recommendedSfxIntensity)
        ? qaRes.data.recommendedSfxIntensity
        : input.currentSfxIntensity,
      qaChecklist: Array.isArray(qaRes.data.qaChecklist)
        ? qaRes.data.qaChecklist.map(String).slice(0, 5)
        : [],
      suggestedTitle: String(qaRes.data.suggestedTitle || input.projectTitle),
      suggestedDescription: String(qaRes.data.suggestedDescription ?? ''),
      suggestedHashtags: Array.isArray(qaRes.data.suggestedHashtags)
        ? qaRes.data.suggestedHashtags.map(String).slice(0, 8)
        : []
    };

    return {
      source: 'firebase-ai-logic',
      modelUsed: qaRes.modelUsed,
      generatedAt: new Date().toISOString(),
      notice: null,
      retention: safeRetention,
      stylist: safeStylist,
      finalQa: safeQa
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    onProgress({
      agentId: 'final-qa',
      step: 3,
      totalSteps: 3,
      pct: 100,
      message: 'Guía generada con reglas locales de las 3 skills.'
    });
    return buildLocalFallbackReview(
      input,
      `Usando respaldo local de las 3 skills porque Firebase AI Logic aún no respondió (${raw.slice(
        0,
        140
      )}). Activa Gemini Developer API en Firebase Console → AI Logic para respuestas generativas en vivo.`
    );
  }
}

const VALID_GRAPHIC_KINDS = new Set<GraphicCueKind>([
  'stat-counter',
  'keyword-callout',
  'checklist-card',
  'quote-highlight',
  'callout-alert'
]);

const GRAPHIC_LIMITS: Record<
  GraphicIntensity,
  { maxCues: number; minGapSeconds: number }
> = {
  subtle: { maxCues: 4, minGapSeconds: 7.0 },
  dynamic: { maxCues: 8, minGapSeconds: 3.8 },
  viral: { maxCues: 14, minGapSeconds: 2.4 }
};

export interface GenerateAiGraphicsResult {
  cues: ReactiveGraphicCue[];
  source: 'firebase-ai-logic' | 'local-fallback';
  modelUsed: string;
}

export async function generateAiGraphicCues(
  transcript: TranscriptDocument,
  projectTitle: string,
  aspectRatio: AspectRatio,
  intensity: GraphicIntensity
): Promise<GenerateAiGraphicsResult> {
  if (!transcript || transcript.words.length === 0) {
    return { cues: [], source: 'local-fallback', modelUsed: 'local' };
  }

  const totalDuration = Math.max(
    transcript.durationSeconds,
    transcript.words[transcript.words.length - 1].end + 0.5
  );
  const { maxCues, minGapSeconds } = GRAPHIC_LIMITS[intensity];

  if (!ai) {
    return {
      cues: generateLocalGraphicCues(transcript, intensity),
      source: 'local-fallback',
      modelUsed: 'reglas-locales'
    };
  }

  const timelineTokens = transcript.words
    .slice(0, 350)
    .map((w) => `[${w.start.toFixed(2)}s]${w.word}`)
    .join(' ');

  const prompt = `Eres director de motion graphics para videos virales (Reels, TikTok, Shorts y YouTube).
Proyecto: "${projectTitle}"
Formato: ${aspectRatio}
Duración total: ${totalDuration.toFixed(1)} segundos
Máximo de tarjetas gráficas: ${maxCues}

Transcripción con tiempos exactos:
${timelineTokens}

Elige hasta ${maxCues} momentos clave donde un gráfico animado en pantalla refuerce visualmente lo que dice el hablante en ese segundo exacto (cifras, pasos, alertas, conceptos clave o citas).
Devuelve ÚNICAMENTE un JSON válido con esta estructura:
{
  "cues": [
    {
      "kind": "stat-counter" | "keyword-callout" | "checklist-card" | "quote-highlight" | "callout-alert",
      "start": number,
      "duration": number (entre 2.2 y 3.4),
      "badge": string (máximo 14 caracteres en mayúsculas, ej. "DATO REAL", "PASO 1", "¡OJO!"),
      "headline": string (2 a 5 palabras claras en español, máximo 32 caracteres),
      "subtext": string (opcional, máximo 28 caracteres),
      "metricValue": number (opcional, 10 a 100 solo si es stat-counter),
      "accentColor": "amber" | "lavender" | "violet",
      "position": "top" | "upper-center",
      "triggerWord": string
    }
  ]
}`;

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
          maxOutputTokens: 1600
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const parsed = parseJsonBlock<{ cues?: Array<Record<string, unknown>> }>(
        result.response.text()
      );
      const rawCues = Array.isArray(parsed.cues) ? parsed.cues : [];

      const validated: ReactiveGraphicCue[] = [];
      for (let i = 0; i < rawCues.length && validated.length < maxCues; i++) {
        const item = rawCues[i];
        const rawStart = Number(item.start);
        const rawDur = Number(item.duration ?? 2.7);
        if (!Number.isFinite(rawStart) || rawStart < 0 || rawStart >= totalDuration - 0.5) {
          continue;
        }
        const dur = Number.isFinite(rawDur)
          ? Math.max(1.8, Math.min(3.5, rawDur))
          : 2.7;
        const start = Number(rawStart.toFixed(2));
        const end = Number(Math.min(totalDuration, start + dur).toFixed(2));
        if (end - start < 0.8) {
          continue;
        }

        const overlaps = validated.some(
          (existing) =>
            start < existing.end + minGapSeconds &&
            end + minGapSeconds > existing.start
        );
        if (overlaps) {
          continue;
        }

        const kind: GraphicCueKind = VALID_GRAPHIC_KINDS.has(
          item.kind as GraphicCueKind
        )
          ? (item.kind as GraphicCueKind)
          : 'keyword-callout';
        const badge = String(item.badge ?? 'CLAVE')
          .trim()
          .toUpperCase()
          .slice(0, 14);
        const headline = String(item.headline ?? '')
          .trim()
          .slice(0, 34);
        if (!headline) {
          continue;
        }

        const accentRaw = String(item.accentColor ?? 'lavender');
        const accentColor: ReactiveGraphicCue['accentColor'] =
          accentRaw === 'amber' || accentRaw === 'violet'
            ? accentRaw
            : 'lavender';
        const position: GraphicPosition =
          item.position === 'upper-center' ? 'upper-center' : 'top';
        const rawMetric = Number(item.metricValue);

        validated.push({
          id: `ai-gfx-${i}-${Math.round(start * 100)}`,
          kind,
          start,
          end,
          badge: badge || 'CLAVE',
          headline,
          subtext: item.subtext
            ? String(item.subtext).trim().slice(0, 32)
            : undefined,
          metricValue:
            kind === 'stat-counter' && Number.isFinite(rawMetric)
              ? Math.max(10, Math.min(100, Math.round(rawMetric)))
              : undefined,
          accentColor,
          position,
          triggerWord: String(item.triggerWord ?? headline.split(' ')[0] ?? '').slice(
            0,
            24
          )
        });
      }

      if (validated.length > 0) {
        return {
          cues: validated.sort((a, b) => a.start - b.start),
          source: 'firebase-ai-logic',
          modelUsed: modelName
        };
      }
    } catch {
      // try fallback model
    }
  }

  return {
    cues: generateLocalGraphicCues(transcript, intensity),
    source: 'local-fallback',
    modelUsed: 'reglas-locales'
  };
}

const VALID_SCENE_KINDS = new Set<MotionSceneKind>([
  'behind-subject-title',
  'ui-checklist-window',
  'ui-chat-prompt',
  'floating-cards-cascade',
  'before-after-reveal',
  'hand-drawn-arrow-callout',
  'cta-browser-card'
]);

const VALID_SFX_TYPES = new Set<MotionSfxType>([
  'none',
  'whoosh',
  'pop',
  'ding',
  'riser',
  'click'
]);

const MOTION_DENSITY_MAX: Record<MotionDensity, number> = {
  minimal: 4,
  balanced: 7,
  dynamic: 11
};

function sanitizeScenesArray(
  rawList: Array<Record<string, unknown>>,
  totalDuration: number,
  maxScenes: number,
  breathingSeconds: number
): MotionScene[] {
  const safeGap = Math.max(0.8, Math.min(5.0, breathingSeconds));
  const cleaned: MotionScene[] = [];

  const sortedRaw = [...rawList].sort(
    (a, b) => Number(a.start ?? 0) - Number(b.start ?? 0)
  );

  for (let i = 0; i < sortedRaw.length && cleaned.length < maxScenes; i++) {
    const item = sortedRaw[i];
    const startRaw = Number(item.start);
    if (
      !Number.isFinite(startRaw) ||
      startRaw < 0 ||
      startRaw >= totalDuration - 0.8
    ) {
      continue;
    }
    const durRaw = Number(item.duration ?? Number(item.end ?? startRaw + 2.5) - startRaw);
    const dur = Number.isFinite(durRaw)
      ? Math.max(1.5, Math.min(3.5, durRaw))
      : 2.5;
    const start = Number(startRaw.toFixed(2));
    const end = Number(Math.min(totalDuration, start + dur).toFixed(2));
    if (end - start < 1.0) {
      continue;
    }

    const last = cleaned[cleaned.length - 1];
    if (last && start < last.end + safeGap * 0.6) {
      continue;
    }

    let kind: MotionSceneKind = VALID_SCENE_KINDS.has(
      item.kind as MotionSceneKind
    )
      ? (item.kind as MotionSceneKind)
      : 'ui-checklist-window';

    // Never repeat the exact same scene kind consecutively
    if (last && last.kind === kind) {
      kind =
        kind === 'ui-checklist-window'
          ? 'floating-cards-cascade'
          : 'ui-checklist-window';
    }

    const headline = String(item.headline ?? '')
      .trim()
      .slice(0, 34);
    if (!headline) {
      continue;
    }

    const sideRaw = String(item.side ?? 'left');
    const side: MotionScene['side'] =
      kind === 'behind-subject-title' || kind === 'before-after-reveal'
        ? 'full'
        : sideRaw === 'right' || sideRaw === 'full'
          ? sideRaw
          : 'left';

    const sfx: MotionSfxType = VALID_SFX_TYPES.has(item.sfx as MotionSfxType)
      ? (item.sfx as MotionSfxType)
      : 'pop';

    const rawItems = Array.isArray(item.items)
      ? item.items
          .map((x) => String(x).trim().slice(0, 28))
          .filter(Boolean)
          .slice(0, 3)
      : undefined;

    cleaned.push({
      id: `ai-scene-${i + 1}-${Math.round(start * 100)}`,
      kind,
      start,
      end,
      side,
      badge:
        String(item.badge ?? 'CLAVE')
          .trim()
          .toUpperCase()
          .slice(0, 16) || 'CLAVE',
      headline,
      subtext: item.subtext
        ? String(item.subtext).trim().slice(0, 34)
        : undefined,
      items: rawItems && rawItems.length > 0 ? rawItems : undefined,
      pillLabel: item.pillLabel
        ? String(item.pillLabel).trim().slice(0, 30)
        : undefined,
      useSubjectCutout:
        kind === 'behind-subject-title' || Boolean(item.useSubjectCutout),
      sfx,
      triggerPhrase: String(item.triggerPhrase ?? '').slice(0, 28)
    });
  }

  return cleaned;
}

export interface GenerateAiStoryboardResult {
  scenes: MotionScene[];
  source: 'firebase-ai-logic' | 'local-fallback';
  modelUsed: string;
}

export async function generateAiMotionStoryboard(
  transcript: TranscriptDocument,
  projectTitle: string,
  aspectRatio: AspectRatio,
  density: MotionDensity,
  breathingSeconds: number
): Promise<GenerateAiStoryboardResult> {
  if (!transcript || transcript.words.length === 0) {
    return { scenes: [], source: 'local-fallback', modelUsed: 'local' };
  }

  const totalDuration = Math.max(
    transcript.durationSeconds,
    transcript.words[transcript.words.length - 1].end + 0.5
  );
  const maxScenes = MOTION_DENSITY_MAX[density];

  if (!ai) {
    return {
      scenes: generateLocalMotionStoryboard(
        transcript,
        density,
        breathingSeconds
      ),
      source: 'local-fallback',
      modelUsed: 'reglas-locales'
    };
  }

  const timelineTokens = transcript.words
    .slice(0, 380)
    .map((w) => `[${w.start.toFixed(2)}s]${w.word}`)
    .join(' ');

  const prompt = `Eres el director creativo de edición viral estilo AvatarHype.
Proyecto: "${projectTitle}"
Formato: ${aspectRatio}
Duración: ${totalDuration.toFixed(1)}s
Máximo de escenas: ${maxScenes}
Respiración mínima entre escenas: ${breathingSeconds.toFixed(1)}s (MUY IMPORTANTE: deja al menos ${breathingSeconds.toFixed(1)}s sin gráficos entre escenas para que el video respire).

Plantillas disponibles:
- "behind-subject-title": texto gigante detrás de la persona recortada (ideal para los primeros 2s)
- "ui-checklist-window": ventana macOS con 3 ítems que se marcan con check
- "ui-chat-prompt": ventana tipo chat IA respondiendo
- "floating-cards-cascade": 3 tarjetas flotantes en cascada (ideal para listar errores o razones)
- "before-after-reveal": transición de blanco/negro (en bruto) a color (editado)
- "hand-drawn-arrow-callout": flecha curva dibujada a mano + etiqueta flotante
- "cta-browser-card": tarjeta final tipo web/enlace para el cierre

Reglas estrictas:
1. NUNCA repitas el mismo "kind" dos veces seguidas.
2. Alterna "side" entre "left" y "right" para ventanas/tarjetas para no tapar la cara del hablante.
3. Cada escena dura entre 2.0 y 3.2 segundos y responde exactamente a lo que se dice en ese timestamp.

Transcripción con tiempos:
${timelineTokens}

Devuelve ÚNICAMENTE JSON válido:
{
  "scenes": [
    {
      "kind": "behind-subject-title" | "ui-checklist-window" | "ui-chat-prompt" | "floating-cards-cascade" | "before-after-reveal" | "hand-drawn-arrow-callout" | "cta-browser-card",
      "start": number,
      "duration": number,
      "side": "left" | "right" | "full",
      "badge": string (<= 16 chars),
      "headline": string (<= 32 chars en español),
      "subtext": string (opcional <= 32 chars),
      "items": [string, string, string] (para checklist o cards),
      "pillLabel": string (opcional <= 28 chars),
      "useSubjectCutout": boolean,
      "sfx": "none" | "whoosh" | "pop" | "ding" | "riser" | "click",
      "triggerPhrase": string
    }
  ]
}`;

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
          maxOutputTokens: 2000
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const parsed = parseJsonBlock<{ scenes?: Array<Record<string, unknown>> }>(
        result.response.text()
      );
      const valid = sanitizeScenesArray(
        Array.isArray(parsed.scenes) ? parsed.scenes : [],
        totalDuration,
        maxScenes,
        breathingSeconds
      );
      if (valid.length > 0) {
        return {
          scenes: valid,
          source: 'firebase-ai-logic',
          modelUsed: modelName
        };
      }
    } catch {
      // try fallback model
    }
  }

  return {
    scenes: generateLocalMotionStoryboard(transcript, density, breathingSeconds),
    source: 'local-fallback',
    modelUsed: 'reglas-locales'
  };
}

export interface AiProjectSettingsPatch {
  presetId?: SubtitlePresetId;
  cutPacing?: CutPacing;
  reframeMode?: ReframeMode;
  dynamicZoom?: boolean;
  audioEnhance?: AudioEnhancePreset;
  musicVolumePct?: number;
  logoVisibility?: LogoVisibility;
}

export interface AiChatEditResult {
  reply: string;
  brandKitPatch?: Partial<BrandKit>;
  projectSettingsPatch?: AiProjectSettingsPatch;
  scenes: MotionScene[];
  breathingSeconds?: number;
  source: 'firebase-ai-logic' | 'local-fallback';
  modelUsed: string;
}

function isValidHex(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

function isValidAudioEnhance(val: unknown): val is AudioEnhancePreset {
  return val === 'off' || val === 'clean-voice' || val === 'studio-podcast';
}

function isValidLogoVisibility(val: unknown): val is LogoVisibility {
  return val === 'always' || val === 'intro-outro' || val === 'outro-only';
}

function applyLocalChatFallback(
  instruction: string,
  brandKit: BrandKit,
  storyboard: MotionStoryboardConfig
): AiChatEditResult {
  const q = instruction.toLowerCase();
  const brandKitPatch: Partial<BrandKit> = {};
  const projectSettingsPatch: AiProjectSettingsPatch = {};
  let scenes = [...storyboard.scenes];
  let breathingSeconds = storyboard.breathingSeconds;
  const changes: string[] = [];

  if (/mas grande|más grande|agranda|texto grande/.test(q)) {
    brandKitPatch.textScale = Math.min(1.35, Number((brandKit.textScale + 0.15).toFixed(2)));
    changes.push('textos ampliados');
  } else if (/mas chico|más chico|pequeno|pequeño/.test(q)) {
    brandKitPatch.textScale = Math.max(0.8, Number((brandKit.textScale - 0.15).toFixed(2)));
    changes.push('textos más compactos');
  }

  if (/rosa|magenta|fucsia|pink/.test(q)) {
    brandKitPatch.stageBgColor = '#7E1946';
    brandKitPatch.accentColor = '#FF4D8D';
    changes.push('paleta magenta aplicada');
  } else if (/azul|blue|indigo|corporativ/.test(q)) {
    brandKitPatch.stageBgColor = '#1E1B4B';
    brandKitPatch.accentColor = '#6366F1';
    changes.push('paleta azul corporativa aplicada');
  } else if (/verde|menta|green/.test(q)) {
    brandKitPatch.stageBgColor = '#0F2922';
    brandKitPatch.accentColor = '#34D399';
    changes.push('paleta verde menta aplicada');
  } else if (/dorado|amarillo|gold/.test(q)) {
    brandKitPatch.secondaryColor = '#FACC15';
    changes.push('acento ámbar dorado');
  }

  if (/sin cuadricula|sin cuadrícula|quitar cuadricula|quitar cuadrícula/.test(q)) {
    brandKitPatch.showGrid = false;
    changes.push('cuadrícula desactivada');
  } else if (/con cuadricula|con cuadrícula|poner cuadricula/.test(q)) {
    brandKitPatch.showGrid = true;
    changes.push('cuadrícula activada');
  }

  if (/minimalista|apple|limpio/.test(q)) {
    projectSettingsPatch.presetId = 'apple-minimal';
    changes.push('subtítulos minimalistas');
  } else if (/hormozi|viral/.test(q)) {
    projectSettingsPatch.presetId = 'hormozi';
    changes.push('subtítulos Impacto Viral');
  } else if (/neon|neón|karaoke/.test(q)) {
    projectSettingsPatch.presetId = 'neon-karaoke';
    changes.push('subtítulos Karaoke Neón');
  } else if (/capsula|cápsula|editorial/.test(q)) {
    projectSettingsPatch.presetId = 'editorial-capsule';
    changes.push('subtítulos Cápsula Editorial');
  }

  if (/baja.*musica|baja.*música|musica suave|música suave/.test(q)) {
    projectSettingsPatch.musicVolumePct = 10;
    changes.push('música al 10%');
  } else if (/sube.*musica|sube.*música|mas musica|más música/.test(q)) {
    projectSettingsPatch.musicVolumePct = 28;
    changes.push('música al 28%');
  }

  if (/rapido|rápido|dinamico|dinámico/.test(q)) {
    projectSettingsPatch.cutPacing = 'fast';
    projectSettingsPatch.dynamicZoom = true;
    changes.push('ritmo rápido con zoom');
  } else if (/suave|tranquilo|pausado/.test(q)) {
    projectSettingsPatch.cutPacing = 'smooth';
    changes.push('ritmo suave');
  }

  if (/respirar|menos graficos|menos gráficos|mas limpio|más limpio/.test(q)) {
    breathingSeconds = Math.min(4.2, storyboard.breathingSeconds + 1.0);
    scenes = scenes.filter((_, idx) => idx % 2 === 0);
    changes.push('más espacio para respirar entre escenas');
  }

  return {
    reply:
      changes.length > 0
        ? `Listo: ${changes.join(', ')}.`
        : 'Ajuste aplicado en el proyecto y escenas.',
    brandKitPatch,
    projectSettingsPatch,
    scenes,
    breathingSeconds,
    source: 'local-fallback',
    modelUsed: 'reglas-locales'
  };
}

export async function applyAiChatEditToStoryboard(
  userInstruction: string,
  brandKit: BrandKit,
  storyboard: MotionStoryboardConfig,
  transcript: TranscriptDocument | null,
  projectTitle: string,
  aspectRatio: AspectRatio
): Promise<AiChatEditResult> {
  const trimmed = userInstruction.trim();
  if (!trimmed) {
    return {
      reply: 'Escribe qué quieres cambiar (ej. "texto más grande" o "colores azul eléctrico").',
      scenes: storyboard.scenes,
      source: 'local-fallback',
      modelUsed: 'local'
    };
  }

  if (!ai) {
    return applyLocalChatFallback(trimmed, brandKit, storyboard);
  }

  const totalDuration = Math.max(
    10,
    transcript?.durationSeconds ??
      (storyboard.scenes[storyboard.scenes.length - 1]?.end ?? 25)
  );

  const prompt = `Eres el director creativo integral de FWS Editor. El usuario pide este cambio sobre su video "${projectTitle}" (${aspectRatio}, ${totalDuration.toFixed(1)}s):
"${trimmed}"

Estado actual del Kit de Marca:
${JSON.stringify(brandKit)}

Escenas actuales:
${JSON.stringify(storyboard.scenes)}

Palabras clave de la transcripción:
${(transcript?.words ?? []).slice(0, 160).map((w) => `[${w.start.toFixed(1)}s]${w.word}`).join(' ')}

Devuelve ÚNICAMENTE un JSON válido aplicando la petición del usuario (incluye solo las claves que corresponda cambiar):
{
  "reply": string (respuesta corta y amable en español explicando exactamente qué cambiaste),
  "brandKitPatch": {
    "stageBgColor": "#RRGGBB",
    "accentColor": "#RRGGBB",
    "secondaryColor": "#RRGGBB",
    "cardBgColor": "#RRGGBB",
    "cardTextColor": "#RRGGBB",
    "textScale": number (0.8 a 1.35),
    "showGrid": boolean
  },
  "projectSettingsPatch": {
    "presetId": "hormozi" | "apple-minimal" | "neon-karaoke" | "editorial-capsule",
    "cutPacing": "smooth" | "viral" | "fast",
    "reframeMode": "fill" | "blur-bg",
    "dynamicZoom": boolean,
    "audioEnhance": "off" | "clean-voice" | "studio-podcast",
    "musicVolumePct": number (2 a 60),
    "logoVisibility": "always" | "intro-outro" | "outro-only"
  },
  "breathingSeconds": number (1.0 a 4.5),
  "scenes": [ ...lista actualizada de MotionScene con kind, start, end, side, badge, headline, subtext, items, pillLabel, useSubjectCutout, sfx, triggerPhrase... ]
}`;

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.35,
          maxOutputTokens: 2400
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const parsed = parseJsonBlock<{
        reply?: string;
        brandKitPatch?: Record<string, unknown>;
        projectSettingsPatch?: Record<string, unknown>;
        breathingSeconds?: number;
        scenes?: Array<Record<string, unknown>>;
      }>(result.response.text());

      const rawPatch = parsed.brandKitPatch ?? {};
      const safePatch: Partial<BrandKit> = {};
      if (isValidHex(rawPatch.stageBgColor)) safePatch.stageBgColor = rawPatch.stageBgColor;
      if (isValidHex(rawPatch.accentColor)) safePatch.accentColor = rawPatch.accentColor;
      if (isValidHex(rawPatch.secondaryColor)) safePatch.secondaryColor = rawPatch.secondaryColor;
      if (isValidHex(rawPatch.cardBgColor)) safePatch.cardBgColor = rawPatch.cardBgColor;
      if (isValidHex(rawPatch.cardTextColor)) safePatch.cardTextColor = rawPatch.cardTextColor;
      if (typeof rawPatch.textScale === 'number' && Number.isFinite(rawPatch.textScale)) {
        safePatch.textScale = Math.max(0.8, Math.min(1.35, rawPatch.textScale));
      }
      if (typeof rawPatch.showGrid === 'boolean') {
        safePatch.showGrid = rawPatch.showGrid;
      }

      const rawSettings = parsed.projectSettingsPatch ?? {};
      const safeSettings: AiProjectSettingsPatch = {};
      if (isValidPreset(rawSettings.presetId)) safeSettings.presetId = rawSettings.presetId;
      if (isValidPacing(rawSettings.cutPacing)) safeSettings.cutPacing = rawSettings.cutPacing;
      if (isValidReframe(rawSettings.reframeMode)) safeSettings.reframeMode = rawSettings.reframeMode;
      if (typeof rawSettings.dynamicZoom === 'boolean') safeSettings.dynamicZoom = rawSettings.dynamicZoom;
      if (isValidAudioEnhance(rawSettings.audioEnhance)) safeSettings.audioEnhance = rawSettings.audioEnhance;
      if (typeof rawSettings.musicVolumePct === 'number' && Number.isFinite(rawSettings.musicVolumePct)) {
        safeSettings.musicVolumePct = Math.max(2, Math.min(60, Math.round(rawSettings.musicVolumePct)));
      }
      if (isValidLogoVisibility(rawSettings.logoVisibility)) {
        safeSettings.logoVisibility = rawSettings.logoVisibility;
      }

      const nextBreath =
        typeof parsed.breathingSeconds === 'number' &&
        Number.isFinite(parsed.breathingSeconds)
          ? Math.max(1.0, Math.min(4.5, parsed.breathingSeconds))
          : storyboard.breathingSeconds;

      const nextScenes =
        Array.isArray(parsed.scenes) && parsed.scenes.length > 0
          ? sanitizeScenesArray(parsed.scenes, totalDuration, 12, nextBreath)
          : storyboard.scenes;

      return {
        reply: String(parsed.reply || 'Cambios aplicados en tu video.'),
        brandKitPatch: safePatch,
        projectSettingsPatch: safeSettings,
        scenes: nextScenes.length > 0 ? nextScenes : storyboard.scenes,
        breathingSeconds: nextBreath,
        source: 'firebase-ai-logic',
        modelUsed: modelName
      };
    } catch {
      // try fallback model
    }
  }

  return applyLocalChatFallback(trimmed, brandKit, storyboard);
}

export async function fixTranscriptSpellingWithAi(
  transcript: TranscriptDocument,
  projectTitle: string,
  brandName?: string
): Promise<{
  transcript: TranscriptDocument;
  fixedCount: number;
  source: 'firebase-ai-logic' | 'local-fallback';
}> {
  if (!transcript || transcript.words.length === 0) {
    return { transcript, fixedCount: 0, source: 'local-fallback' };
  }

  const localClean = (): {
    transcript: TranscriptDocument;
    fixedCount: number;
    source: 'local-fallback';
  } => {
    let fixedCount = 0;
    const words = transcript.words.map((w, idx) => {
      let nextWord = w.word.trim();
      if (idx === 0 && nextWord.length > 0) {
        nextWord = nextWord[0].toUpperCase() + nextWord.slice(1);
      }
      if (nextWord !== w.word) {
        fixedCount++;
      }
      return { ...w, word: nextWord };
    });
    return {
      transcript: { ...transcript, words },
      fixedCount,
      source: 'local-fallback'
    };
  };

  if (!ai) {
    return localClean();
  }

  const indexed = transcript.words
    .slice(0, 340)
    .map((w, i) => `${i}:${w.word}`)
    .join(' ');

  const prompt = `Corrige ortografía, tildes, signos de puntuación y nombres propios en esta transcripción en español (sin inventar palabras nuevas ni juntar dos índices en uno).
Proyecto: "${projectTitle}"
${brandName ? `Marca / Cliente: "${brandName}"` : ''}

Palabras indexadas:
${indexed}

Devuelve ÚNICAMENTE JSON válido:
{
  "corrections": [
    { "index": number, "word": string }
  ]
}`;

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.15,
          maxOutputTokens: 1600
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const parsed = parseJsonBlock<{
        corrections?: Array<{ index?: number; word?: string }>;
      }>(result.response.text());

      const list = Array.isArray(parsed.corrections) ? parsed.corrections : [];
      const nextWords = [...transcript.words];
      let fixedCount = 0;

      for (const item of list) {
        if (
          typeof item.index === 'number' &&
          item.index >= 0 &&
          item.index < nextWords.length &&
          typeof item.word === 'string'
        ) {
          const cleanToken = item.word.trim().split(/\s+/)[0];
          if (cleanToken && cleanToken !== nextWords[item.index].word) {
            nextWords[item.index] = {
              ...nextWords[item.index],
              word: cleanToken
            };
            fixedCount++;
          }
        }
      }

      return {
        transcript: { ...transcript, words: nextWords },
        fixedCount,
        source: 'firebase-ai-logic'
      };
    } catch {
      // try fallback
    }
  }

  return localClean();
}

export interface AnalyzeScriptViralCardsResult {
  plan: ViralCardsPlan;
  source: 'firebase-ai-logic' | 'local-fallback';
  modelUsed: string;
}

export async function analyzeScriptToViralCards(
  transcript: TranscriptDocument | null,
  projectTitle: string,
  presetStyle: ViralCardPresetStyle,
  aspectRatio: AspectRatio,
  subjectHint: 'center' | 'left' | 'right' = 'center'
): Promise<AnalyzeScriptViralCardsResult> {
  if (!transcript || transcript.words.length === 0) {
    return {
      plan: generateLocalViralCardsPlan(null, presetStyle, projectTitle),
      source: 'local-fallback',
      modelUsed: 'reglas-locales'
    };
  }

  if (!ai) {
    return {
      plan: generateLocalViralCardsPlan(transcript, presetStyle, projectTitle),
      source: 'local-fallback',
      modelUsed: 'reglas-locales'
    };
  }

  const timelineTokens: string[] = [];
  for (let i = 0; i < transcript.words.length; i++) {
    const w = transcript.words[i];
    if (i % 4 === 0) {
      timelineTokens.push(`[${w.start.toFixed(1)}s] ${w.word}`);
    } else {
      timelineTokens.push(w.word);
    }
  }

  const prompt = `Eres un director de Motion Graphics editorial para Reels/Shorts/YouTube.
Analiza este guion con timestamps y devuelve EXCLUSIVAMENTE un objeto JSON válido con tarjetas virales sincronizadas al habla.
Proyecto: "${projectTitle}" | Formato: ${aspectRatio} | Duración: ${transcript.durationSeconds.toFixed(1)}s | Preset obligatorio: "${presetStyle}" | Ubicación habitual del hablante: "${subjectHint}".

GUION CON TIMESTAMPS:
${timelineTokens.slice(0, 380).join(' ')}

REGLAS ESTRICTAS DEL CONTRATO JSON (NUNCA rompas estos límites de caracteres para evitar desbordes en 9:16):
1. "preset_style": "${presetStyle}"
2. "cards": array de 3 a 7 tarjetas sin solapamiento, eligiendo entre estas 5 plantillas exactas:
   - "metric_hero": { "eyebrow" (<= ${VIRAL_CARD_CHAR_LIMITS.metric_hero.eyebrow} chars), "value" (number), "prefix" (<= ${VIRAL_CARD_CHAR_LIMITS.metric_hero.prefix} chars), "suffix" (<= ${VIRAL_CARD_CHAR_LIMITS.metric_hero.suffix} chars), "caption" (<= ${VIRAL_CARD_CHAR_LIMITS.metric_hero.caption} chars) }
   - "trend_chart": { "title" (<= ${VIRAL_CARD_CHAR_LIMITS.trend_chart.title} chars), "points" (3 a 6 números), "labels" (misma cantidad de textos cortos <= ${VIRAL_CARD_CHAR_LIMITS.trend_chart.maxLabelChars} chars), "highlight_value" (<= ${VIRAL_CARD_CHAR_LIMITS.trend_chart.highlight_value} chars) }
   - "vs_split": { "left_label" (<= ${VIRAL_CARD_CHAR_LIMITS.vs_split.left_label}), "left_sub" (<= ${VIRAL_CARD_CHAR_LIMITS.vs_split.left_sub}), "right_label" (<= ${VIRAL_CARD_CHAR_LIMITS.vs_split.right_label}), "right_sub" (<= ${VIRAL_CARD_CHAR_LIMITS.vs_split.right_sub}), "winner": "left" | "right" }
   - "step_list": { "title" (<= ${VIRAL_CARD_CHAR_LIMITS.step_list.title}), "items": [{ "text" (<= ${VIRAL_CARD_CHAR_LIMITS.step_list.itemText}), "at_offset" (number >= 0.1) }] (2 a 4 ítems) }
   - "quote_callout": { "tag" (<= ${VIRAL_CARD_CHAR_LIMITS.quote_callout.tag}), "headline" (<= ${VIRAL_CARD_CHAR_LIMITS.quote_callout.headline}), "body" (<= ${VIRAL_CARD_CHAR_LIMITS.quote_callout.body}) }
3. Cada tarjeta debe tener:
   - "id": "card_01", "card_02", etc.
   - "template": una de las 5 plantillas
   - "start_sec": número (segundo exacto de la transcripción)
   - "duration_sec": número entre 2.4 y 4.5
   - "position": "left" | "right" | "center-back". Usa "center-back" para comparativas ("vs_split") o momentos clave para que queden DETRÁS del hablante; alterna "left" y "right" en el lado libre opuesto al sujeto.

Devuelve ÚNICAMENTE el JSON final sin explicaciones ni markdown.`;

  const candidateModels =
    DEFAULT_AI_MODEL === FALLBACK_AI_MODEL
      ? [DEFAULT_AI_MODEL]
      : [DEFAULT_AI_MODEL, FALLBACK_AI_MODEL];

  for (const modelName of candidateModels) {
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        systemInstruction:
          'Responde ÚNICAMENTE con un objeto JSON válido que cumpla exactamente el esquema { "preset_style": string, "cards": [...] } y todos los límites máximos de caracteres.',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
          maxOutputTokens: 2200
        }
      });
      const result = await generateContentWithTimeout(model, prompt);
      const parsed = parseJsonBlock<unknown>(result.response.text());
      const plan = sanitizeViralCardsPlan(
        parsed,
        presetStyle,
        transcript.durationSeconds
      );
      if (plan.cards.length > 0) {
        return {
          plan,
          source: 'firebase-ai-logic',
          modelUsed: modelName
        };
      }
    } catch {
      // try fallback model
    }
  }

  return {
    plan: generateLocalViralCardsPlan(transcript, presetStyle, projectTitle),
    source: 'local-fallback',
    modelUsed: 'reglas-locales'
  };
}
