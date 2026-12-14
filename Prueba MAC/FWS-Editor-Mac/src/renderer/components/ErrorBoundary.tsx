import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: ''
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocurrió un error inesperado en la interfaz.'
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('FWS Editor UI ErrorBoundary:', error, info.componentStack);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-text-primary">
        <main className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border-subtle bg-surface p-7 text-center shadow-2xl shadow-brand-violet/15">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-lavender/35 bg-surface-elevated text-accent-amber">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-text-primary">
            Algo interrumpió la pantalla
          </h1>
          <p className="text-xs leading-relaxed text-text-secondary">
            Tus proyectos y archivos locales están a salvo. Puedes recargar FWS Editor
            para continuar donde lo dejaste.
          </p>
          <p className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-[11px] break-words text-text-secondary">
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 rounded-2xl bg-accent-amber px-5 py-2.5 text-xs font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Recargar FWS Editor
          </button>
        </main>
      </div>
    );
  }
}
