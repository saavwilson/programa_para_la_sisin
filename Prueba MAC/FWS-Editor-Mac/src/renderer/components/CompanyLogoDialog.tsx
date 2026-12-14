import { useEffect, useId, useRef, type FC } from 'react';
import { Image as ImageIcon, Trash2, Upload, X } from 'lucide-react';
import type {
  CompanyLogoConfig,
  LogoBackdrop,
  LogoCorner,
  LogoVisibility
} from '@engine/types';

interface CompanyLogoDialogProps {
  open: boolean;
  logo: CompanyLogoConfig;
  logoUrl: string | null;
  onClose: () => void;
  onChange: (next: CompanyLogoConfig) => void;
  onPickLogoFile: () => Promise<void>;
}

const CORNERS: Array<{ id: LogoCorner; label: string }> = [
  { id: 'top-left', label: 'Arriba izq.' },
  { id: 'top-right', label: 'Arriba der.' },
  { id: 'bottom-left', label: 'Abajo izq.' },
  { id: 'bottom-right', label: 'Abajo der.' }
];

const VISIBILITY_OPTIONS: Array<{ id: LogoVisibility; label: string }> = [
  { id: 'always', label: 'Todo el video' },
  { id: 'intro-outro', label: 'Intro y cierre' },
  { id: 'outro-only', label: 'Solo cierre' }
];

const BACKDROP_OPTIONS: Array<{ id: LogoBackdrop; label: string }> = [
  { id: 'none', label: 'Sin fondo' },
  { id: 'dark-pill', label: 'Cápsula oscura' },
  { id: 'light-pill', label: 'Cápsula clara' }
];

export const CompanyLogoDialog: FC<CompanyLogoDialogProps> = ({
  open,
  logo,
  logoUrl,
  onClose,
  onChange,
  onPickLogoFile
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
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
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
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
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(94vw,560px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-lavender/35 bg-brand-violet/20 text-brand-lavender">
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-base font-bold text-text-primary">
              Logo de Empresa
            </h1>
            <p className="text-xs text-text-secondary">
              Se muestra en vivo en la vista previa y se exporta dentro del MP4 y Portada PNG.
            </p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar ventana"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-5 flex flex-col gap-4">
        {/* Vista del logo + selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas/80 p-3.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className={`flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border-subtle p-1.5 ${
                logo.backdrop === 'light-pill'
                  ? 'bg-white'
                  : 'bg-surface-elevated'
              }`}
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={logo.fileName ?? 'Logo de empresa'}
                  className="max-h-full max-w-full object-contain"
                  style={{ opacity: (logo.opacityPct ?? 92) / 100 }}
                />
              ) : (
                <ImageIcon className="h-5 w-5 text-text-secondary/60" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-text-primary">
                {logo.fileName ?? 'Sin logo seleccionado'}
              </p>
              <p className="text-[11px] text-text-secondary">
                PNG transparente recomendado (también WEBP o JPG)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {logo.filePath && (
              <button
                type="button"
                onClick={() =>
                  onChange({ ...logo, filePath: null, fileName: null })
                }
                aria-label="Quitar logo"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary hover:text-accent-amber"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              disabled={!window.lumacut}
              onClick={() => void onPickLogoFile()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-violet px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {logo.filePath ? 'Cambiar logo' : 'Subir logo'}
            </button>
          </div>
        </div>

        {/* Mostrar / ocultar */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/50 px-3.5 py-2.5">
          <span className="text-xs font-semibold text-text-primary">
            Mostrar logo en este proyecto
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={logo.enabled}
            onClick={() => onChange({ ...logo, enabled: !logo.enabled })}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              logo.enabled
                ? 'border-brand-violet bg-brand-violet text-white'
                : 'border-border-subtle bg-canvas text-text-secondary'
            }`}
          >
            {logo.enabled ? 'Activado' : 'Oculto'}
          </button>
        </div>

        {/* Esquina */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-text-primary">
            Ubicación segura en pantalla
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CORNERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ ...logo, corner: item.id })}
                aria-pressed={logo.corner === item.id}
                className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  logo.corner === item.id
                    ? 'border-brand-lavender bg-brand-violet/25 text-text-primary'
                    : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cuándo aparece */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-text-primary">
            Cuándo aparece
          </span>
          <div className="grid grid-cols-3 gap-2">
            {VISIBILITY_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ ...logo, visibility: item.id })}
                aria-pressed={logo.visibility === item.id}
                className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  logo.visibility === item.id
                    ? 'border-brand-lavender bg-brand-violet/25 text-text-primary'
                    : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Fondo protector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-text-primary">
            Fondo protector (para mayor lectura)
          </span>
          <div className="grid grid-cols-3 gap-2">
            {BACKDROP_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ ...logo, backdrop: item.id })}
                aria-pressed={logo.backdrop === item.id}
                className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  logo.backdrop === item.id
                    ? 'border-brand-lavender bg-brand-violet/25 text-text-primary'
                    : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sliders de tamaño y opacidad */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-subtle bg-canvas/50 p-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs">
            <span className="flex items-center justify-between text-text-secondary">
              <span>Tamaño</span>
              <strong className="text-text-primary">{logo.sizePct}%</strong>
            </span>
            <input
              type="range"
              min={8}
              max={28}
              step={1}
              value={logo.sizePct}
              onChange={(e) =>
                onChange({
                  ...logo,
                  sizePct: Number.parseInt(e.target.value, 10) || 14
                })
              }
              className="accent-brand-lavender"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs">
            <span className="flex items-center justify-between text-text-secondary">
              <span>Opacidad</span>
              <strong className="text-text-primary">{logo.opacityPct}%</strong>
            </span>
            <input
              type="range"
              min={30}
              max={100}
              step={2}
              value={logo.opacityPct}
              onChange={(e) =>
                onChange({
                  ...logo,
                  opacityPct: Number.parseInt(e.target.value, 10) || 92
                })
              }
              className="accent-brand-lavender"
            />
          </label>
        </div>

        <div className="flex justify-end border-t border-border-subtle pt-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover"
          >
            Listo, aplicar al video
          </button>
        </div>
      </div>
    </dialog>
  );
};
