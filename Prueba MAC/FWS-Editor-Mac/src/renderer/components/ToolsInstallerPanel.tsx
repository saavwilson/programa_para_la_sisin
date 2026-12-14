import { useCallback, useEffect, useState, type FC } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Film,
  Mic,
  RefreshCw,
  Sparkles,
  Trash2,
  Volume2,
  X
} from 'lucide-react';
import type {
  AntigravityDetectionResult,
  ToolId,
  ToolProgressEvent,
  ToolStatus
} from '@shared/types';

interface ToolsInstallerPanelProps {
  alwaysExpanded?: boolean;
  onStatusSummaryChange?: (installedCount: number, totalCount: number) => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderToolIcon(id: ToolId) {
  switch (id) {
    case 'ffmpeg':
      return <Film className="h-4 w-4 text-brand-lavender" aria-hidden="true" />;
    case 'whisper-engine':
      return <Mic className="h-4 w-4 text-brand-lavender" aria-hidden="true" />;
    case 'whisper-model':
      return <Sparkles className="h-4 w-4 text-brand-lavender" aria-hidden="true" />;
    case 'sfx-pack':
      return <Volume2 className="h-4 w-4 text-brand-lavender" aria-hidden="true" />;
    case 'ai-agents':
      return <Bot className="h-4 w-4 text-brand-lavender" aria-hidden="true" />;
  }
}

export const ToolsInstallerPanel: FC<ToolsInstallerPanelProps> = ({
  alwaysExpanded = false,
  onStatusSummaryChange
}) => {
  const [tools, setTools] = useState<ToolStatus[]>([]);
  const [progressMessages, setProgressMessages] = useState<Partial<Record<ToolId, string>>>(
    {}
  );
  const [antigravityInfo, setAntigravityInfo] =
    useState<AntigravityDetectionResult | null>(null);
  const [isDetectingAgy, setIsDetectingAgy] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isInstallingAll, setIsInstallingAll] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [hasInitializedCollapse, setHasInitializedCollapse] = useState(false);

  const isElectron = Boolean(window.lumacut);

  const checkAntigravity = useCallback(async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    setIsDetectingAgy(true);
    try {
      const detected = await bridge.detectAntigravity();
      setAntigravityInfo(detected);
    } finally {
      setIsDetectingAgy(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      setIsLoading(false);
      return;
    }

    try {
      const [list] = await Promise.all([
        bridge.getToolsStatus(),
        checkAntigravity()
      ]);
      setTools(list);
      const installed = list.filter((t) => t.state === 'installed').length;
      onStatusSummaryChange?.(installed, list.length);
      if (!hasInitializedCollapse && !alwaysExpanded && list.length > 0) {
        setExpanded(installed < list.length);
        setHasInitializedCollapse(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [alwaysExpanded, checkAntigravity, hasInitializedCollapse, onStatusSummaryChange]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge) {
      return undefined;
    }

    const unsubscribe = bridge.onToolProgress((event: ToolProgressEvent) => {
      setTools((prev) => {
        const next = prev.map((tool) => {
          if (tool.id !== event.id) {
            return tool;
          }
          return {
            ...tool,
            state: event.state,
            progressPct: event.progressPct,
            downloadedBytes: event.downloadedBytes,
            totalBytes: event.totalBytes,
            installedPath:
              event.installedPath !== undefined ? event.installedPath : tool.installedPath,
            version: event.version !== undefined ? event.version : tool.version,
            errorMessage:
              event.errorMessage !== undefined ? event.errorMessage : tool.errorMessage
          };
        });
        const installed = next.filter((t) => t.state === 'installed').length;
        onStatusSummaryChange?.(installed, next.length);
        return next;
      });

      if (event.message) {
        setProgressMessages((prev) => ({ ...prev, [event.id]: event.message }));
      }
    });

    return unsubscribe;
  }, [onStatusSummaryChange]);

  const handleInstallOne = async (toolId: ToolId) => {
    if (!window.lumacut) {
      return;
    }
    const updated = await window.lumacut.installTool(toolId);
    setTools((prev) => {
      const next = prev.map((item) => (item.id === toolId ? updated : item));
      const installed = next.filter((t) => t.state === 'installed').length;
      onStatusSummaryChange?.(installed, next.length);
      return next;
    });
  };

  const handleCancelOne = async (toolId: ToolId) => {
    if (!window.lumacut) {
      return;
    }
    await window.lumacut.cancelToolInstall(toolId);
  };

  const handleUninstallOne = async (toolId: ToolId) => {
    if (!window.lumacut) {
      return;
    }
    const updated = await window.lumacut.uninstallTool(toolId);
    setTools((prev) => {
      const next = prev.map((item) => (item.id === toolId ? updated : item));
      const installed = next.filter((t) => t.state === 'installed').length;
      onStatusSummaryChange?.(installed, next.length);
      return next;
    });
  };

  const handleInstallPendingSequentially = async () => {
    if (!window.lumacut || isInstallingAll) {
      return;
    }
    setIsInstallingAll(true);
    setExpanded(true);
    try {
      const pendingIds = tools
        .filter((tool) => tool.state !== 'installed')
        .map((tool) => tool.id);

      for (const toolId of pendingIds) {
        await handleInstallOne(toolId);
      }
    } finally {
      setIsInstallingAll(false);
    }
  };

  if (!isElectron) {
    return (
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 text-xs text-text-secondary">
        La instalación automática de herramientas (FFmpeg, Whisper, SFX y Guía IA) está
        disponible al abrir <strong className="text-text-primary">FWS Editor</strong> en la
        app de escritorio.
      </section>
    );
  }

  const installedCount = tools.filter((t) => t.state === 'installed').length;
  const totalCount = tools.length || 5;
  const allReady = tools.length > 0 && installedCount === totalCount;
  const anyInstalling = tools.some((t) => t.state === 'installing');

  return (
    <section
      aria-label="Centro de herramientas de edición"
      className="rounded-2xl border border-border-subtle bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-text-primary">
              Herramientas de Edición
            </h2>
            {allReady ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Listo para editar ({installedCount}/{totalCount})
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-brand-violet/25 bg-surface-elevated px-2.5 py-0.5 text-[11px] font-semibold text-brand-violet">
                {installedCount} de {totalCount} instaladas
              </span>
            )}
          </div>
          <p className="text-xs text-text-secondary">
            Instala uno por uno los motores locales y las 3 Skills de Guía IA para
            editar, transcribir y pulir tus videos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!allReady && !isLoading && (
            <button
              type="button"
              disabled={isInstallingAll || anyInstalling}
              onClick={() => void handleInstallPendingSequentially()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-violet/30 bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-brand-violet transition-colors hover:bg-brand-violet hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {isInstallingAll ? 'Instalando pendientes…' : 'Instalar pendientes'}
            </button>
          )}

          {!alwaysExpanded && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary"
            >
              {expanded ? (
                <>
                  Ocultar <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Ver herramientas <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {(alwaysExpanded || expanded) && (
        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {isLoading
            ? [1, 2, 3, 4, 5].map((item) => (
                <div
                  key={item}
                  className="h-32 animate-pulse rounded-2xl border border-border-subtle bg-canvas/70"
                />
              ))
            : tools.map((tool) => {
                const statusMsg = progressMessages[tool.id];
                const sizeLabel =
                  tool.estimatedSizeMb <= 1 ? '< 1 MB' : `~${tool.estimatedSizeMb} MB`;
                const isAiAgentsCard = tool.id === 'ai-agents';

                return (
                  <article
                    key={tool.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas/85 p-4 ${
                      isAiAgentsCard ? 'md:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface">
                          {renderToolIcon(tool.id)}
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-text-primary">
                              {tool.name}
                            </h3>
                            <span className="text-[11px] text-text-secondary">
                              {tool.technicalName} · {sizeLabel}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-text-secondary">
                            {tool.description}
                          </p>
                        </div>
                      </div>
                    </div>

                    {isAiAgentsCard && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle/70 bg-surface/70 px-3 py-2 text-[11px]">
                        <span className="text-text-secondary">
                          {antigravityInfo?.installed ? (
                            <span className="font-semibold text-brand-lavender">
                              Antigravity conectado en este equipo
                            </span>
                          ) : (
                            'Funciona con tu cuenta Google (Firebase AI Logic). Antigravity IDE/CLI es opcional.'
                          )}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isDetectingAgy}
                            onClick={() => void checkAntigravity()}
                            className="inline-flex items-center gap-1 text-text-secondary hover:text-text-primary disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isDetectingAgy ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            Re-detectar
                          </button>

                          {!antigravityInfo?.installed && (
                            <button
                              type="button"
                              onClick={() =>
                                void window.lumacut?.openExternalUrl(
                                  'https://antigravity.google'
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-brand-lavender hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              Descargar Antigravity
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {tool.state === 'installing' && (
                      <div className="flex flex-col gap-2">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                          <div
                            className="h-full rounded-full bg-brand-lavender transition-all duration-150"
                            style={{ width: `${Math.max(4, tool.progressPct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-text-secondary">
                          <span className="truncate">
                            {statusMsg ?? 'Descargando…'} · {tool.progressPct}%
                            {tool.totalBytes > 0
                              ? ` (${formatMb(tool.downloadedBytes)} / ${formatMb(tool.totalBytes)})`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCancelOne(tool.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-medium text-text-primary hover:border-brand-lavender/50"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}

                    {tool.state === 'installed' && (
                      <div className="flex items-center justify-between gap-2 border-t border-border-subtle/70 pt-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Instalado{tool.version ? ` · ${tool.version}` : ''}
                        </span>

                        <button
                          type="button"
                          onClick={() => void handleUninstallOne(tool.id)}
                          title={`Desinstalar ${tool.name}`}
                          aria-label={`Desinstalar ${tool.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:border-brand-lavender/45 hover:text-text-primary"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Quitar
                        </button>
                      </div>
                    )}

                    {tool.state === 'error' && (
                      <div className="flex flex-col gap-2 border-t border-border-subtle/70 pt-2.5">
                        <p className="inline-flex items-start gap-1.5 text-[11px] leading-snug text-amber-800">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{tool.errorMessage ?? 'No se pudo completar la instalación.'}</span>
                        </p>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => void handleInstallOne(tool.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-violet px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Reintentar
                          </button>
                        </div>
                      </div>
                    )}

                    {tool.state === 'not-installed' && (
                      <div className="flex items-center justify-end border-t border-border-subtle/70 pt-2.5">
                        <button
                          type="button"
                          disabled={isInstallingAll}
                          onClick={() => void handleInstallOne(tool.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-violet px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Instalar
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
        </div>
      )}
    </section>
  );
};
