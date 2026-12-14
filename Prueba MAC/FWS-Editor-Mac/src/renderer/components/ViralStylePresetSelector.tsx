import type { FC } from 'react';
import { Check } from 'lucide-react';
import { VIRAL_STYLE_PRESET_METADATA } from '@engine/motion/viral-cards-generator';
import type { ViralCardPresetStyle } from '@engine/types';

interface ViralStylePresetSelectorProps {
  value: ViralCardPresetStyle;
  onChange: (next: ViralCardPresetStyle) => void;
  compact?: boolean;
}

export const ViralStylePresetSelector: FC<ViralStylePresetSelectorProps> = ({
  value,
  onChange,
  compact = false
}) => {
  return (
    <div
      role="group"
      aria-label="Estilo de Edición para tarjetas virales"
      className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'}
    >
      {VIRAL_STYLE_PRESET_METADATA.map((preset) => {
        const isActive = value === preset.id;
        const isTactile = preset.id === 'tactile-paper';
        const isEditorial = preset.id === 'editorial-vox';
        const isMinimal = preset.id === 'minimal-pro';

        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.id)}
            aria-pressed={isActive}
            className={`group flex flex-col gap-2 rounded-2xl border p-3 text-left transition-all ${
              isActive
                ? 'border-brand-violet bg-surface-elevated ring-2 ring-brand-violet/25 shadow-sm'
                : 'border-border-subtle bg-canvas hover:border-brand-violet/45'
            }`}
          >
            {/* Mini vista previa fiel al diseño de cards-engine.html */}
            <div
              className={`relative overflow-hidden px-3 ${compact ? 'py-2' : 'py-2.5'}`}
              style={{
                background: preset.cardBg,
                border: `1.5px solid ${preset.borderColor}`,
                borderRadius: isEditorial
                  ? '6px'
                  : isTactile
                    ? '6px'
                    : isMinimal
                      ? '20px'
                      : '14px',
                boxShadow: isEditorial ? '4px 4px 0px #581C87' : '0 8px 18px rgba(13,11,20,0.22)'
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[9px] font-extrabold tracking-widest uppercase"
                  style={{ color: preset.accentPop }}
                >
                  {preset.badgeText}
                </span>
                {isActive && (
                  <span
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ background: preset.accentColor }}
                  >
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                )}
              </div>

              <div
                className={`mt-1 font-extrabold leading-none ${compact ? 'text-base' : 'text-xl'}`}
                style={{
                  color: preset.textPrimary,
                  fontFamily:
                    preset.fontStyle === 'serif'
                      ? 'Georgia, serif'
                      : preset.fontStyle === 'mono'
                        ? 'Consolas, monospace'
                        : 'inherit'
                }}
              >
                +85%
              </div>
              {!compact && (
                <p
                  className="mt-1 truncate text-[10px]"
                  style={{ color: preset.textSecondary }}
                >
                  Retención en los 3s clave
                </p>
              )}
            </div>

            <div className="flex flex-col">
              <span className="text-xs font-bold text-text-primary">{preset.name}</span>
              {!compact && (
                <span className="text-[11px] leading-snug text-text-secondary">
                  {preset.subtitle}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};
