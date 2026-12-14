import type { FC } from 'react';
import { Check } from 'lucide-react';
import type { SubtitlePreset } from '@engine/types';

interface SubtitlePresetCardProps {
  preset: SubtitlePreset;
  selected: boolean;
  onSelect: (presetId: SubtitlePreset['id']) => void;
}

export const SubtitlePresetCard: FC<SubtitlePresetCardProps> = ({
  preset,
  selected,
  onSelect
}) => {
  return (
    <button
      type="button"
      onClick={() => onSelect(preset.id)}
      aria-pressed={selected}
      className={`group relative flex w-full flex-col gap-3 rounded-2xl border p-4 text-left transition-all duration-200 ${
        selected
          ? 'border-brand-violet bg-surface-elevated shadow-md shadow-brand-violet/10'
          : 'border-border-subtle bg-surface hover:border-brand-violet/45 hover:bg-surface-elevated/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-text-primary">{preset.name}</p>
          <p className="text-xs text-text-secondary">{preset.subtitle}</p>
        </div>
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
            selected
              ? 'border-brand-violet bg-brand-violet text-white'
              : 'border-border-subtle bg-canvas text-transparent'
          }`}
          aria-hidden="true"
        >
          <Check className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="fws-dark-stage flex min-h-[68px] items-center justify-center rounded-xl border px-3 py-3">
        <PresetSampleText preset={preset} />
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        {preset.description}
      </p>
    </button>
  );
};

interface PresetSampleTextProps {
  preset: SubtitlePreset;
}

const PresetSampleText: FC<PresetSampleTextProps> = ({ preset }) => {
  const words = preset.sampleWords;

  if (preset.id === 'editorial-capsule') {
    return (
      <span className="luma-editorial-capsule inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold tracking-tight">
        {words.map((word, idx) => (
          <span
            key={`${word}-${idx}`}
            style={{
              color:
                idx === preset.activeSampleIndex
                  ? preset.activeWordColor
                  : preset.textColor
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
      className={`inline-flex flex-wrap items-center justify-center gap-1.5 text-center leading-tight ${
        preset.uppercase ? 'uppercase tracking-wide' : 'tracking-tight'
      } ${preset.id === 'neon-karaoke' ? 'luma-neon-glow' : ''}`}
      style={{
        fontWeight: preset.fontWeight,
        fontSize: preset.id === 'hormozi' ? '1.05rem' : '0.95rem'
      }}
    >
      {words.map((word, idx) => {
        const isActive = idx === preset.activeSampleIndex;
        return (
          <span
            key={`${word}-${idx}`}
            className={isActive && preset.animation === 'pop' ? 'luma-word-pop' : undefined}
            style={{
              color: isActive ? preset.activeWordColor : preset.textColor,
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
