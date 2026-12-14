import { useEffect, useId, useRef, type FC } from 'react';
import { Trash2, X } from 'lucide-react';
import type { LumaProject } from '@shared/types';

interface ConfirmDeleteDialogProps {
  project: LumaProject | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: (project: LumaProject) => Promise<void>;
}

export const ConfirmDeleteDialog: FC<ConfirmDeleteDialogProps> = ({
  project,
  isDeleting,
  onClose,
  onConfirm
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (project && !dialog.open) {
      dialog.showModal();
    } else if (!project && dialog.open) {
      dialog.close();
    }
  }, [project]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    let pressedOutside = false;
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutside(event) && dialog.open) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(92vw,440px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-lavender/30 bg-surface-elevated text-brand-lavender">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <h1 id={titleId} className="text-base font-bold text-text-primary">
            ¿Eliminar «{project?.title ?? ''}»?
          </h1>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar ventana"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <p id={descId} className="mt-4 text-sm leading-relaxed text-text-secondary">
        Se borrarán los ajustes y el historial de este proyecto. Tu video original en el
        disco <strong className="text-text-primary">no se eliminará</strong>.
      </p>

      <div className="mt-6 flex items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <button
          type="button"
          autoFocus
          disabled={isDeleting}
          onClick={() => dialogRef.current?.close()}
          className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-brand-lavender/50 disabled:opacity-60"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={isDeleting || !project}
          onClick={() => {
            if (project) {
              void onConfirm(project);
            }
          }}
          className="rounded-xl border border-brand-violet bg-brand-violet px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-60"
        >
          {isDeleting ? 'Eliminando…' : 'Eliminar proyecto'}
        </button>
      </div>
    </dialog>
  );
};
