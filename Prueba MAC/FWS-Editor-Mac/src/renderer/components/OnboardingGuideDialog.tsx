import { useEffect, useId, useRef, useState, type FC } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FolderOpen,
  HelpCircle,
  Palette,
  Scissors,
  Sparkles,
  X
} from 'lucide-react';

interface OnboardingGuideDialogProps {
  open: boolean;
  userName: string;
  initialStep?: number;
  onClose: () => void;
}

interface GuideStep {
  title: string;
  badge: string;
  description: string;
  bullets: string[];
  tip: string;
  icon: typeof Sparkles;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    title: '¡Bienvenido a FWS Editor!',
    badge: 'Inicio rápido',
    description:
      'Convierte tomas crudas en Reels, TikToks, Shorts o videos de YouTube en 4 etapas claras, sin usar líneas de tiempo complicadas.',
    bullets: [
      'Tus proyectos y estilos se guardan en tu cuenta de Google.',
      'Tus videos pesados nunca salen de tu computadora.',
      'Debajo de «Tus Proyectos» en el inicio encontrarás los motores instalables (FFmpeg, Whisper y Guía IA).'
    ],
    tip: 'Puedes volver a abrir esta guía en cualquier momento desde el botón «Guía» en la esquina inferior izquierda.',
    icon: Sparkles
  },
  {
    title: 'Etapa 1 · Carpeta y Formato',
    badge: 'Paso 1 de 4 en el Estudio',
    description:
      'Al abrir un proyecto, el primer paso siempre es elegir la carpeta donde dejaste tus tomas crudas (o agregar clips sueltos).',
    bullets: [
      'Ordena los clips con las flechas o desactiva los que no necesites.',
      'Elige salida Vertical 9:16 (Reels/TikTok/Shorts) o Horizontal 16:9 (YouTube).',
      'Si tu toma tiene otra orientación, elige «Rellenar pantalla» o «Fondo difuminado».'
    ],
    tip: 'Si ya creaste un Perfil de Cliente/Marca antes, podrás aplicarlo aquí mismo en 1 clic.',
    icon: FolderOpen
  },
  {
    title: 'Etapa 2 · Cortes y Subtítulos',
    badge: 'Paso 2 de 4 en el Estudio',
    description:
      'Cortes de silencios y Subtítulos son módulos independientes: cada uno tiene su propio interruptor ON/OFF para activar solo lo que necesites.',
    bullets: [
      'Cortes de silencios (ON/OFF): quita silencios en 1 clic, ajusta el ritmo y el Zoom dinámico.',
      'Subtítulos automáticos (ON/OFF): transcribe con Whisper, elige 1 de los 4 estilos o apágalos si prefieres video limpio.',
      'Usa «Ortografía IA» o edita palabras a mano conservando la sincronía.'
    ],
    tip: 'También puedes activar o apagar silencios, subtítulos, logo y escenas justo antes de exportar en la Etapa 4.',
    icon: Scissors
  },
  {
    title: 'Etapa 3 · Marca, Gráficos IA y Audio',
    badge: 'Paso 3 de 4 en el Estudio',
    description:
      'Personaliza el video con la identidad de tu marca o cliente sin saturar la pantalla, dividido en 3 pestañas simples.',
    bullets: [
      'Marca y Logo: sube el logo de la empresa, elige esquina/opacidad y guarda Perfiles de Cliente.',
      'Gráficos y Motor IA: genera escenas animadas o escríbele en tus palabras qué quieres cambiar.',
      'Audio y Música: mejora la voz, agrega canción de fondo con volumen automático y ajusta los SFX.'
    ],
    tip: 'Si pides algo al Motor IA y no te convence, tienes un botón de Deshacer en 1 clic.',
    icon: Palette
  },
  {
    title: 'Etapa 4 · Revisar y Exportar',
    badge: 'Paso 4 de 4 en el Estudio',
    description:
      'Comprueba el resumen visual de tu video, elige la calidad final y exporta tu MP4 listo para publicar.',
    bullets: [
      'Revisa que cada etapa tenga su check completado o vuelve con un clic a ajustarla.',
      'Elige calidad Rápida (720p) para pruebas o Alta calidad (1080p) para publicar.',
      'Guarda una Portada PNG en 1 clic con tu diseño y logo antes o después de exportar.'
    ],
    tip: 'Si aún te falta instalar FFmpeg o Whisper, ve al final de la pantalla de inicio debajo de «Tus Proyectos».',
    icon: Download
  }
];

export const OnboardingGuideDialog: FC<OnboardingGuideDialogProps> = ({
  open,
  userName,
  initialStep = 0,
  onClose
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [stepIndex, setStepIndex] = useState(() =>
    Math.max(0, Math.min(GUIDE_STEPS.length - 1, initialStep))
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      setStepIndex(Math.max(0, Math.min(GUIDE_STEPS.length - 1, initialStep)));
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialStep]);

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

  const currentStep = GUIDE_STEPS[stepIndex] ?? GUIDE_STEPS[0];
  const Icon = currentStep.icon;
  const firstName = userName.trim().split(/\s+/)[0] || 'Creador';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDE_STEPS.length - 1;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(94vw,620px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/15"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-violet/25 bg-surface-elevated text-brand-violet">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-elevated px-2.5 py-0.5 text-[11px] font-semibold text-brand-violet">
              <HelpCircle className="h-3 w-3" aria-hidden="true" />
              {currentStep.badge}
            </span>
            <h1 id={titleId} className="mt-1 text-lg font-bold text-text-primary">
              {isFirst ? `¡Hola, ${firstName}! Bienvenido a FWS Editor` : currentStep.title}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar guía"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-5 flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-text-secondary">
          {currentStep.description}
        </p>

        <ul className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas p-4">
          {currentStep.bullets.map((line) => (
            <li
              key={line}
              className="flex items-start gap-2.5 text-xs leading-relaxed text-text-primary"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-violet"
                aria-hidden="true"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl border border-brand-violet/20 bg-surface-elevated/70 px-3.5 py-2.5 text-xs leading-relaxed text-text-primary">
          <strong className="text-brand-violet">Consejo:</strong> {currentStep.tip}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <div className="flex items-center gap-1.5" role="group" aria-label="Pasos de la guía">
          {GUIDE_STEPS.map((item, idx) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Ir al paso ${idx + 1}: ${item.title}`}
              aria-current={idx === stepIndex ? 'step' : undefined}
              className={`h-2.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-7 bg-brand-violet'
                  : 'w-2.5 bg-border-subtle hover:bg-brand-violet/45'
              }`}
            />
          ))}
          <span className="ml-2 text-xs font-medium text-text-secondary">
            Paso {stepIndex + 1} de {GUIDE_STEPS.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!isFirst && (
            <button
              type="button"
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Anterior
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover"
            >
              ¡Empezar a crear!
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              autoFocus
              onClick={() =>
                setStepIndex((prev) => Math.min(GUIDE_STEPS.length - 1, prev + 1))
              }
              className="inline-flex items-center gap-1.5 rounded-2xl bg-brand-violet px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo"
            >
              Siguiente
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
};
