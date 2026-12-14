import type { FC } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckSquare,
  Quote,
  Sparkles
} from 'lucide-react';
import type {
  AspectRatio,
  ReactiveGraphicCue,
  ReactiveGraphicsConfig
} from '@engine/types';

interface ReactiveGraphicsOverlayProps {
  aspectRatio: AspectRatio;
  reactiveGraphics: ReactiveGraphicsConfig;
  currentTime: number;
  isVoiceActive: boolean;
}

function getKindIcon(kind: ReactiveGraphicCue['kind']) {
  switch (kind) {
    case 'stat-counter':
      return BarChart3;
    case 'checklist-card':
      return CheckSquare;
    case 'quote-highlight':
      return Quote;
    case 'callout-alert':
      return AlertTriangle;
    default:
      return Sparkles;
  }
}

export const ReactiveGraphicsOverlay: FC<ReactiveGraphicsOverlayProps> = ({
  aspectRatio,
  reactiveGraphics,
  currentTime,
  isVoiceActive
}) => {
  if (!reactiveGraphics.enabled) {
    return null;
  }

  const isVertical = aspectRatio === '9:16';
  const activeCue = reactiveGraphics.cues.find(
    (cue) => currentTime >= cue.start && currentTime <= cue.end
  );

  // Deterministic 5-bar pulse heights modulated by currentTime when voice is active
  const waveSeed = Math.floor(currentTime * 6);
  const waveHeights = isVoiceActive
    ? [0, 1, 2, 3, 4].map((idx) => {
        const phase = (waveSeed + idx * 3) % 5;
        return [8, 16, 22, 14, 10][phase];
      })
    : [5, 7, 9, 7, 5];

  const Icon = activeCue ? getKindIcon(activeCue.kind) : Sparkles;

  const borderClass =
    activeCue?.accentColor === 'amber'
      ? 'border-accent-amber/80'
      : activeCue?.accentColor === 'violet'
        ? 'border-brand-violet/80'
        : 'border-brand-lavender/75';

  const stripClass =
    activeCue?.accentColor === 'amber'
      ? 'bg-accent-amber'
      : activeCue?.accentColor === 'violet'
        ? 'bg-brand-violet'
        : 'bg-brand-lavender';

  const badgeTextClass =
    activeCue?.accentColor === 'amber'
      ? 'text-accent-amber'
      : 'text-brand-lavender';

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {/* Voice-reactive waveform indicator in top-right corner */}
      {reactiveGraphics.showVoiceWave && (
        <div
          aria-hidden="true"
          className={`absolute right-3 flex items-center gap-1 rounded-full border border-border-subtle/80 bg-surface/80 px-2 py-1 backdrop-blur-md ${
            isVertical ? 'top-3' : 'top-2.5'
          }`}
        >
          {waveHeights.map((h, idx) => (
            <span
              key={idx}
              className={`luma-wave-bar w-1 rounded-full ${
                idx === 2 && isVoiceActive
                  ? 'bg-accent-amber'
                  : isVoiceActive
                    ? 'bg-brand-lavender'
                    : 'bg-text-secondary/45'
              }`}
              style={{
                height: `${Math.max(4, Math.round(h * 0.75))}px`,
                opacity: isVoiceActive ? 1 : 0.55
              }}
            />
          ))}
        </div>
      )}

      {/* Active speech-reactive graphic card in top safe area */}
      {activeCue && (
        <div
          key={activeCue.id}
          className={`luma-graphic-in absolute left-1/2 w-[84%] max-w-[330px] -translate-x-1/2 ${
            activeCue.position === 'upper-center'
              ? isVertical
                ? 'top-[14%]'
                : 'top-[12%]'
              : isVertical
                ? 'top-[8%]'
                : 'top-[6%]'
          }`}
        >
          <div
            className={`relative flex items-start gap-2.5 overflow-hidden rounded-2xl border bg-surface/88 px-3.5 py-2.5 shadow-xl shadow-canvas/70 backdrop-blur-md ${borderClass}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 w-1 shrink-0 self-stretch rounded-full ${stripClass}`}
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Icon className={`h-3 w-3 shrink-0 ${badgeTextClass}`} aria-hidden="true" />
                <span
                  className={`text-[9px] font-bold tracking-wider uppercase ${badgeTextClass}`}
                >
                  {activeCue.badge}
                </span>
              </div>

              <p className="mt-0.5 truncate text-xs font-bold text-text-primary sm:text-sm">
                {activeCue.headline}
              </p>

              {activeCue.kind === 'stat-counter' &&
              typeof activeCue.metricValue === 'number' ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border-subtle">
                    <div
                      className="h-full rounded-full bg-accent-amber transition-all duration-300"
                      style={{
                        width: `${Math.max(8, Math.min(100, activeCue.metricValue))}%`
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-bold tabular-nums text-accent-amber">
                    {Math.round(activeCue.metricValue)}%
                  </span>
                </div>
              ) : (
                activeCue.subtext && (
                  <p className="mt-0.5 truncate text-[10px] text-text-secondary">
                    {activeCue.subtext}
                  </p>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
