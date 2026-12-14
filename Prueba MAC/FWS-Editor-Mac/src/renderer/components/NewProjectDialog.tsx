import { useEffect, useId, useRef, useState, type FC, type FormEvent } from 'react';
import { FolderOpen, Monitor, Smartphone, X } from 'lucide-react';
import { DEFAULT_SUBTITLE_PRESETS } from '@engine/presets/default-presets';
import type { AspectRatio, SubtitlePresetId } from '@engine/types';
import type { CreateProjectInput } from '@shared/types';

interface NewProjectDialogProps {
  open: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (input: CreateProjectInput) => Promise<void>;
}

export const NewProjectDialog: FC<NewProjectDialogProps> = ({
  open,
  isSubmitting,
  onClose,
  onCreate
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();

  const [title, setTitle] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [presetId, setPresetId] = useState<SubtitlePresetId>('hormozi');
  const [localSourcePath, setLocalSourcePath] = useState<string | null>(null);
  const [sourceSummary, setSourceSummary] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      setTitle('');
      setAspectRatio('9:16');
      setPresetId('hormozi');
      setLocalSourcePath(null);
      setSourceSummary(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  const handlePickFolder = async () => {
    if (!window.lumacut) {
      return;
    }
    const pickedFolder = await window.lumacut.pickSourceFolder();
    if (!pickedFolder) {
      return;
    }
    setLocalSourcePath(pickedFolder);
    const folderName =
      pickedFolder.split(/[\\/]/).filter(Boolean).pop() ?? 'Carpeta';
    try {
      const scan = await window.lumacut.scanVideoFolder(pickedFolder);
      setSourceSummary(
        `${folderName} · ${scan.clips.length} ${
          scan.clips.length === 1 ? 'video' : 'videos'
        }`
      );
    } catch {
      setSourceSummary(folderName);
    }
    if (!title.trim() && folderName) {
      setTitle(folderName.slice(0, 80));
    }
  };

  const handlePickVideo = async () => {
    if (!window.lumacut) {
      return;
    }
    const pickedPath = await window.lumacut.pickVideoFile();
    if (pickedPath) {
      setLocalSourcePath(pickedPath);
      const parts = pickedPath.split(/[\\/]/);
      const rawName = parts[parts.length - 1] ?? '';
      setSourceSummary(rawName);
      if (!title.trim()) {
        const cleanName = rawName.replace(/\.[^/.]+$/, '');
        if (cleanName) {
          setTitle(cleanName.slice(0, 80));
        }
      }
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await onCreate({
      title: title.trim() || 'Nuevo video viral',
      aspectRatio,
      presetId,
      localSourcePath
    });
  };

  const shortFileName =
    sourceSummary ??
    (localSourcePath
      ? localSourcePath.split(/[\\/]/).filter(Boolean).pop() ?? localSourcePath
      : null);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(92vw,520px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 id={titleId} className="text-lg font-bold text-text-primary">
            Nuevo Video
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Elige el nombre, el formato y un estilo inicial. Podrás cambiarlos después.
          </p>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar ventana"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label htmlFor={inputId} className="text-xs font-semibold text-text-primary">
            Título del proyecto
          </label>
          <input
            id={inputId}
            type="text"
            autoFocus
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. 3 trucos para grabar mejor"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-secondary/70"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-text-primary">Formato de salida</span>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              aria-pressed={aspectRatio === '9:16'}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                aspectRatio === '9:16'
                  ? 'border-brand-lavender bg-surface-elevated text-text-primary'
                  : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
              }`}
            >
              <Smartphone className="h-4 w-4 text-brand-lavender" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold">9:16 Vertical</p>
                <p className="text-[11px] text-text-secondary">Reels, TikTok, Shorts</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              aria-pressed={aspectRatio === '16:9'}
              className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                aspectRatio === '16:9'
                  ? 'border-brand-lavender bg-surface-elevated text-text-primary'
                  : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
              }`}
            >
              <Monitor className="h-4 w-4 text-brand-lavender" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold">16:9 Horizontal</p>
                <p className="text-[11px] text-text-secondary">YouTube y vlogs</p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-text-primary">Estilo de subtítulos</span>
          <div className="grid grid-cols-2 gap-2.5">
            {DEFAULT_SUBTITLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPresetId(preset.id)}
                aria-pressed={presetId === preset.id}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  presetId === preset.id
                    ? 'border-brand-lavender bg-surface-elevated text-text-primary'
                    : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                }`}
              >
                <p className="text-xs font-semibold">{preset.name}</p>
                <p className="text-[11px] text-text-secondary">{preset.subtitle}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text-primary">
              Carpeta de videos crudos (opcional)
            </span>
            <button
              type="button"
              disabled={!window.lumacut}
              onClick={() => void handlePickVideo()}
              className="text-[11px] font-medium text-brand-lavender hover:underline disabled:opacity-50"
            >
              o elegir un solo video
            </button>
          </div>
          <button
            type="button"
            disabled={!window.lumacut}
            onClick={() => void handlePickFolder()}
            className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border-subtle bg-canvas/80 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-brand-lavender/50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="flex items-center gap-2 truncate text-text-secondary">
              <FolderOpen className="h-4 w-4 shrink-0 text-brand-lavender" aria-hidden="true" />
              <span className="truncate text-text-primary">
                {shortFileName ??
                  (window.lumacut
                    ? 'Elegir carpeta con tus clips desde tu equipo…'
                    : 'Disponible al abrir en Electron')}
              </span>
            </span>
          </button>
          <p className="text-[11px] text-text-secondary">
            También podrás elegir o cambiar la carpeta justo al entrar en la Etapa 1 del proyecto.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover disabled:opacity-60"
          >
            {isSubmitting ? 'Creando…' : 'Crear y abrir'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
