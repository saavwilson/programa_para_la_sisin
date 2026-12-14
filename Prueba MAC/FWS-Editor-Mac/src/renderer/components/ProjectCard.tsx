import type { FC } from 'react';
import { Copy, Film, FolderOpen, Monitor, Smartphone, Trash2 } from 'lucide-react';
import type { LumaProject } from '@shared/types';

interface ProjectCardProps {
  project: LumaProject;
  thumbnailSrc?: string | null;
  onOpen: (project: LumaProject) => void;
  onDuplicate: (project: LumaProject) => void;
  onDelete: (project: LumaProject) => void;
  busyId: string | null;
}

function formatDateEs(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Reciente';
  }
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

function extractFileName(filePath: string | null): string | null {
  if (!filePath) {
    return null;
  }
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export const ProjectCard: FC<ProjectCardProps> = ({
  project,
  thumbnailSrc,
  onOpen,
  onDuplicate,
  onDelete,
  busyId
}) => {
  const isVertical = project.aspectRatio === '9:16';
  const isBusy = busyId === project.id;
  const sourceFileName = extractFileName(project.localSourcePath);

  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm transition-all hover:border-brand-violet/45 hover:shadow-md">
      <div className="flex flex-col gap-3.5">
        <div
          className="fws-dark-stage relative flex h-40 items-center justify-center overflow-hidden rounded-xl border"
          style={{
            background:
              'radial-gradient(circle at 30% 20%, rgba(109, 40, 217, 0.35), rgba(18, 15, 31, 0.96) 72%)'
          }}
        >
          {thumbnailSrc ? (
            <img
              src={thumbnailSrc}
              alt={`Vista previa de ${project.title}`}
              className="h-full w-full object-cover opacity-90 transition-transform duration-300 hover:scale-105"
            />
          ) : (
            <div
              className={`flex items-center justify-center rounded-xl border border-[#A78BFA]/35 bg-[#1D1830]/90 ${
                isVertical ? 'h-28 w-16' : 'h-20 w-36'
              }`}
            >
              <Film className="h-5 w-5 text-[#A78BFA]" aria-hidden="true" />
            </div>
          )}

          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#161224]/90 px-2.5 py-1 text-[11px] font-semibold text-[#F5F3FF]">
            {isVertical ? (
              <Smartphone className="h-3 w-3 text-[#A78BFA]" aria-hidden="true" />
            ) : (
              <Monitor className="h-3 w-3 text-[#A78BFA]" aria-hidden="true" />
            )}
            {project.aspectRatio}
          </span>

          <span
            className={`absolute top-2.5 right-2.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              project.status === 'exported'
                ? 'bg-accent-amber text-[#1B1528]'
                : 'border border-white/15 bg-[#161224]/90 text-[#C4B5FD]'
            }`}
          >
            {project.status === 'exported'
              ? 'Exportado'
              : project.status === 'processing'
                ? 'Procesando'
                : 'Borrador'}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <h2 className="line-clamp-1 text-base font-semibold text-text-primary">
            {project.title}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-secondary">
            <span>{project.presetName}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateEs(project.updatedAt)}</span>
          </div>
          {sourceFileName && (
            <p className="inline-flex items-center gap-1.5 truncate text-xs text-text-secondary">
              <FolderOpen
                className="h-3.5 w-3.5 shrink-0 text-brand-lavender"
                aria-hidden="true"
              />
              <span className="truncate">{sourceFileName}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-border-subtle/80 pt-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onOpen(project)}
          className="flex-1 rounded-xl bg-brand-violet px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-50"
        >
          Reabrir
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDuplicate(project)}
          aria-label={`Duplicar ${project.title}`}
          title="Duplicar proyecto"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary disabled:opacity-50"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDelete(project)}
          aria-label={`Eliminar ${project.title}`}
          title="Eliminar proyecto"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
};
