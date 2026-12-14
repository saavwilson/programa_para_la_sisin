import type { FC } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  HelpCircle,
  Palette,
  Scissors
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export type StudioStage = 1 | 2 | 3 | 4;

interface StudioSidebarProps {
  projectTitle: string;
  onChangeTitle: (nextTitle: string) => void;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  activeStage: StudioStage;
  onSelectStage: (stage: StudioStage) => void;
  completedStages: Record<StudioStage, boolean>;
  installedToolsCount: number;
  totalToolsCount: number;
  showToolsButton: boolean;
  onOpenTools: () => void;
  onBack: () => void;
  onOpenGuide: (step: number) => void;
}

interface StageMeta {
  id: StudioStage;
  title: string;
  subtitle: string;
  icon: typeof FolderOpen;
}

const STAGES: StageMeta[] = [
  {
    id: 1,
    title: 'Carpeta y Formato',
    subtitle: 'Clips crudos y orientación',
    icon: FolderOpen
  },
  {
    id: 2,
    title: 'Cortes y Subtítulos',
    subtitle: 'Silencios, ritmo y estilo',
    icon: Scissors
  },
  {
    id: 3,
    title: 'Marca, IA y Audio',
    subtitle: 'Logo, escenas y música',
    icon: Palette
  },
  {
    id: 4,
    title: 'Revisar y Exportar',
    subtitle: 'Portada PNG y video MP4',
    icon: Film
  }
];

export const StudioSidebar: FC<StudioSidebarProps> = ({
  projectTitle,
  onChangeTitle,
  saveState,
  activeStage,
  onSelectStage,
  completedStages,
  installedToolsCount,
  totalToolsCount,
  showToolsButton,
  onOpenTools,
  onBack,
  onOpenGuide
}) => {
  return (
    <aside
      aria-label="Navegación de etapas del proyecto"
      className="flex w-full shrink-0 flex-col justify-between border-b border-border-subtle bg-surface p-4 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:border-r lg:border-b-0"
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Inicio
          </button>

          <BrandLogo compact />
        </div>

        <div className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-canvas p-3">
          <label
            htmlFor="studio-project-title-input"
            className="text-[11px] font-semibold text-text-secondary"
          >
            Proyecto actual
          </label>
          <input
            id="studio-project-title-input"
            type="text"
            value={projectTitle}
            maxLength={120}
            onChange={(e) => onChangeTitle(e.target.value)}
            className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-sm font-bold text-text-primary transition-colors hover:border-border-subtle focus:border-brand-violet focus:bg-surface"
          />
          <span className="text-[11px] text-text-secondary">
            {saveState === 'saving'
              ? 'Guardando cambios…'
              : saveState === 'saved'
                ? 'Guardado en tu cuenta'
                : saveState === 'error'
                  ? 'Reintentando guardado…'
                  : 'Listo para editar'}
          </span>
        </div>

        <nav aria-label="4 etapas de trabajo" className="flex flex-col gap-1.5">
          <span className="px-1 text-[11px] font-semibold tracking-wide text-text-secondary uppercase">
            Etapas de trabajo
          </span>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {STAGES.map((stage) => {
              const isActive = activeStage === stage.id;
              const isDone = completedStages[stage.id];
              const Icon = stage.icon;

              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onSelectStage(stage.id)}
                  aria-current={isActive ? 'step' : undefined}
                  className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition-all ${
                    isActive
                      ? 'border-brand-violet bg-surface-elevated shadow-sm shadow-brand-violet/10'
                      : 'border-border-subtle bg-surface hover:border-brand-violet/35 hover:bg-canvas'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                      isActive
                        ? 'bg-brand-violet text-white'
                        : isDone
                          ? 'bg-emerald-600 text-white'
                          : 'border border-border-subtle bg-canvas text-text-secondary'
                    }`}
                  >
                    {isDone && !isActive ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      stage.id
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-brand-violet' : 'text-text-secondary'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={`truncate text-xs font-bold ${
                          isActive ? 'text-text-primary' : 'text-text-primary'
                        }`}
                      >
                        {stage.title}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-text-secondary">
                      {stage.subtitle}
                    </p>
                  </div>

                  {isDone && isActive && (
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <div className="mt-5 flex flex-col gap-2 border-t border-border-subtle pt-3">
        {showToolsButton && (
          <button
            type="button"
            onClick={onOpenTools}
            className="inline-flex w-full items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45"
          >
            <span className="inline-flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
              Herramientas
            </span>
            <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] text-brand-violet">
              {installedToolsCount}/{totalToolsCount}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenGuide(activeStage)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-violet/30 bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-brand-violet transition-colors hover:bg-brand-violet hover:text-white"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          Guía de esta etapa
        </button>
      </div>
    </aside>
  );
};
