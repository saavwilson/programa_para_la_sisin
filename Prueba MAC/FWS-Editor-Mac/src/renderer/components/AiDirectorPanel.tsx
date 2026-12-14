import { useState, type FC } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Palette,
  Scissors,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { DEFAULT_SUBTITLE_PRESETS } from '@engine/presets/default-presets';
import type {
  AiEditorialReview,
  AiReviewProgressEvent
} from '@shared/types';
import { firebaseProjectId } from '../services/firebase';
import { runThreeAgentsEditorialReview, type RunAgentsInput } from '../services/ai-agents';

interface AiDirectorPanelProps {
  reviewInput: RunAgentsInput;
  skillsInstalled: boolean;
  onInstallSkillsClick: () => void;
  onApplyReview: (review: AiEditorialReview) => Promise<void>;
}

export const AiDirectorPanel: FC<AiDirectorPanelProps> = ({
  reviewInput,
  skillsInstalled,
  onInstallSkillsClick,
  onApplyReview
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [progress, setProgress] = useState<AiReviewProgressEvent | null>(null);
  const [review, setReview] = useState<AiEditorialReview | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [appliedOk, setAppliedOk] = useState(false);

  const handleRunAgents = async () => {
    setErrorMessage(null);
    setAppliedOk(false);
    setIsRunning(true);
    try {
      const result = await runThreeAgentsEditorialReview(reviewInput, setProgress);
      setReview(result);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('AI_SKILLS_NOT_INSTALLED')) {
        setErrorMessage(
          'Primero instala la 5ª tarjeta "Guía IA · 3 Agentes y Skills" para activar al equipo editorial.'
        );
      } else if (raw.includes('GOOGLE_AUTH_REQUIRED')) {
        setErrorMessage('Necesitas tener una sesión activa con Google.');
      } else {
        setErrorMessage(raw);
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleApplyAll = async () => {
    if (!review) {
      return;
    }
    setIsApplying(true);
    try {
      await onApplyReview(review);
      setAppliedOk(true);
    } finally {
      setIsApplying(false);
    }
  };

  const handleCopyMetadata = async () => {
    if (!review) {
      return;
    }
    const text = [
      review.finalQa.suggestedTitle,
      '',
      review.finalQa.suggestedDescription,
      '',
      review.finalQa.suggestedHashtags.join(' ')
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 2200);
  };

  const presetLabel = review
    ? DEFAULT_SUBTITLE_PRESETS.find(
        (p) => p.id === review.stylist.recommendedPresetId
      )?.name ?? review.stylist.recommendedPresetId
    : '';

  const aiConsoleUrl = firebaseProjectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(
        firebaseProjectId
      )}/genai`
    : 'https://console.firebase.google.com';

  return (
    <div className="flex flex-col gap-4">
      {!skillsInstalled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-lavender/35 bg-canvas p-4 text-xs">
          <span className="text-text-secondary">
            Falta instalar el paquete de <strong className="text-text-primary">3 Skills y Agentes IA</strong>.
          </span>
          <button
            type="button"
            onClick={onInstallSkillsClick}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-violet px-3.5 py-2 font-semibold text-white hover:bg-brand-indigo"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Instalar Skills ahora
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas/80 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-violet/25 text-brand-lavender">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-text-primary">
              Equipo de 3 Agentes Profesionales
            </p>
            <p className="text-xs text-text-secondary">
              Ritmo y Retención · Estilo y Subtítulos · Pulido Final (QA)
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isRunning || !skillsInstalled}
          onClick={() => void handleRunAgents()}
          className="inline-flex items-center gap-2 rounded-2xl bg-brand-violet px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {isRunning
            ? 'Analizando con los 3 agentes…'
            : review
              ? 'Volver a analizar'
              : 'Guiar edición profesional'}
        </button>
      </div>

      {isRunning && progress && (
        <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-canvas p-4">
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-brand-lavender transition-all duration-200"
              style={{ width: `${Math.max(10, progress.pct)}%` }}
            />
          </div>
          <p className="text-xs text-brand-lavender">
            Paso {progress.step}/{progress.totalSteps}: {progress.message}
          </p>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-amber-400/60 bg-amber-50 p-4 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {review && (
        <div className="flex flex-col gap-4">
          {review.notice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-lavender/30 bg-canvas/85 px-4 py-3 text-xs text-text-secondary">
              <span className="max-w-[54ch]">{review.notice}</span>
              <button
                type="button"
                onClick={() => void window.lumacut?.openExternalUrl(aiConsoleUrl)}
                className="inline-flex items-center gap-1 font-semibold text-brand-lavender hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Activar Firebase AI Logic
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {/* Agente 1 */}
            <article className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-lavender">
                  <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                  1. Ritmo y Retención
                </span>
                <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-text-primary">
                  {review.retention.hookScore}/100
                </span>
              </div>
              <p className="text-xs leading-relaxed text-text-secondary">
                {review.retention.hookDiagnosis}
              </p>
              <div className="rounded-xl border border-border-subtle bg-surface p-2.5 text-[11px]">
                <span className="text-text-secondary">Gancho sugerido: </span>
                <strong className="text-text-primary">
                  {review.retention.suggestedHookLine}
                </strong>
              </div>
              <p className="text-[11px] text-brand-lavender">
                Ritmo: <strong>{review.retention.recommendedPacing}</strong> · Zoom
                dinámico: <strong>{review.retention.recommendedDynamicZoom ? 'Sí' : 'No'}</strong>
              </p>
            </article>

            {/* Agente 2 */}
            <article className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-lavender">
                  <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                  2. Estilo y Subtítulos
                </span>
              </div>
              <p className="text-xs leading-relaxed text-text-secondary">
                {review.stylist.styleReason}
              </p>
              <div className="rounded-xl border border-border-subtle bg-surface p-2.5 text-[11px] text-text-secondary">
                <div>
                  Preset: <strong className="text-text-primary">{presetLabel}</strong>
                </div>
                <div>
                  Reencuadre:{' '}
                  <strong className="text-text-primary">
                    {review.stylist.recommendedReframeMode === 'fill'
                      ? 'Rellenar pantalla'
                      : 'Fondo difuminado'}
                  </strong>
                </div>
                <div>
                  Correcciones de texto:{' '}
                  <strong className="text-text-primary">
                    {review.stylist.wordCorrections.length}
                  </strong>
                </div>
              </div>
            </article>

            {/* Agente 3 */}
            <article className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-lavender">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  3. Supervisor QA
                </span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  {review.finalQa.readinessScore}/100
                </span>
              </div>
              <ul className="flex flex-col gap-1 text-[11px] leading-relaxed text-text-secondary">
                {review.finalQa.qaChecklist.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
              <p className="text-[11px] text-brand-lavender">
                SFX recomendado: <strong>{review.finalQa.recommendedSfxIntensity}</strong>
              </p>
            </article>
          </div>

          {/* Copy para publicar */}
          <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-canvas/85 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-text-primary">
                Listo para publicar
              </span>
              <button
                type="button"
                onClick={() => void handleCopyMetadata()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-brand-lavender hover:border-brand-lavender/50"
              >
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                {copiedText ? '¡Copiado!' : 'Copiar título y hashtags'}
              </button>
            </div>
            <p className="font-semibold text-text-primary">
              {review.finalQa.suggestedTitle}
            </p>
            <p className="text-text-secondary">{review.finalQa.suggestedDescription}</p>
            <p className="text-brand-lavender">
              {review.finalQa.suggestedHashtags.join(' ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
            <span className="text-[11px] text-text-secondary">
              Motor: {review.modelUsed}
            </span>

            {appliedOk ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-amber px-4 py-2 text-xs font-bold text-[#1B1528]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Guía profesional aplicada
              </span>
            ) : (
              <button
                type="button"
                disabled={isApplying}
                onClick={() => void handleApplyAll()}
                className="inline-flex items-center gap-2 rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {isApplying ? 'Aplicando…' : 'Aplicar guía profesional (1 clic)'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
