import { useEffect, useId, useRef, useState, type FC } from 'react';
import { Download, Lock, Sparkles, X } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ToolsInstallerPanel } from '../components/ToolsInstallerPanel';

interface LoginScreenProps {
  isAuthReady: boolean;
  isSigningIn: boolean;
  errorMessage: string | null;
  onGoogleLogin: () => Promise<void>;
  onCancelLogin: () => void;
}

export const LoginScreen: FC<LoginScreenProps> = ({
  isAuthReady,
  isSigningIn,
  errorMessage,
  onGoogleLogin,
  onCancelLogin
}) => {
  const [toolsDialogOpen, setToolsDialogOpen] = useState(false);
  const [toolsSummary, setToolsSummary] = useState<{ installed: number; total: number }>({
    installed: 0,
    total: 5
  });

  const toolsDialogRef = useRef<HTMLDialogElement>(null);
  const toolsTitleId = useId();
  const isElectron = Boolean(window.lumacut);

  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge) {
      return undefined;
    }

    let active = true;
    void bridge.getToolsStatus().then((list) => {
      if (!active) {
        return;
      }
      const installed = list.filter((item) => item.state === 'installed').length;
      setToolsSummary({ installed, total: list.length || 5 });
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialog = toolsDialogRef.current;
    if (!dialog) {
      return;
    }

    if (toolsDialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!toolsDialogOpen && dialog.open) {
      dialog.close();
    }
  }, [toolsDialogOpen]);

  useEffect(() => {
    const dialog = toolsDialogRef.current;
    if (!dialog) {
      return;
    }
    const onClose = () => {
      dialog.returnValue = '';
      setToolsDialogOpen(false);
    };
    dialog.addEventListener('close', onClose);
    return () => {
      dialog.removeEventListener('close', onClose);
    };
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-canvas px-6 py-12 text-text-primary">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 h-96 w-96 rounded-full opacity-45 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(109, 40, 217, 0.22) 0%, rgba(79, 70, 229, 0.08) 60%, transparent 100%)'
        }}
      />

      <main className="fws-welcome-rise relative z-10 flex w-full max-w-md flex-col items-center gap-7 rounded-3xl border border-border-subtle bg-surface p-8 text-center shadow-xl shadow-brand-violet/10">
        <BrandLogo />

        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            Convierte tus tomas crudas en videos virales
          </h1>
          <p className="text-sm leading-relaxed text-text-secondary">
            El acceso con tu cuenta de Google es obligatorio para sincronizar tus
            proyectos, guardar tus presets y activar los{' '}
            <strong className="text-text-primary">3 Agentes IA de edición</strong>. Tus
            videos pesados nunca salen de tu equipo.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-text-secondary">
          <span className="rounded-full border border-border-subtle bg-canvas px-3 py-1 font-medium">
            1. Elige tu carpeta
          </span>
          <span className="rounded-full border border-border-subtle bg-canvas px-3 py-1 font-medium">
            2. Cortes y subtítulos
          </span>
          <span className="rounded-full border border-border-subtle bg-canvas px-3 py-1 font-medium">
            3. Exporta MP4
          </span>
        </div>

        <div className="flex w-full flex-col gap-3">
          <button
            type="button"
            disabled={isSigningIn || !isAuthReady}
            onClick={() => void onGoogleLogin()}
            className="inline-flex w-full items-center justify-center gap-3 rounded-2xl border border-border-subtle bg-canvas px-5 py-3.5 text-sm font-semibold text-text-primary transition-colors hover:border-brand-violet hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-60"
          >
            <GoogleMark />
            <span>
              {isSigningIn ? 'Esperando confirmación en navegador…' : 'Continuar con Google'}
            </span>
          </button>

          {isSigningIn && (
            <button
              type="button"
              onClick={onCancelLogin}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas/80 px-3 py-2 text-xs font-medium text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancelar inicio de sesión
            </button>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-brand-lavender/30 bg-canvas/90 px-4 py-3 text-left text-xs leading-relaxed text-text-primary"
            >
              {errorMessage}
            </div>
          )}

          {!isAuthReady && (
            <p className="text-xs text-text-secondary">
              Faltan las claves de Firebase en <code className="text-text-primary">.env.local</code>.
            </p>
          )}

          {isElectron && (
            <button
              type="button"
              onClick={() => setToolsDialogOpen(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-canvas/75 px-3 py-2 text-xs font-medium text-brand-lavender transition-colors hover:border-brand-lavender/50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Instalar herramientas y Agentes IA ({toolsSummary.installed}/{toolsSummary.total})
            </button>
          )}
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
          <Lock className="h-3.5 w-3.5 text-brand-lavender" aria-hidden="true" />
          Acceso protegido con Google · <Sparkles className="h-3.5 w-3.5 text-brand-lavender" aria-hidden="true" /> 3 Agentes IA
        </p>
      </main>

      <dialog
        ref={toolsDialogRef}
        aria-labelledby={toolsTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="m-auto w-[min(94vw,760px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h1 id={toolsTitleId} className="text-lg font-bold text-text-primary">
            Preparar herramientas de edición y Guía IA
          </h1>
          <button
            type="button"
            autoFocus
            onClick={() => toolsDialogRef.current?.close()}
            aria-label="Cerrar ventana"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ToolsInstallerPanel
          alwaysExpanded
          onStatusSummaryChange={(installed, total) =>
            setToolsSummary({ installed, total })
          }
        />
      </dialog>
    </div>
  );
};

const GoogleMark: FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
    />
    <path
      fill="#34A853"
      d="M3.4 7.3l3.2 2.3C7.5 7.4 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.4 7.3z"
    />
    <path
      fill="#FBBC05"
      d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.5-1.9.9-3.3.9-2.5 0-4.7-1.7-5.5-4l-3.3 2.5c1.7 3.2 5 5.3 8.8 5.3z"
    />
    <path
      fill="#4285F4"
      d="M21.1 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.7-1.6 2.9-4 2.9-7.9z"
    />
  </svg>
);
