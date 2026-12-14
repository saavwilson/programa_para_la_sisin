import { useEffect, useId, useRef, useState, type FC } from 'react';
import { Bot, RotateCcw, Send, Sparkles, X } from 'lucide-react';

export interface AiPromptHistoryItem {
  id: string;
  prompt: string;
  reply: string;
  modelUsed: string;
  source: 'firebase-ai-logic' | 'local-fallback';
}

interface AiPromptDialogProps {
  open: boolean;
  isBusy: boolean;
  canUndo: boolean;
  history: AiPromptHistoryItem[];
  onClose: () => void;
  onSubmitPrompt: (promptText: string) => Promise<void>;
  onUndoLast: () => void;
}

const QUICK_CHIPS = [
  'Más dinámico con ritmo rápido y zoom',
  'Deja respirar más el inicio y reduce escenas',
  'Tono corporativo elegante en azul y blanco',
  'Haz el texto gigante más grande y con cuadrícula',
  'Subtítulos minimalistas y baja la música al 10%'
];

export const AiPromptDialog: FC<AiPromptDialogProps> = ({
  open,
  isBusy,
  canUndo,
  history,
  onClose,
  onSubmitPrompt,
  onUndoLast
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textareaId = useId();
  const [draft, setDraft] = useState('');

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

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? draft).trim();
    if (!text || isBusy) {
      return;
    }
    if (!customPrompt) {
      setDraft('');
    }
    await onSubmitPrompt(text);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(94vw,680px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-lavender/35 bg-brand-violet/20 text-brand-lavender">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-base font-bold text-text-primary">
              Petición al Motor IA
            </h1>
            <p className="text-xs text-text-secondary">
              Describe qué quieres cambiar: colores, escenas, subtítulos, ritmo o volumen de música.
            </p>
          </div>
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

      <div className="mt-4 flex flex-col gap-4">
        {/* Historial de peticiones */}
        <div className="flex max-h-56 flex-col gap-2.5 overflow-y-auto rounded-2xl border border-border-subtle bg-canvas/85 p-3.5">
          {history.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 py-6 text-center text-xs text-text-secondary">
              <Sparkles className="h-5 w-5 text-brand-lavender" aria-hidden="true" />
              <p className="font-semibold text-text-primary">
                Pide cualquier ajuste en tus propias palabras
              </p>
              <p className="max-w-md text-[11px]">
                Ejemplo: “Es para una clínica dental, usa colores azul y blanco, pon una lista en los 3 beneficios y cierra invitando a agendar”.
              </p>
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-surface p-3 text-xs"
              >
                <p className="font-semibold text-text-primary">
                  Tú: <span className="font-normal text-text-secondary">{item.prompt}</span>
                </p>
                <p className="text-brand-lavender">
                  Director IA: {item.reply}
                </p>
                <span className="text-[10px] text-text-secondary/75">
                  Motor: {item.modelUsed}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Chips rápidos */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-text-secondary">
            Ideas en 1 clic:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isBusy}
                onClick={() => void handleSend(chip)}
                className="rounded-full border border-border-subtle bg-canvas px-3 py-1 text-[11px] font-medium text-text-primary transition-colors hover:border-brand-lavender/50 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Área amplia para escribir petición */}
        <div className="flex flex-col gap-2">
          <label htmlFor={textareaId} className="text-xs font-semibold text-text-primary">
            Tu petición para el video actual
          </label>
          <textarea
            id={textareaId}
            rows={3}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ej. Quiero subtítulos minimalistas, colores de marca verde oliva y crema, y que el logo salga solo al inicio y cierre…"
            className="w-full rounded-xl border border-border-subtle bg-canvas p-3 text-xs leading-relaxed text-text-primary placeholder:text-text-secondary/65"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <button
            type="button"
            disabled={!canUndo || isBusy}
            onClick={onUndoLast}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Deshacer último cambio
          </button>

          <button
            type="button"
            disabled={isBusy || !draft.trim()}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-2 rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {isBusy ? 'Aplicando cambios…' : 'Aplicar con Motor IA'}
          </button>
        </div>
      </div>
    </dialog>
  );
};
