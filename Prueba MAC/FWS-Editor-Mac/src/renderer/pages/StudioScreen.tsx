import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FC
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Monitor,
  Music,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wand2,
  X
} from 'lucide-react';
import {
  DEFAULT_BRAND_KITS,
  DEFAULT_MOTION_STORYBOARD,
  generateLocalMotionStoryboard
} from '@engine/motion/storyboard-generator';
import {
  VIRAL_CARD_CHAR_LIMITS,
  generateLocalViralCardsPlan,
  remapViralCardsToSegments
} from '@engine/motion/viral-cards-generator';
import { DEFAULT_SUBTITLE_PRESETS } from '@engine/presets/default-presets';
import { remapEditedTranscriptText } from '@engine/subtitles/transcript-editor';
import type {
  AspectRatio,
  AudioEnhancePreset,
  BackgroundMusicConfig,
  ClientBrandProfile,
  CompanyLogoConfig,
  CutPacing,
  ExportProgressEvent,
  ExportQuality,
  MotionDensity,
  MotionScene,
  MotionSceneKind,
  MotionSfxType,
  ProjectWorkspaceFile,
  ReactiveGraphicsConfig,
  ReframeMode,
  ReferenceAnalysisResult,
  SfxIntensity,
  SilenceAnalysisResult,
  SourceClip,
  SpeechSegment,
  StylePresetFile,
  SubtitlePreset,
  SubtitlePresetId,
  TranscriptDocument,
  VideoMetadata,
  ViralCardItem,
  ViralCardPosition,
  ViralCardPresetStyle,
  ViralCardTemplate,
  ViralCardsConfig
} from '@engine/types';
import type {
  AiEditorialReview,
  LumaProject,
  ToolStatus,
  UserProfile
} from '@shared/types';
import { AiDirectorPanel } from '../components/AiDirectorPanel';
import {
  AiPromptDialog,
  type AiPromptHistoryItem
} from '../components/AiPromptDialog';
import { CompanyLogoDialog } from '../components/CompanyLogoDialog';
import { LiveVideoPreview } from '../components/LiveVideoPreview';
import { StudioSidebar, type StudioStage } from '../components/StudioSidebar';
import { SubtitlePresetCard } from '../components/SubtitlePresetCard';
import { ToolsInstallerPanel } from '../components/ToolsInstallerPanel';
import { ViralStylePresetSelector } from '../components/ViralStylePresetSelector';
import {
  renderMotionOverlayForExport,
  renderSubjectCutoutForCenterBack
} from '../motion/overlay-exporter';
import {
  analyzeScriptToViralCards,
  applyAiChatEditToStoryboard,
  fixTranscriptSpellingWithAi,
  generateAiMotionStoryboard
} from '../services/ai-agents';
import { saveUserStylePreset } from '../services/presets';
import type { ProjectUpdatePatch } from '../services/projects';

interface StudioScreenProps {
  user: UserProfile;
  project: LumaProject;
  onBack: () => void;
  onUpdateProject: (projectId: string, patch: ProjectUpdatePatch) => Promise<void>;
  onOpenGuide: (step?: number) => void;
}

const AUTOSAVE_DEBOUNCE_MS = 400;
const EMPTY_SEGMENTS: SpeechSegment[] = [];

const DEFAULT_BACKGROUND_MUSIC_STATE: BackgroundMusicConfig = {
  filePath: null,
  fileName: null,
  volumePct: 18,
  autoDucking: true,
  fadeInSeconds: 0.8,
  fadeOutSeconds: 1.5,
  startOffsetSeconds: 0
};

const DEFAULT_REACTIVE_GRAPHICS_STATE: ReactiveGraphicsConfig = {
  enabled: true,
  showVoiceWave: true,
  intensity: 'dynamic',
  cues: []
};

const SCENE_KIND_LABELS: Record<MotionSceneKind, string> = {
  'behind-subject-title': 'Texto detrás de ti',
  'ui-checklist-window': 'Lista animada',
  'ui-chat-prompt': 'Ventana Chat IA',
  'floating-cards-cascade': 'Tarjetas cascada',
  'before-after-reveal': 'Antes / Después',
  'hand-drawn-arrow-callout': 'Flecha destacada',
  'cta-browser-card': 'Tarjeta cierre'
};

const VIRAL_TEMPLATE_LABELS: Record<ViralCardTemplate, string> = {
  metric_hero: 'Métrica Hero',
  trend_chart: 'Gráfico Tendencia',
  vs_split: 'Comparativa VS',
  step_list: 'Lista de Pasos',
  quote_callout: 'Cita / Concepto'
};

const DEFAULT_VIRAL_CARDS_STATE: ViralCardsConfig = {
  enabled: true,
  presetStyle: 'cyber-glass',
  subjectCutoutForCenterBack: true,
  cards: []
};

const DEFAULT_COMPANY_LOGO_STATE: CompanyLogoConfig = {
  filePath: null,
  fileName: null,
  enabled: true,
  corner: 'top-left',
  visibility: 'always',
  sizePct: 14,
  opacityPct: 92,
  backdrop: 'none'
};

interface UndoAiSnapshot {
  workspace: ProjectWorkspaceFile;
  presetId: SubtitlePresetId;
  cutPacing: CutPacing;
  reframeMode: ReframeMode;
  dynamicZoom: boolean;
}

function createDefaultWorkspaceState(): ProjectWorkspaceFile {
  return {
    version: 1,
    rawFolderPath: null,
    clips: [],
    assembledVideoPath: null,
    assembledSignature: null,
    audioEnhance: 'clean-voice',
    backgroundMusic: { ...DEFAULT_BACKGROUND_MUSIC_STATE },
    reactiveGraphics: { ...DEFAULT_REACTIVE_GRAPHICS_STATE, cues: [] },
    brandKit: { ...DEFAULT_BRAND_KITS[0] },
    motionStoryboard: { ...DEFAULT_MOTION_STORYBOARD, scenes: [] },
    viralCards: { ...DEFAULT_VIRAL_CARDS_STATE, cards: [] },
    companyLogo: { ...DEFAULT_COMPANY_LOGO_STATE },
    exportQuality: 'high',
    clientProfileId: null,
    silenceCutsEnabled: true,
    subtitlesEnabled: true
  };
}

export const StudioScreen: FC<StudioScreenProps> = ({
  user,
  project,
  onBack,
  onUpdateProject,
  onOpenGuide
}) => {
  const [presets, setPresets] = useState<SubtitlePreset[]>(DEFAULT_SUBTITLE_PRESETS);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );

  // Project draft state
  const [draftTitle, setDraftTitle] = useState(project.title);
  const [draftAspectRatio, setDraftAspectRatio] = useState<AspectRatio>(
    project.aspectRatio
  );
  const [draftPresetId, setDraftPresetId] = useState<SubtitlePresetId>(
    project.presetId
  );
  const [draftSourcePath, setDraftSourcePath] = useState<string | null>(
    project.localSourcePath
  );
  const [draftReframeMode, setDraftReframeMode] = useState<ReframeMode>(
    project.settings.reframeMode
  );
  const [draftCutPacing, setDraftCutPacing] = useState<CutPacing>(
    project.settings.cutPacing
  );
  const [draftDynamicZoom, setDraftDynamicZoom] = useState<boolean>(
    project.settings.dynamicZoom
  );
  const [draftSfxIntensity, setDraftSfxIntensity] = useState<SfxIntensity>(
    project.settings.sfxIntensity
  );

  // Media & Engine state
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(null);
  const [silenceAnalysis, setSilenceAnalysis] =
    useState<SilenceAnalysisResult | null>(null);
  const [transcript, setTranscript] = useState<TranscriptDocument | null>(null);
  const [transcriptDraftText, setTranscriptDraftText] = useState('');
  const [previewJumpCuts, setPreviewJumpCuts] = useState(true);
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{
    time: number;
    nonce: number;
  } | null>(null);

  // Workspace state (folder clips, assembled cache, audio enhance, music, live graphics)
  const [workspace, setWorkspace] = useState<ProjectWorkspaceFile>(() =>
    createDefaultWorkspaceState()
  );
  const [workspaceLoadedForId, setWorkspaceLoadedForId] = useState<string | null>(
    null
  );
  const [isScanningFolder, setIsScanningFolder] = useState(false);
  const [isGeneratingGraphics, setIsGeneratingGraphics] = useState(false);
  const [graphicsNotice, setGraphicsNotice] = useState<string | null>(null);
  const [isAnalyzingViralCards, setIsAnalyzingViralCards] = useState(false);
  const [viralCardsNotice, setViralCardsNotice] = useState<string | null>(null);
  const [editingViralCardId, setEditingViralCardId] = useState<string | null>(null);
  const [aiChatInput, setAiChatInput] = useState('');
  const [isApplyingChatEdit, setIsApplyingChatEdit] = useState(false);
  const [aiChatReply, setAiChatReply] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoDialogOpen, setLogoDialogOpen] = useState(false);
  const [aiPromptDialogOpen, setAiPromptDialogOpen] = useState(false);
  const [aiPromptHistory, setAiPromptHistory] = useState<AiPromptHistoryItem[]>([]);
  const [undoAiSnapshot, setUndoAiSnapshot] = useState<UndoAiSnapshot | null>(null);
  const [clientProfiles, setClientProfiles] = useState<ClientBrandProfile[]>([]);
  const [newClientName, setNewClientName] = useState('');
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [isFixingSpelling, setIsFixingSpelling] = useState(false);
  const [activeStage, setActiveStage] = useState<StudioStage>(1);
  const [stage3Tab, setStage3Tab] = useState<'brand' | 'ai' | 'audio'>('brand');
  const [captureCoverNonce, setCaptureCoverNonce] = useState(0);

  // Reference cloning state
  const [referenceResult, setReferenceResult] =
    useState<ReferenceAnalysisResult | null>(null);
  const [isAnalyzingRef, setIsAnalyzingRef] = useState(false);

  // Task progress & tools state
  const [isAnalyzingSource, setIsAnalyzingSource] = useState(false);
  const [analyzingMode, setAnalyzingMode] = useState<'silence' | 'subtitles' | 'both' | null>(
    null
  );
  const [isExporting, setIsExporting] = useState(false);
  const [engineProgress, setEngineProgress] = useState<ExportProgressEvent | null>(
    null
  );
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineWarning, setEngineWarning] = useState<string | null>(null);
  const [exportedPath, setExportedPath] = useState<string | null>(
    project.localOutputPath
  );
  const [presetSavedFeedback, setPresetSavedFeedback] = useState<string | null>(null);

  const [toolsStatus, setToolsStatus] = useState<ToolStatus[]>([]);
  const [toolsDialogOpen, setToolsDialogOpen] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [isDraggingSource, setIsDraggingSource] = useState(false);

  const toolsDialogRef = useRef<HTMLDialogElement>(null);
  const toolsDialogTitleId = useId();
  const aiDialogRef = useRef<HTMLDialogElement>(null);
  const aiDialogTitleId = useId();
  const pendingPatchRef = useRef<ProjectUpdatePatch>({});
  const debounceTimerRef = useRef<number | null>(null);
  const projectIdRef = useRef(project.id);
  const initialLocalSourceRef = useRef<string | null>(project.localSourcePath);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Sync project switches (always open on Etapa 1 so user chooses folder first)
  useEffect(() => {
    projectIdRef.current = project.id;
    initialLocalSourceRef.current = project.localSourcePath;
    setActiveStage(1);
    setStage3Tab('brand');
    setDraftTitle(project.title);
    setDraftAspectRatio(project.aspectRatio);
    setDraftPresetId(project.presetId);
    setDraftSourcePath(project.localSourcePath);
    setDraftReframeMode(project.settings.reframeMode);
    setDraftCutPacing(project.settings.cutPacing);
    setDraftDynamicZoom(project.settings.dynamicZoom);
    setDraftSfxIntensity(project.settings.sfxIntensity);
    setExportedPath(project.localOutputPath);
    setSilenceAnalysis(null);
    setTranscript(null);
    setTranscriptDraftText('');
    setReferenceResult(null);
    setEngineError(null);
    setEngineWarning(null);
    setWorkspace(createDefaultWorkspaceState());
    setWorkspaceLoadedForId(null);
    setGraphicsNotice(null);
    setPreviewCurrentTime(0);
    setSeekRequest(null);
    setAiPromptHistory([]);
    setUndoAiSnapshot(null);
    setEditingSceneId(null);
    pendingPatchRef.current = {};
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setSaveState('idle');
  }, [project.id]);

  // Load presets, tools status, and saved project assets from disk
  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }

    let active = true;

    void bridge.getSubtitlePresets().then((loaded) => {
      if (active && loaded.length > 0) {
        setPresets(loaded);
      }
    });

    void bridge.getToolsStatus().then((list) => {
      if (active) {
        setToolsStatus(list);
      }
    });

    void bridge
      .loadProjectAssets(project.id)
      .then(async (assets) => {
        if (!active) {
          return;
        }
        if (assets.transcript) {
          setTranscript(assets.transcript);
          setTranscriptDraftText(
            assets.transcript.words.map((w) => w.word).join(' ')
          );
        }

        if (assets.workspace) {
          setWorkspace(assets.workspace);
          if (
            assets.workspace.assembledVideoPath ||
            assets.workspace.clips.find((c) => c.enabled)?.path
          ) {
            setDraftSourcePath(
              assets.workspace.assembledVideoPath ??
                assets.workspace.clips.find((c) => c.enabled)?.path ??
                project.localSourcePath
            );
          }
          setWorkspaceLoadedForId(project.id);
          return;
        }

        // Seed workspace from initial localSourcePath (either a folder or a single video)
        const seededSourcePath = initialLocalSourceRef.current;
        if (seededSourcePath) {
          try {
            const inspection = await bridge.inspectSourcePath(seededSourcePath);
            if (!active) {
              return;
            }
            if (inspection.kind === 'folder') {
              const scan = await bridge.scanVideoFolder(inspection.path);
              if (!active) {
                return;
              }
              const seeded: ProjectWorkspaceFile = {
                ...createDefaultWorkspaceState(),
                rawFolderPath: scan.folderPath,
                clips: scan.clips
              };
              setWorkspace(seeded);
              if (scan.clips.length > 0) {
                setDraftSourcePath(scan.clips[0].path);
              }
              setWorkspaceLoadedForId(project.id);
              return;
            }
            if (inspection.kind === 'file') {
              let singleClip: SourceClip = {
                id: 'clip-initial',
                path: inspection.path,
                fileName:
                  inspection.path.split(/[\\/]/).pop() ?? inspection.path,
                durationSeconds: 0,
                width: 1080,
                height: 1920,
                hasAudio: true,
                orientation: 'vertical',
                enabled: true
              };
              try {
                const meta = await bridge.probeVideo(inspection.path);
                singleClip = {
                  ...singleClip,
                  durationSeconds: meta.durationSeconds,
                  width: meta.width,
                  height: meta.height,
                  hasAudio: meta.hasAudio,
                  orientation: meta.orientation
                };
              } catch {
                // ffprobe may not be installed yet
              }
              if (!active) {
                return;
              }
              setWorkspace({
                ...createDefaultWorkspaceState(),
                clips: [singleClip]
              });
              setWorkspaceLoadedForId(project.id);
              return;
            }
          } catch {
            // ignore inspection errors
          }
        }

        setWorkspaceLoadedForId(project.id);
      })
      .catch(() => {
        if (active) {
          setWorkspaceLoadedForId(project.id);
        }
      });

    const unsubProgress = bridge.onEngineProgress((event) => {
      if (event.projectId === projectIdRef.current) {
        setEngineProgress(event);
      }
    });

    return () => {
      active = false;
      unsubProgress();
    };
  }, [project.id]);

  // Persist workspace to local project-workspace.json whenever modified
  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge || workspaceLoadedForId !== project.id) {
      return;
    }
    const timer = window.setTimeout(() => {
      void bridge.saveProjectWorkspace(project.id, workspace).catch(() => {});
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [workspace, project.id, workspaceLoadedForId]);

  // Authorize background music file for <audio src="fws-media://...">
  useEffect(() => {
    const bridge = window.lumacut;
    const musicPath = workspace.backgroundMusic.filePath;
    if (!bridge || !musicPath) {
      setMusicUrl(null);
      return;
    }
    let active = true;
    void bridge
      .authorizeMediaFile(musicPath)
      .then((url) => {
        if (active) {
          setMusicUrl(url);
        }
      })
      .catch(() => {
        if (active) {
          setMusicUrl(null);
        }
      });
    return () => {
      active = false;
    };
  }, [workspace.backgroundMusic.filePath]);

  // Keep live preview jump-cuts synced with workspace.silenceCutsEnabled
  useEffect(() => {
    setPreviewJumpCuts(workspace.silenceCutsEnabled);
  }, [workspace.silenceCutsEnabled]);

  // Authorize company logo file
  useEffect(() => {
    const bridge = window.lumacut;
    const logoPath = workspace.companyLogo.filePath;
    if (!bridge || !logoPath) {
      setLogoUrl(null);
      return;
    }
    let active = true;
    void bridge
      .authorizeMediaFile(logoPath)
      .then((url) => {
        if (active) {
          setLogoUrl(url);
        }
      })
      .catch(() => {
        if (active) {
          setLogoUrl(null);
        }
      });
    return () => {
      active = false;
    };
  }, [workspace.companyLogo.filePath]);

  // Load saved Client / Brand profiles
  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    let active = true;
    void bridge
      .listClientProfiles()
      .then((list) => {
        if (active) {
          setClientProfiles(list);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const enabledClips = workspace.clips.filter((c) => c.enabled);
  const firstEnabledClipPath = enabledClips[0]?.path ?? null;
  const effectivePreviewSourcePath =
    enabledClips.length >= 2 && workspace.assembledVideoPath
      ? workspace.assembledVideoPath
      : firstEnabledClipPath ?? draftSourcePath;

  const ffmpegReady =
    toolsStatus.find((t) => t.id === 'ffmpeg')?.state === 'installed';
  const whisperReady =
    toolsStatus.find((t) => t.id === 'whisper-engine')?.state === 'installed' &&
    toolsStatus.find((t) => t.id === 'whisper-model')?.state === 'installed';
  const aiSkillsReady =
    toolsStatus.find((t) => t.id === 'ai-agents')?.state === 'installed';
  const installedCount = toolsStatus.filter((t) => t.state === 'installed').length;
  const totalToolsCount = toolsStatus.length || 5;

  // Authorize local media file for <video src="fws-media://...">
  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge || !effectivePreviewSourcePath) {
      setMediaUrl(null);
      setVideoMetadata(null);
      return;
    }

    let active = true;
    void bridge.authorizeMediaFile(effectivePreviewSourcePath).then((url) => {
      if (active) {
        setMediaUrl(url);
      }
    });

    void bridge
      .probeVideo(effectivePreviewSourcePath)
      .then((meta) => {
        if (active) {
          setVideoMetadata(meta);
        }
      })
      .catch(() => {
        // FFprobe may not be installed yet; ignore silently
      });

    if (ffmpegReady) {
      void bridge
        .ensureProjectThumbnail(project.id, effectivePreviewSourcePath)
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [effectivePreviewSourcePath, project.id, ffmpegReady]);

  // Manage tools dialog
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
    const handleClose = () => {
      dialog.returnValue = '';
      setToolsDialogOpen(false);
      void window.lumacut?.getToolsStatus().then(setToolsStatus);
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // Manage AI Director dialog
  useEffect(() => {
    const dialog = aiDialogRef.current;
    if (!dialog) {
      return;
    }
    if (aiDialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!aiDialogOpen && dialog.open) {
      dialog.close();
    }
  }, [aiDialogOpen]);

  useEffect(() => {
    const dialog = aiDialogRef.current;
    if (!dialog) {
      return;
    }
    const handleClose = () => {
      dialog.returnValue = '';
      setAiDialogOpen(false);
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const flushPendingChanges = useCallback(async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const patchToSave = pendingPatchRef.current;
    if (Object.keys(patchToSave).length === 0) {
      return;
    }
    pendingPatchRef.current = {};
    setSaveState('saving');

    try {
      await onUpdateProject(projectIdRef.current, patchToSave);
      setSaveState('saved');
    } catch {
      pendingPatchRef.current = { ...patchToSave, ...pendingPatchRef.current };
      setSaveState('error');
    }
  }, [onUpdateProject]);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      void window.lumacut?.cancelEngineTask(projectIdRef.current);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (Object.keys(pendingPatchRef.current).length > 0) {
        const remaining = pendingPatchRef.current;
        pendingPatchRef.current = {};
        void onUpdateProject(projectIdRef.current, remaining).catch(() => {});
      }
    };
  }, [onUpdateProject]);

  const queuePatch = (patch: ProjectUpdatePatch) => {
    pendingPatchRef.current = {
      ...pendingPatchRef.current,
      ...patch,
      ...(patch.settings
        ? {
            settings: {
              ...pendingPatchRef.current.settings,
              ...patch.settings
            }
          }
        : {})
    };
    setSaveState('saving');

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      void flushPendingChanges();
    }, AUTOSAVE_DEBOUNCE_MS);
  };

  const activePreset =
    presets.find((item) => item.id === draftPresetId) ?? presets[0];

  const appendClipFromFilePath = async (filePath: string) => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    let meta: VideoMetadata | null = null;
    try {
      meta = await bridge.probeVideo(filePath);
    } catch {
      // ffprobe may not be ready
    }
    const newClip: SourceClip = {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      path: filePath,
      fileName: filePath.split(/[\\/]/).pop() ?? filePath,
      durationSeconds: meta?.durationSeconds ?? 0,
      width: meta?.width ?? 1080,
      height: meta?.height ?? 1920,
      hasAudio: meta?.hasAudio ?? true,
      orientation: meta?.orientation ?? 'vertical',
      enabled: true
    };
    setWorkspace((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
      assembledVideoPath: null,
      assembledSignature: null
    }));
    setDraftSourcePath((prev) => prev ?? filePath);
    setSilenceAnalysis(null);
    setTranscript(null);
    setTranscriptDraftText('');
    setEngineError(null);
    setEngineWarning(null);
    if (!project.localSourcePath && workspace.clips.length === 0) {
      queuePatch({ localSourcePath: filePath });
    }
  };

  const applyScannedFolder = (
    folderPath: string,
    scannedClips: SourceClip[],
    preserveExistingOrder = false
  ) => {
    setWorkspace((prev) => {
      let nextClips = scannedClips;
      if (preserveExistingOrder && prev.clips.length > 0) {
        const scannedByPath = new Map(scannedClips.map((c) => [c.path, c]));
        const kept: SourceClip[] = [];
        for (const old of prev.clips) {
          const fresh = scannedByPath.get(old.path);
          if (fresh) {
            kept.push({ ...fresh, id: old.id, enabled: old.enabled });
            scannedByPath.delete(old.path);
          }
        }
        nextClips = [...kept, ...Array.from(scannedByPath.values())];
      }
      return {
        ...prev,
        rawFolderPath: folderPath,
        clips: nextClips,
        assembledVideoPath: null,
        assembledSignature: null
      };
    });

    if (scannedClips.length > 0) {
      setDraftSourcePath(scannedClips[0].path);
    }
    setSilenceAnalysis(null);
    setTranscript(null);
    setTranscriptDraftText('');
    setEngineError(null);
    setEngineWarning(null);
    queuePatch({ localSourcePath: folderPath });
  };

  const handlePickSourceFolder = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    const chosenFolder = await bridge.pickSourceFolder();
    if (!chosenFolder) {
      return;
    }
    setIsScanningFolder(true);
    setEngineError(null);
    try {
      const scan = await bridge.scanVideoFolder(chosenFolder);
      applyScannedFolder(scan.folderPath, scan.clips, false);
      if (scan.clips.length === 0) {
        setEngineWarning(
          'La carpeta seleccionada no contiene videos (.mp4, .mov, .mkv, .webm).'
        );
      }
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handleRefreshFolder = async () => {
    const bridge = window.lumacut;
    if (!bridge || !workspace.rawFolderPath) {
      return;
    }
    setIsScanningFolder(true);
    setEngineError(null);
    try {
      const scan = await bridge.scanVideoFolder(workspace.rawFolderPath);
      applyScannedFolder(scan.folderPath, scan.clips, true);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handlePickSourceVideo = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    const chosen = await bridge.pickVideoFile();
    if (chosen) {
      await appendClipFromFilePath(chosen);
    }
  };

  const handleDropSource = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingSource(false);
    const bridge = window.lumacut;
    const files = Array.from(event.dataTransfer.files ?? []);
    if (!bridge || files.length === 0) {
      return;
    }

    for (const file of files) {
      const localPath = bridge.getPathForFile(file);
      if (!localPath) {
        continue;
      }
      try {
        const inspection = await bridge.inspectSourcePath(localPath);
        if (inspection.kind === 'folder') {
          const scan = await bridge.scanVideoFolder(inspection.path);
          applyScannedFolder(scan.folderPath, scan.clips, false);
          return;
        }
        if (inspection.kind === 'file') {
          await appendClipFromFilePath(inspection.path);
        }
      } catch {
        // ignore invalid drop entry
      }
    }
  };

  const handleMoveClip = (index: number, delta: -1 | 1) => {
    setWorkspace((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.clips.length) {
        return prev;
      }
      const next = [...prev.clips];
      [next[index], next[target]] = [next[target], next[index]];
      return {
        ...prev,
        clips: next,
        assembledVideoPath: null,
        assembledSignature: null
      };
    });
  };

  const handleToggleClip = (clipId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, enabled: !c.enabled } : c
      ),
      assembledVideoPath: null,
      assembledSignature: null
    }));
  };

  const handleRemoveClip = (clipId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== clipId),
      assembledVideoPath: null,
      assembledSignature: null
    }));
  };

  const handleAnalyzeAndTranscribe = async (options?: {
    pacingOverride?: CutPacing;
    runSilenceAnalysis?: boolean;
    runTranscription?: boolean;
  }) => {
    const bridge = window.lumacut;
    const activeClips = workspace.clips.filter((c) => c.enabled);
    const fallbackInput = effectivePreviewSourcePath;
    if (!bridge || (!fallbackInput && activeClips.length === 0)) {
      return;
    }

    const runSilenceAnalysis = options?.runSilenceAnalysis ?? true;
    const runTranscription = options?.runTranscription ?? true;
    const nextMode: 'silence' | 'subtitles' | 'both' =
      runSilenceAnalysis && runTranscription
        ? 'both'
        : runSilenceAnalysis
          ? 'silence'
          : 'subtitles';

    setEngineError(null);
    setEngineWarning(null);
    setAnalyzingMode(nextMode);
    setIsAnalyzingSource(true);

    try {
      const result = await bridge.analyzeAndTranscribe({
        projectId: project.id,
        inputPath: fallbackInput ?? activeClips[0].path,
        pacing: options?.pacingOverride ?? draftCutPacing,
        clips: activeClips,
        aspectRatio: draftAspectRatio,
        reframeMode: draftReframeMode,
        existingSignature: workspace.assembledSignature,
        graphicsIntensity: workspace.reactiveGraphics.intensity,
        runSilenceAnalysis,
        runTranscription
      });

      setDraftSourcePath(result.effectiveSourcePath);
      setVideoMetadata(result.metadata);
      if (result.silenceAnalysis) {
        setSilenceAnalysis(result.silenceAnalysis);
      }
      setWorkspace((prev) => ({
        ...prev,
        assembledVideoPath:
          activeClips.length >= 2 ? result.effectiveSourcePath : null,
        assembledSignature: result.assembledSignature,
        reactiveGraphics: {
          ...prev.reactiveGraphics,
          cues:
            result.graphicCues.length > 0
              ? result.graphicCues
              : prev.reactiveGraphics.cues
        },
        motionStoryboard: {
          ...prev.motionStoryboard,
          scenes:
            result.motionScenes && result.motionScenes.length > 0
              ? result.motionScenes
              : prev.motionStoryboard.scenes
        }
      }));

      if (result.transcript) {
        setTranscript(result.transcript);
        setTranscriptDraftText(
          result.transcript.words.map((w) => w.word).join(' ')
        );
      }
      if (result.warningMessage) {
        setEngineWarning(result.warningMessage);
      }
      if (result.transcriptPath) {
        queuePatch({ localTranscriptPath: result.transcriptPath });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('TASK_CANCELLED')) {
        setEngineError(msg);
      }
    } finally {
      setIsAnalyzingSource(false);
      setAnalyzingMode(null);
    }
  };

  const handlePickBackgroundMusic = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    try {
      const chosenAudio = await bridge.pickAudioFile();
      if (!chosenAudio) {
        return;
      }
      const audioName = chosenAudio.split(/[\\/]/).pop() ?? chosenAudio;
      setWorkspace((prev) => ({
        ...prev,
        backgroundMusic: {
          ...prev.backgroundMusic,
          filePath: chosenAudio,
          fileName: audioName
        }
      }));
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo cargar la música seleccionada.'
      );
    }
  };

  const handleGenerateAiGraphics = async () => {
    if (!transcript || transcript.words.length === 0) {
      setEngineError(
        'Primero procesa tu video para generar la transcripción y las escenas sincronizadas.'
      );
      return;
    }
    setIsGeneratingGraphics(true);
    setGraphicsNotice(null);
    setEngineError(null);
    try {
      const res = await generateAiMotionStoryboard(
        transcript,
        draftTitle,
        draftAspectRatio,
        workspace.motionStoryboard.density,
        workspace.motionStoryboard.breathingSeconds
      );
      setWorkspace((prev) => ({
        ...prev,
        motionStoryboard: {
          ...prev.motionStoryboard,
          enabled: true,
          scenes: res.scenes
        }
      }));
      setGraphicsNotice(
        res.source === 'firebase-ai-logic'
          ? `${res.scenes.length} escenas creadas con Gemini (${res.modelUsed}).`
          : `${res.scenes.length} escenas creadas según lo que dices.`
      );
      window.setTimeout(() => setGraphicsNotice(null), 4000);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGeneratingGraphics(false);
    }
  };

  const handleGenerateLocalGraphics = () => {
    if (!transcript || transcript.words.length === 0) {
      setEngineError(
        'Primero ejecuta "Procesar: Cortes + Subtítulos + Gráficos" para tener la transcripción.'
      );
      return;
    }
    const scenes = generateLocalMotionStoryboard(
      transcript,
      workspace.motionStoryboard.density,
      workspace.motionStoryboard.breathingSeconds
    );
    setWorkspace((prev) => ({
      ...prev,
      motionStoryboard: {
        ...prev.motionStoryboard,
        enabled: true,
        scenes
      }
    }));
    setGraphicsNotice(`${scenes.length} escenas automáticas aplicadas.`);
    window.setTimeout(() => setGraphicsNotice(null), 3000);
  };

  const handleAddGraphicCueHere = () => {
    const start = Number(Math.max(0, previewCurrentTime).toFixed(2));
    const end = Number((start + 2.6).toFixed(2));
    const newScene: MotionScene = {
      id: `manual-scene-${Date.now()}`,
      kind: start < 3 ? 'behind-subject-title' : 'ui-checklist-window',
      start,
      end,
      side: start < 3 ? 'full' : 'left',
      badge: 'DESTACADO',
      headline: start < 3 ? 'IMPACTO' : 'Punto clave del video',
      items: ['Idea principal', 'Paso claro', 'Resultado real'],
      pillLabel: 'CON TU ESTILO',
      useSubjectCutout: start < 3,
      sfx: 'pop',
      triggerPhrase: ''
    };
    setWorkspace((prev) => ({
      ...prev,
      motionStoryboard: {
        ...prev.motionStoryboard,
        enabled: true,
        scenes: [...prev.motionStoryboard.scenes, newScene].sort(
          (a, b) => a.start - b.start
        )
      }
    }));
  };

  const handleUpdateGraphicHeadline = (sceneId: string, headline: string) => {
    setWorkspace((prev) => ({
      ...prev,
      motionStoryboard: {
        ...prev.motionStoryboard,
        scenes: prev.motionStoryboard.scenes.map((s) =>
          s.id === sceneId ? { ...s, headline: headline.slice(0, 40) } : s
        )
      }
    }));
  };

  const handleUpdateSceneField = (
    sceneId: string,
    patch: Partial<MotionScene>
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      motionStoryboard: {
        ...prev.motionStoryboard,
        scenes: prev.motionStoryboard.scenes.map((s) =>
          s.id === sceneId ? { ...s, ...patch } : s
        )
      }
    }));
  };

  const handleRemoveGraphicCue = (sceneId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      motionStoryboard: {
        ...prev.motionStoryboard,
        scenes: prev.motionStoryboard.scenes.filter((s) => s.id !== sceneId)
      }
    }));
  };

  const handleAnalyzeViralCardsWithAi = async () => {
    setIsAnalyzingViralCards(true);
    setViralCardsNotice(null);
    setEngineError(null);
    try {
      const res = await analyzeScriptToViralCards(
        transcript,
        draftTitle,
        workspace.viralCards.presetStyle,
        draftAspectRatio
      );
      setWorkspace((prev) => ({
        ...prev,
        viralCards: {
          ...prev.viralCards,
          enabled: true,
          presetStyle: res.plan.preset_style,
          cards: res.plan.cards
        }
      }));
      setViralCardsNotice(
        res.source === 'firebase-ai-logic'
          ? `${res.plan.cards.length} tarjetas virales generadas con Gemini (${res.modelUsed}).`
          : `${res.plan.cards.length} tarjetas generadas del guion.`
      );
      window.setTimeout(() => setViralCardsNotice(null), 4000);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzingViralCards(false);
    }
  };

  const handleGenerateLocalViralCards = () => {
    const plan = generateLocalViralCardsPlan(
      transcript,
      workspace.viralCards.presetStyle,
      draftTitle
    );
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        enabled: true,
        cards: plan.cards
      }
    }));
    setViralCardsNotice(`${plan.cards.length} tarjetas listas con estilo ${workspace.viralCards.presetStyle}.`);
    window.setTimeout(() => setViralCardsNotice(null), 3500);
  };

  const handleAddViralCardHere = () => {
    const startSec = Number(Math.max(0.2, previewCurrentTime).toFixed(2));
    const card: ViralCardItem = {
      id: `card_${Date.now().toString(36)}`,
      template: 'quote_callout',
      start_sec: startSec,
      duration_sec: 3.0,
      position: 'right',
      data: {
        tag: 'CONCEPTO CLAVE',
        headline: 'Idea de alto impacto',
        body: 'Renderizado transparente sincronizado con tu voz.'
      }
    };
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        enabled: true,
        cards: [...prev.viralCards.cards, card].sort(
          (a, b) => a.start_sec - b.start_sec
        )
      }
    }));
    setEditingViralCardId(card.id);
  };

  const handleUpdateViralCardMeta = (
    cardId: string,
    patch: { position?: ViralCardPosition; start_sec?: number; duration_sec?: number }
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        cards: prev.viralCards.cards.map((c) =>
          c.id === cardId ? { ...c, ...patch } : c
        )
      }
    }));
  };

  const handleChangeViralCardTemplate = (
    cardId: string,
    nextTemplate: ViralCardTemplate
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        cards: prev.viralCards.cards.map((c): ViralCardItem => {
          if (c.id !== cardId || c.template === nextTemplate) {
            return c;
          }
          if (nextTemplate === 'metric_hero') {
            return {
              id: c.id,
              template: 'metric_hero',
              start_sec: c.start_sec,
              duration_sec: c.duration_sec,
              position: c.position,
              data: {
                eyebrow: 'TASA DE RETENCIÓN',
                value: 85,
                prefix: '+',
                suffix: '%',
                caption: 'En los primeros 3 segundos'
              }
            };
          }
          if (nextTemplate === 'trend_chart') {
            return {
              id: c.id,
              template: 'trend_chart',
              start_sec: c.start_sec,
              duration_sec: c.duration_sec,
              position: c.position,
              data: {
                title: 'Crecimiento Mensual',
                points: [12, 28, 45, 92],
                labels: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'],
                highlight_value: '92K'
              }
            };
          }
          if (nextTemplate === 'vs_split') {
            return {
              id: c.id,
              template: 'vs_split',
              start_sec: c.start_sec,
              duration_sec: c.duration_sec,
              position: 'center-back',
              data: {
                left_label: 'Edición Manual',
                left_sub: '4 horas por reel',
                right_label: 'Flujo con IA',
                right_sub: '15 minutos',
                winner: 'right'
              }
            };
          }
          if (nextTemplate === 'step_list') {
            return {
              id: c.id,
              template: 'step_list',
              start_sec: c.start_sec,
              duration_sec: Math.max(3.6, c.duration_sec),
              position: c.position,
              data: {
                title: '3 Claves Virales',
                items: [
                  { text: 'Gancho visual en 2s', at_offset: 0.2 },
                  { text: 'Profundidad de capas', at_offset: 1.2 },
                  { text: 'Ritmo dinámico', at_offset: 2.2 }
                ]
              }
            };
          }
          return {
            id: c.id,
            template: 'quote_callout',
            start_sec: c.start_sec,
            duration_sec: c.duration_sec,
            position: c.position,
            data: {
              tag: 'CONCEPTO CLAVE',
              headline: 'Motion Graphics como Código',
              body: 'Renderizado web transparente sobre el sujeto.'
            }
          };
        })
      }
    }));
  };

  const handleUpdateViralCardData = (
    cardId: string,
    nextData: ViralCardItem['data']
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        cards: prev.viralCards.cards.map((c) =>
          c.id === cardId ? ({ ...c, data: nextData } as ViralCardItem) : c
        )
      }
    }));
  };

  const handleRemoveViralCard = (cardId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      viralCards: {
        ...prev.viralCards,
        cards: prev.viralCards.cards.filter((c) => c.id !== cardId)
      }
    }));
  };

  const executeAiPromptRequest = async (promptText: string) => {
    const prompt = promptText.trim();
    if (!prompt) {
      return;
    }

    setUndoAiSnapshot({
      workspace: structuredClone(workspace),
      presetId: draftPresetId,
      cutPacing: draftCutPacing,
      reframeMode: draftReframeMode,
      dynamicZoom: draftDynamicZoom
    });

    setIsApplyingChatEdit(true);
    setEngineError(null);
    try {
      const res = await applyAiChatEditToStoryboard(
        prompt,
        workspace.brandKit,
        workspace.motionStoryboard,
        transcript,
        draftTitle,
        draftAspectRatio
      );

      const settingsPatch = res.projectSettingsPatch ?? {};
      const nextPreset = settingsPatch.presetId ?? draftPresetId;
      const nextPacing = settingsPatch.cutPacing ?? draftCutPacing;
      const nextReframe = settingsPatch.reframeMode ?? draftReframeMode;
      const nextZoom = settingsPatch.dynamicZoom ?? draftDynamicZoom;

      if (settingsPatch.presetId) setDraftPresetId(nextPreset);
      if (settingsPatch.cutPacing) setDraftCutPacing(nextPacing);
      if (settingsPatch.reframeMode) setDraftReframeMode(nextReframe);
      if (typeof settingsPatch.dynamicZoom === 'boolean') {
        setDraftDynamicZoom(nextZoom);
      }

      if (
        settingsPatch.presetId ||
        settingsPatch.cutPacing ||
        settingsPatch.reframeMode ||
        typeof settingsPatch.dynamicZoom === 'boolean'
      ) {
        queuePatch({
          presetId: nextPreset,
          settings: {
            cutPacing: nextPacing,
            reframeMode: nextReframe,
            dynamicZoom: nextZoom,
            sfxIntensity: draftSfxIntensity
          }
        });
      }

      setWorkspace((prev) => ({
        ...prev,
        audioEnhance: settingsPatch.audioEnhance ?? prev.audioEnhance,
        backgroundMusic: {
          ...prev.backgroundMusic,
          volumePct:
            settingsPatch.musicVolumePct ?? prev.backgroundMusic.volumePct
        },
        companyLogo: {
          ...prev.companyLogo,
          visibility:
            settingsPatch.logoVisibility ?? prev.companyLogo.visibility
        },
        brandKit: {
          ...prev.brandKit,
          ...(res.brandKitPatch ?? {})
        },
        motionStoryboard: {
          ...prev.motionStoryboard,
          breathingSeconds:
            res.breathingSeconds ?? prev.motionStoryboard.breathingSeconds,
          scenes: res.scenes
        }
      }));

      setAiChatReply(res.reply);
      setAiPromptHistory((prev) => [
        ...prev,
        {
          id: `req-${Date.now()}`,
          prompt,
          reply: res.reply,
          modelUsed: res.modelUsed,
          source: res.source
        }
      ]);
      setAiChatInput('');
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsApplyingChatEdit(false);
    }
  };

  const handleAiChatEdit = async () => {
    await executeAiPromptRequest(aiChatInput);
  };

  const handleUndoLastAi = () => {
    if (!undoAiSnapshot) {
      return;
    }
    setWorkspace(undoAiSnapshot.workspace);
    setDraftPresetId(undoAiSnapshot.presetId);
    setDraftCutPacing(undoAiSnapshot.cutPacing);
    setDraftReframeMode(undoAiSnapshot.reframeMode);
    setDraftDynamicZoom(undoAiSnapshot.dynamicZoom);
    queuePatch({
      presetId: undoAiSnapshot.presetId,
      settings: {
        cutPacing: undoAiSnapshot.cutPacing,
        reframeMode: undoAiSnapshot.reframeMode,
        dynamicZoom: undoAiSnapshot.dynamicZoom,
        sfxIntensity: draftSfxIntensity
      }
    });
    setAiChatReply('Último cambio de la IA deshecho.');
    setUndoAiSnapshot(null);
  };

  const handlePickCompanyLogo = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    try {
      const chosen = await bridge.pickImageFile();
      if (!chosen) {
        return;
      }
      const fileName = chosen.split(/[\\/]/).pop() ?? chosen;
      setWorkspace((prev) => ({
        ...prev,
        companyLogo: {
          ...prev.companyLogo,
          filePath: chosen,
          fileName,
          enabled: true
        }
      }));
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen del logo.'
      );
    }
  };

  const handleSaveAsClientProfile = async () => {
    const bridge = window.lumacut;
    const trimmed = newClientName.trim();
    if (!bridge || !trimmed) {
      return;
    }
    try {
      const existing = clientProfiles.find(
        (c) => c.name.toLowerCase() === trimmed.toLowerCase()
      );
      const profile: ClientBrandProfile = {
        id: existing?.id ?? `client-${Date.now()}`,
        name: trimmed,
        brandKit: { ...workspace.brandKit },
        companyLogo: { ...workspace.companyLogo },
        presetId: draftPresetId,
        audioEnhance: workspace.audioEnhance,
        defaultMusicPath: workspace.backgroundMusic.filePath,
        defaultMusicName: workspace.backgroundMusic.fileName,
        updatedAt: new Date().toISOString()
      };
      const updated = await bridge.saveClientProfile(profile);
      setClientProfiles(updated);
      setWorkspace((prev) => ({ ...prev, clientProfileId: profile.id }));
      setNewClientName('');
      setPresetSavedFeedback(`Marca "${profile.name}" guardada para futuros videos.`);
      window.setTimeout(() => setPresetSavedFeedback(null), 3000);
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo guardar el perfil del cliente.'
      );
    }
  };

  const handleApplyClientProfile = (profile: ClientBrandProfile) => {
    setDraftPresetId(profile.presetId);
    queuePatch({ presetId: profile.presetId });
    setWorkspace((prev) => ({
      ...prev,
      clientProfileId: profile.id,
      brandKit: { ...profile.brandKit },
      companyLogo: { ...profile.companyLogo },
      audioEnhance: profile.audioEnhance,
      backgroundMusic: profile.defaultMusicPath
        ? {
            ...prev.backgroundMusic,
            filePath: profile.defaultMusicPath,
            fileName: profile.defaultMusicName
          }
        : prev.backgroundMusic
    }));
    setPresetSavedFeedback(`Marca "${profile.name}" aplicada al proyecto.`);
    window.setTimeout(() => setPresetSavedFeedback(null), 3000);
  };

  const handleDeleteClientProfile = async (profileId: string) => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    try {
      const updated = await bridge.deleteClientProfile(profileId);
      setClientProfiles(updated);
      setWorkspace((prev) => ({
        ...prev,
        clientProfileId:
          prev.clientProfileId === profileId ? null : prev.clientProfileId
      }));
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo eliminar el perfil del cliente.'
      );
    }
  };

  const handleSaveCoverPng = async (pngBytes: Uint8Array) => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    try {
      const saved = await bridge.saveCoverPng(
        `${draftTitle || 'FWS'}-${draftAspectRatio.replace(':', 'x')}`,
        pngBytes
      );
      if (saved) {
        setPresetSavedFeedback('Portada PNG guardada con éxito.');
        window.setTimeout(() => setPresetSavedFeedback(null), 3000);
        await bridge.showItemInFolder(saved);
      }
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFixTranscriptSpelling = async () => {
    const bridge = window.lumacut;
    if (!bridge || !transcript) {
      return;
    }
    setIsFixingSpelling(true);
    setEngineError(null);
    try {
      const activeClient = clientProfiles.find(
        (c) => c.id === workspace.clientProfileId
      );
      const res = await fixTranscriptSpellingWithAi(
        transcript,
        draftTitle,
        activeClient?.name
      );
      setTranscript(res.transcript);
      setTranscriptDraftText(
        res.transcript.words.map((w) => w.word).join(' ')
      );
      const savedPath = await bridge.saveTranscriptFile(project.id, res.transcript);
      queuePatch({ localTranscriptPath: savedPath });
      setPresetSavedFeedback(
        res.fixedCount > 0
          ? `Se corrigieron ${res.fixedCount} palabras/tildes con IA.`
          : 'Los subtítulos ya tienen buena ortografía.'
      );
      window.setTimeout(() => setPresetSavedFeedback(null), 3000);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsFixingSpelling(false);
    }
  };

  const handleAnalyzeReference = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }

    const refPath = await bridge.pickVideoFile();
    if (!refPath) {
      return;
    }

    setIsAnalyzingRef(true);
    setEngineError(null);
    try {
      const refInfo = await bridge.analyzeReferenceVideo(refPath);
      setReferenceResult(refInfo);
      setDraftAspectRatio(refInfo.aspectRatio);
      setDraftCutPacing(refInfo.recommendedPacing);
      queuePatch({
        aspectRatio: refInfo.aspectRatio,
        settings: {
          reframeMode: draftReframeMode,
          cutPacing: refInfo.recommendedPacing,
          dynamicZoom: draftDynamicZoom,
          sfxIntensity: draftSfxIntensity
        }
      });
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzingRef(false);
    }
  };

  const handleSaveTranscriptEdits = async () => {
    const bridge = window.lumacut;
    if (!bridge || !transcript) {
      return;
    }

    const editedTokens = transcriptDraftText.trim().split(/\s+/).filter(Boolean);
    if (editedTokens.length === 0) {
      return;
    }

    try {
      const nextDoc = remapEditedTranscriptText(transcript, transcriptDraftText);
      setTranscript(nextDoc);
      const savedPath = await bridge.saveTranscriptFile(project.id, nextDoc);
      queuePatch({ localTranscriptPath: savedPath });
      setPresetSavedFeedback('Subtítulos actualizados en transcript.json');
      window.setTimeout(() => setPresetSavedFeedback(null), 2500);
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo guardar transcript.json'
      );
    }
  };

  const buildCurrentStylePresetFile = (): StylePresetFile => ({
    version: 1,
    presetId: draftPresetId,
    cutPacing: draftCutPacing,
    reframeMode: draftReframeMode,
    dynamicZoom: draftDynamicZoom,
    sfxIntensity: draftSfxIntensity,
    audioEnhance: workspace.audioEnhance,
    graphicsIntensity: workspace.reactiveGraphics.intensity
  });

  const handleSaveStylePreset = async () => {
    try {
      const styleFile = buildCurrentStylePresetFile();
      let localPresetPath: string | null = null;
      if (window.lumacut) {
        localPresetPath = await window.lumacut.saveStylePresetFile(
          project.id,
          styleFile
        );
        queuePatch({ localStylePresetPath: localPresetPath });
      }

      await saveUserStylePreset(
        user,
        `${draftTitle.trim() || 'Estilo'} (${activePreset.name})`,
        draftPresetId,
        styleFile
      );

      setPresetSavedFeedback('Preset guardado en style-preset.json y en tu cuenta.');
      window.setTimeout(() => setPresetSavedFeedback(null), 3000);
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'No se pudo guardar el preset.'
      );
    }
  };

  const handleApplyAiReview = async (review: AiEditorialReview) => {
    const nextPresetId = review.stylist.recommendedPresetId;
    const nextReframe = review.stylist.recommendedReframeMode;
    const nextPacing = review.retention.recommendedPacing;
    const nextZoom = review.retention.recommendedDynamicZoom;
    const nextSfx = review.finalQa.recommendedSfxIntensity;

    setDraftPresetId(nextPresetId);
    setDraftReframeMode(nextReframe);
    setDraftCutPacing(nextPacing);
    setDraftDynamicZoom(nextZoom);
    setDraftSfxIntensity(nextSfx);

    let localTranscriptPath = project.localTranscriptPath;
    if (transcript && review.stylist.wordCorrections.length > 0) {
      const updatedWords = [...transcript.words];
      for (const corr of review.stylist.wordCorrections) {
        if (corr.index >= 0 && corr.index < updatedWords.length) {
          updatedWords[corr.index] = {
            ...updatedWords[corr.index],
            word: corr.correctedWord.trim()
          };
        }
      }
      const nextTranscript: TranscriptDocument = {
        ...transcript,
        words: updatedWords
      };
      setTranscript(nextTranscript);
      setTranscriptDraftText(updatedWords.map((w) => w.word).join(' '));
      if (window.lumacut) {
        localTranscriptPath = await window.lumacut.saveTranscriptFile(
          project.id,
          nextTranscript
        );
      }
    }

    const nextStyleFile: StylePresetFile = {
      version: 1,
      presetId: nextPresetId,
      cutPacing: nextPacing,
      reframeMode: nextReframe,
      dynamicZoom: nextZoom,
      sfxIntensity: nextSfx
    };

    let localStylePresetPath = project.localStylePresetPath;
    if (window.lumacut) {
      localStylePresetPath = await window.lumacut.saveStylePresetFile(
        project.id,
        nextStyleFile
      );
    }

    await onUpdateProject(project.id, {
      presetId: nextPresetId,
      ...(localTranscriptPath ? { localTranscriptPath } : {}),
      ...(localStylePresetPath ? { localStylePresetPath } : {}),
      settings: {
        reframeMode: nextReframe,
        cutPacing: nextPacing,
        dynamicZoom: nextZoom,
        sfxIntensity: nextSfx
      }
    });

    setPresetSavedFeedback('Guía profesional de los 3 Agentes IA aplicada.');
    window.setTimeout(() => setPresetSavedFeedback(null), 3500);
  };

  const handleExportMp4 = async () => {
    const bridge = window.lumacut;
    if (!bridge) {
      return;
    }
    const activeClips = workspace.clips.filter((c) => c.enabled);
    const fallbackInput = effectivePreviewSourcePath ?? draftSourcePath;
    if (!fallbackInput && activeClips.length === 0) {
      setEngineError(
        'Primero selecciona la carpeta o agrega al menos un video crudo.'
      );
      return;
    }
    if (!ffmpegReady) {
      setToolsDialogOpen(true);
      return;
    }

    const savePath = await bridge.pickExportPath(
      `${draftTitle || 'FWS-Video'}-${draftAspectRatio.replace(':', 'x')}`
    );
    if (!savePath) {
      return;
    }

    setEngineError(null);
    setIsExporting(true);
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const styleFilePath = await bridge.saveStylePresetFile(
        project.id,
        buildCurrentStylePresetFile()
      );
      await bridge.saveProjectWorkspace(project.id, workspace);

      const effectiveSegments = workspace.silenceCutsEnabled
        ? silenceAnalysis?.segments ?? []
        : [];
      const durationSec =
        (workspace.silenceCutsEnabled
          ? silenceAnalysis?.resultingDurationSeconds
          : undefined) ??
        videoMetadata?.durationSeconds ??
        (totalClipsDuration > 0 ? totalClipsDuration : 15);
      const exactFps = Math.max(
        24,
        Math.min(60, Math.round(videoMetadata?.fps || 30))
      );

      let cardsOverlayPath: string | null = null;
      let subjectCutoutPath: string | null = null;

      if (workspace.viralCards.enabled && workspace.viralCards.cards.length > 0) {
        const remappedCards = remapViralCardsToSegments(
          workspace.viralCards.cards,
          effectiveSegments
        );
        if (remappedCards.length > 0) {
          cardsOverlayPath = await bridge.renderViralCardsOverlay({
            projectId: project.id,
            aspectRatio: draftAspectRatio,
            exportQuality: workspace.exportQuality,
            fps: exactFps,
            totalDurationSeconds: durationSec,
            presetStyle: workspace.viralCards.presetStyle,
            cards: remappedCards
          });

          if (
            workspace.viralCards.subjectCutoutForCenterBack &&
            mediaUrl &&
            remappedCards.some((c) => c.position === 'center-back')
          ) {
            subjectCutoutPath = await renderSubjectCutoutForCenterBack({
              projectId: project.id,
              videoUrl: mediaUrl,
              aspectRatio: draftAspectRatio,
              reframeMode: draftReframeMode,
              dynamicZoom: draftDynamicZoom,
              exportQuality: workspace.exportQuality,
              fps: exactFps,
              segments: effectiveSegments,
              durationSeconds: durationSec,
              cards: remappedCards,
              signal: controller.signal,
              onProgress: (progressPct, message) => {
                setEngineProgress({
                  projectId: project.id,
                  stage: 'rendering',
                  progressPct,
                  message
                });
              }
            });
          }
        }
      }

      let motionOverlayPath: string | null = null;
      const hasLogoToComposite = Boolean(workspace.companyLogo.enabled && logoUrl);
      if (
        mediaUrl &&
        (hasLogoToComposite ||
          (workspace.motionStoryboard.enabled &&
            (workspace.motionStoryboard.scenes.length > 0 ||
              workspace.motionStoryboard.showVoiceWave)))
      ) {
        motionOverlayPath = await renderMotionOverlayForExport({
          projectId: project.id,
          videoUrl: mediaUrl,
          aspectRatio: draftAspectRatio,
          reframeMode: draftReframeMode,
          segments: effectiveSegments,
          durationSeconds: durationSec,
          storyboard: workspace.motionStoryboard,
          brandKit: workspace.brandKit,
          transcript,
          companyLogo: workspace.companyLogo,
          logoUrl,
          signal: controller.signal,
          onProgress: (progressPct, message) => {
            setEngineProgress({
              projectId: project.id,
              stage: 'rendering',
              progressPct,
              message
            });
          }
        });
      }

      const result = await bridge.exportMp4({
        projectId: project.id,
        inputPath: fallbackInput ?? activeClips[0].path,
        outputPath: savePath,
        aspectRatio: draftAspectRatio,
        reframeMode: draftReframeMode,
        cutPacing: draftCutPacing,
        dynamicZoom: draftDynamicZoom,
        sfxIntensity: draftSfxIntensity,
        presetId: draftPresetId,
        segments: workspace.silenceCutsEnabled
          ? silenceAnalysis?.segments
          : undefined,
        transcript,
        clips: activeClips,
        existingSignature: workspace.assembledSignature,
        audioEnhance: workspace.audioEnhance,
        backgroundMusic: workspace.backgroundMusic,
        reactiveGraphics: workspace.reactiveGraphics,
        motionOverlayPath,
        motionScenes: workspace.motionStoryboard.scenes,
        cardsOverlayPath,
        subjectCutoutPath,
        targetFps: exactFps,
        exportQuality: workspace.exportQuality,
        silenceCutsEnabled: workspace.silenceCutsEnabled,
        subtitlesEnabled: workspace.subtitlesEnabled
      });

      setExportedPath(result.outputPath);
      await onUpdateProject(project.id, {
        status: 'exported',
        localOutputPath: result.outputPath,
        localStylePresetPath: styleFilePath
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('TASK_CANCELLED')) {
        setEngineError(msg);
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExporting(false);
    }
  };

  const handleBackClick = async () => {
    await flushPendingChanges();
    if (window.lumacut && workspaceLoadedForId === project.id) {
      await window.lumacut
        .saveProjectWorkspace(project.id, workspace)
        .catch(() => {});
    }
    onBack();
  };

  const folderName = workspace.rawFolderPath
    ? workspace.rawFolderPath.split(/[\\/]/).filter(Boolean).pop() ??
      workspace.rawFolderPath
    : null;
  const totalClipsDuration = Number(
    enabledClips.reduce((acc, c) => acc + c.durationSeconds, 0).toFixed(1)
  );
  const completedStages: Record<StudioStage, boolean> = {
    1: enabledClips.length > 0 || Boolean(effectivePreviewSourcePath),
    2: Boolean(transcript && transcript.words.length > 0) || Boolean(silenceAnalysis),
    3:
      workspace.audioEnhance !== 'off' ||
      Boolean(workspace.backgroundMusic.filePath) ||
      Boolean(workspace.companyLogo.filePath) ||
      workspace.motionStoryboard.scenes.length > 0 ||
      workspace.viralCards.cards.length > 0,
    4: Boolean(exportedPath)
  };

  const stageHeadings: Record<StudioStage, { title: string; desc: string }> = {
    1: {
      title: 'Etapa 1 · Carpeta y Formato',
      desc: 'Empieza eligiendo la carpeta con tus tomas crudas y define si el video es vertical u horizontal.'
    },
    2: {
      title: 'Etapa 2 · Cortes y Subtítulos',
      desc: 'Quita los silencios en 1 clic, elige el ritmo y personaliza el estilo de los subtítulos.'
    },
    3: {
      title: 'Etapa 3 · Marca, Gráficos IA y Audio',
      desc: 'Agrega el logo de la empresa, escenas dinámicas con IA, mejora de voz y música de fondo.'
    },
    4: {
      title: 'Etapa 4 · Revisar y Exportar',
      desc: 'Comprueba que todo esté listo, guarda una portada PNG si quieres y exporta tu MP4 final.'
    }
  };

  const renderPreviewPanel = () => (
    <div className="flex flex-col gap-3 lg:sticky lg:top-6">
      <LiveVideoPreview
        videoUrl={mediaUrl}
        musicUrl={musicUrl}
        logoUrl={logoUrl}
        aspectRatio={draftAspectRatio}
        reframeMode={draftReframeMode}
        dynamicZoom={draftDynamicZoom}
        audioEnhance={workspace.audioEnhance}
        backgroundMusic={workspace.backgroundMusic}
        brandKit={workspace.brandKit}
        companyLogo={workspace.companyLogo}
        motionStoryboard={workspace.motionStoryboard}
        viralCards={workspace.viralCards}
        activePreset={activePreset}
        subtitlesEnabled={workspace.subtitlesEnabled}
        transcript={transcript}
        speechSegments={
          workspace.silenceCutsEnabled
            ? silenceAnalysis?.segments ?? EMPTY_SEGMENTS
            : EMPTY_SEGMENTS
        }
        previewJumpCuts={previewJumpCuts && workspace.silenceCutsEnabled}
        onToggleJumpCuts={(next) => {
          setPreviewJumpCuts(next);
          setWorkspace((prev) => ({ ...prev, silenceCutsEnabled: next }));
        }}
        seekRequest={seekRequest}
        captureCoverNonce={captureCoverNonce}
        onCurrentTimeChange={setPreviewCurrentTime}
        onSaveCoverPng={handleSaveCoverPng}
      />

      {silenceAnalysis && workspace.silenceCutsEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface px-4 py-3 text-xs shadow-sm">
          <span className="inline-flex items-center gap-2 font-medium text-text-primary">
            <Scissors className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
            Se quitaron <strong>{silenceAnalysis.removedSilenceSeconds}s</strong> de
            silencios
          </span>
          <span className="text-text-secondary">
            {silenceAnalysis.segments.length} bloques · Duración final{' '}
            <strong className="text-text-primary">
              {silenceAnalysis.resultingDurationSeconds}s
            </strong>
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-text-primary lg:flex-row">
      <StudioSidebar
        projectTitle={draftTitle}
        onChangeTitle={(next) => {
          setDraftTitle(next);
          queuePatch({ title: next.trim() || 'Sin título' });
        }}
        saveState={saveState}
        activeStage={activeStage}
        onSelectStage={setActiveStage}
        completedStages={completedStages}
        installedToolsCount={installedCount}
        totalToolsCount={totalToolsCount}
        showToolsButton={Boolean(window.lumacut) && (!ffmpegReady || !whisperReady || !aiSkillsReady)}
        onOpenTools={() => setToolsDialogOpen(true)}
        onBack={() => void handleBackClick()}
        onOpenGuide={onOpenGuide}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-5 py-6">
        {/* Cabecera de la etapa activa */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-sm">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-surface-elevated px-2.5 py-0.5 text-[11px] font-bold text-brand-violet">
              Paso {activeStage} de 4
            </span>
            <h1 className="mt-1 text-lg font-bold text-text-primary sm:text-xl">
              {stageHeadings[activeStage].title}
            </h1>
            <p className="text-xs text-text-secondary">
              {stageHeadings[activeStage].desc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLogoDialogOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                workspace.companyLogo.enabled && workspace.companyLogo.filePath
                  ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                  : 'border-border-subtle bg-canvas text-text-primary hover:border-brand-violet/45'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
              Logo
            </button>

            <button
              type="button"
              onClick={() => setAiPromptDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-violet/30 bg-surface-elevated px-3 py-2 text-xs font-semibold text-brand-violet transition-colors hover:bg-brand-violet hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Pedir al Motor IA
            </button>

            {undoAiSnapshot && (
              <button
                type="button"
                onClick={handleUndoLastAi}
                title="Deshacer último cambio de la IA"
                className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Deshacer IA
              </button>
            )}
          </div>
        </header>

        {/* Mensajes de estado */}
        {engineError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              {engineError}
            </span>
            <button
              type="button"
              onClick={() => setEngineError(null)}
              className="font-semibold text-amber-900 underline"
            >
              Cerrar
            </button>
          </div>
        )}

        {engineWarning && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-violet/25 bg-surface px-4 py-3 text-xs text-text-secondary"
          >
            <span>{engineWarning}</span>
            <button
              type="button"
              onClick={() => setToolsDialogOpen(true)}
              className="font-semibold text-brand-violet hover:underline"
            >
              Abrir instalador de herramientas
            </button>
          </div>
        )}

        {presetSavedFeedback && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {presetSavedFeedback}
          </div>
        )}

        {/* ==================== ETAPA 1: CARPETA Y FORMATO ==================== */}
        {activeStage === 1 && (
          <div key="stage-1" className="fws-stage-enter flex flex-col gap-5">
            {!completedStages[1] ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingSource(true);
                }}
                onDragLeave={() => setIsDraggingSource(false)}
                onDrop={(e) => void handleDropSource(e)}
                className={`mx-auto flex w-full max-w-2xl flex-col items-center gap-6 rounded-3xl border-2 border-dashed p-8 text-center shadow-sm transition-colors sm:p-10 ${
                  isDraggingSource
                    ? 'border-brand-violet bg-surface-elevated'
                    : 'border-border-subtle bg-surface'
                }`}
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-elevated text-brand-violet">
                  <FolderOpen className="h-8 w-8" aria-hidden="true" />
                </div>

                <div className="flex max-w-md flex-col gap-2">
                  <h2 className="text-xl font-bold text-text-primary">
                    Primero selecciona la carpeta con tus tomas crudas
                  </h2>
                  <p className="text-sm leading-relaxed text-text-secondary">
                    Deja todos los clips de este video en una carpeta y ábrela aquí.
                    También puedes arrastrar la carpeta o elegir un solo video.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={!window.lumacut || isScanningFolder}
                    onClick={() => void handlePickSourceFolder()}
                    className="inline-flex items-center gap-2 rounded-2xl bg-brand-violet px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo disabled:opacity-60"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {isScanningFolder ? 'Leyendo carpeta…' : 'Elegir carpeta de videos'}
                  </button>

                  <button
                    type="button"
                    disabled={!window.lumacut}
                    onClick={() => void handlePickSourceVideo()}
                    className="inline-flex items-center gap-2 rounded-2xl border border-border-subtle bg-canvas px-4 py-3.5 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                    o elegir un solo video
                  </button>
                </div>

                {/* Selección rápida de formato mientras elige carpeta */}
                <div className="flex w-full max-w-md flex-col gap-2 border-t border-border-subtle pt-5">
                  <span className="text-xs font-semibold text-text-secondary">
                    Formato de salida inicial
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAspectRatio('9:16');
                        queuePatch({ aspectRatio: '9:16' });
                      }}
                      aria-pressed={draftAspectRatio === '9:16'}
                      className={`flex items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-semibold transition-colors ${
                        draftAspectRatio === '9:16'
                          ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                          : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                      9:16 Vertical (Reels / TikTok)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAspectRatio('16:9');
                        queuePatch({ aspectRatio: '16:9' });
                      }}
                      aria-pressed={draftAspectRatio === '16:9'}
                      className={`flex items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-semibold transition-colors ${
                        draftAspectRatio === '16:9'
                          ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                          : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Monitor className="h-4 w-4" aria-hidden="true" />
                      16:9 Horizontal (YouTube)
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="flex flex-col gap-4 lg:col-span-6">
                  {/* Carpeta y orden de clips */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingSource(true);
                    }}
                    onDragLeave={() => setIsDraggingSource(false)}
                    onDrop={(e) => void handleDropSource(e)}
                    className={`flex flex-col gap-3.5 rounded-2xl border p-5 shadow-sm transition-colors ${
                      isDraggingSource
                        ? 'border-brand-violet bg-surface-elevated'
                        : 'border-border-subtle bg-surface'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-text-primary">
                          Carpeta de tomas crudas
                        </h2>
                        <p className="text-xs text-text-secondary">
                          {folderName ? `Carpeta: ${folderName} · ` : ''}
                          {enabledClips.length} {enabledClips.length === 1 ? 'clip activo' : 'clips activos'} ({totalClipsDuration}s)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!window.lumacut || isScanningFolder}
                          onClick={() => void handlePickSourceFolder()}
                          className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45 disabled:opacity-50"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
                          Cambiar carpeta
                        </button>
                        <button
                          type="button"
                          disabled={!window.lumacut}
                          onClick={() => void handlePickSourceVideo()}
                          className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45 disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
                          Agregar clip
                        </button>
                        <button
                          type="button"
                          disabled={!window.lumacut || !workspace.rawFolderPath || isScanningFolder}
                          onClick={() => void handleRefreshFolder()}
                          title="Volver a escanear la carpeta"
                          className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-45"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {workspace.clips.length > 0 && (
                      <div className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                        {workspace.clips.map((clip, idx) => (
                          <div
                            key={clip.id}
                            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                              clip.enabled
                                ? 'border-border-subtle bg-canvas text-text-primary'
                                : 'border-border-subtle/50 bg-canvas/50 text-text-secondary opacity-60'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={clip.enabled}
                              onChange={() => handleToggleClip(clip.id)}
                              aria-label={`Incluir ${clip.fileName}`}
                              className="h-4 w-4 shrink-0 accent-brand-violet"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold">
                                {idx + 1}. {clip.fileName}
                              </p>
                              <p className="text-[11px] text-text-secondary">
                                {clip.durationSeconds > 0
                                  ? `${clip.durationSeconds.toFixed(1)}s`
                                  : 'Listo'}{' '}
                                · {clip.width}×{clip.height}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveClip(idx, -1)}
                                aria-label="Subir clip"
                                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-text-primary disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === workspace.clips.length - 1}
                                onClick={() => handleMoveClip(idx, 1)}
                                aria-label="Bajar clip"
                                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-text-primary disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveClip(clip.id)}
                                aria-label={`Quitar ${clip.fileName}`}
                                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-amber-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Formato y Reencuadre */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-text-primary">
                        Formato de salida
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftAspectRatio('9:16');
                            queuePatch({ aspectRatio: '9:16' });
                          }}
                          aria-pressed={draftAspectRatio === '9:16'}
                          className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs font-semibold transition-colors ${
                            draftAspectRatio === '9:16'
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          <Smartphone className="h-4 w-4" aria-hidden="true" />
                          9:16 Vertical
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftAspectRatio('16:9');
                            queuePatch({ aspectRatio: '16:9' });
                          }}
                          aria-pressed={draftAspectRatio === '16:9'}
                          className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs font-semibold transition-colors ${
                            draftAspectRatio === '16:9'
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          <Monitor className="h-4 w-4" aria-hidden="true" />
                          16:9 Horizontal
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-text-primary">
                        Reencuadre inteligente
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(
                          [
                            { id: 'fill', label: 'Rellenar pantalla' },
                            { id: 'blur-bg', label: 'Fondo difuminado' }
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setDraftReframeMode(item.id);
                              queuePatch({
                                settings: {
                                  reframeMode: item.id,
                                  cutPacing: draftCutPacing,
                                  dynamicZoom: draftDynamicZoom,
                                  sfxIntensity: draftSfxIntensity
                                }
                              });
                            }}
                            aria-pressed={draftReframeMode === item.id}
                            className={`rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                              draftReframeMode === item.id
                                ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                                : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {clientProfiles.length > 0 && (
                    <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
                        <Users className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
                        Aplicar Perfil de Cliente rápido (opcional)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {clientProfiles.map((client) => (
                          <button
                            key={client.id}
                            type="button"
                            onClick={() => handleApplyClientProfile(client)}
                            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                              workspace.clientProfileId === client.id
                                ? 'border-brand-violet bg-brand-violet text-white'
                                : 'border-border-subtle bg-canvas text-text-primary hover:border-brand-violet/45'
                            }`}
                          >
                            {client.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveStage(2)}
                      className="inline-flex items-center gap-2 rounded-2xl bg-brand-violet px-6 py-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo"
                    >
                      Continuar a Etapa 2: Cortes y Subtítulos
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>

                <section className="lg:col-span-6">{renderPreviewPanel()}</section>
              </div>
            )}
          </div>
        )}

        {/* ==================== ETAPA 2: CORTES Y SUBTÍTULOS SEPARADOS ==================== */}
        {activeStage === 2 && (
          <div
            key="stage-2"
            className="fws-stage-enter grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <section className="flex flex-col gap-4 lg:col-span-6">
              {(!effectivePreviewSourcePath && enabledClips.length === 0) && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                  Aún no hay videos cargados. Vuelve a la Etapa 1 para elegir tu carpeta.
                </div>
              )}

              {/* BLOQUE A: CORTES DE SILENCIOS (INDEPENDIENTE ON / OFF) */}
              <div className="flex flex-col gap-3.5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-elevated text-brand-violet">
                      <Scissors className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-text-primary">
                        Cortes de silencios (Auto Jump-Cut)
                      </h2>
                      <p className="text-xs text-text-secondary">
                        Quita pausas largas automáticamente sin afectar tus subtítulos.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={workspace.silenceCutsEnabled}
                    onClick={() =>
                      setWorkspace((prev) => ({
                        ...prev,
                        silenceCutsEnabled: !prev.silenceCutsEnabled
                      }))
                    }
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      workspace.silenceCutsEnabled
                        ? 'border-brand-violet bg-brand-violet text-white'
                        : 'border-border-subtle bg-canvas text-text-secondary'
                    }`}
                  >
                    {workspace.silenceCutsEnabled ? 'ON · Activado' : 'OFF · Apagado'}
                  </button>
                </div>

                {workspace.silenceCutsEnabled ? (
                  <>
                    <button
                      type="button"
                      disabled={
                        isAnalyzingSource ||
                        !ffmpegReady ||
                        (!effectivePreviewSourcePath && enabledClips.length === 0)
                      }
                      onClick={() =>
                        void handleAnalyzeAndTranscribe({
                          runSilenceAnalysis: true,
                          runTranscription: false
                        })
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-violet px-4 py-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo disabled:opacity-50"
                    >
                      <Scissors className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {isAnalyzingSource && analyzingMode === 'silence'
                          ? 'Detectando silencios…'
                          : silenceAnalysis
                            ? 'Volver a detectar silencios'
                            : 'Detectar y quitar silencios'}
                      </span>
                    </button>

                    {isAnalyzingSource &&
                      analyzingMode === 'silence' &&
                      engineProgress && (
                        <div className="flex flex-col gap-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                            <div
                              className="h-full rounded-full bg-brand-violet transition-all duration-150"
                              style={{
                                width: `${Math.max(6, engineProgress.progressPct)}%`
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs text-text-secondary">
                            <span className="truncate">{engineProgress.message}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void window.lumacut?.cancelEngineTask(project.id)
                              }
                              className="font-semibold text-brand-violet hover:underline"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}

                    {silenceAnalysis && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                        Se eliminarán <strong>{silenceAnalysis.removedSilenceSeconds}s</strong> de silencios ({silenceAnalysis.segments.length} bloques).
                      </p>
                    )}

                    <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                      <span className="text-xs font-bold text-text-primary">
                        Ritmo de cortes
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'smooth', label: 'Suave' },
                            { id: 'viral', label: 'Viral' },
                            { id: 'fast', label: 'Rápido' }
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setDraftCutPacing(item.id);
                              queuePatch({
                                settings: {
                                  reframeMode: draftReframeMode,
                                  cutPacing: item.id,
                                  dynamicZoom: draftDynamicZoom,
                                  sfxIntensity: draftSfxIntensity
                                }
                              });
                            }}
                            aria-pressed={draftCutPacing === item.id}
                            className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                              draftCutPacing === item.id
                                ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                                : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
                      <div>
                        <span className="text-xs font-bold text-text-primary">
                          Zoom dinámico
                        </span>
                        <p className="text-[11px] text-text-secondary">
                          Acerca suavemente en cada corte para retener la atención.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={draftDynamicZoom}
                        onClick={() => {
                          const next = !draftDynamicZoom;
                          setDraftDynamicZoom(next);
                          queuePatch({
                            settings: {
                              reframeMode: draftReframeMode,
                              cutPacing: draftCutPacing,
                              dynamicZoom: next,
                              sfxIntensity: draftSfxIntensity
                            }
                          });
                        }}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                          draftDynamicZoom
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-canvas text-text-secondary'
                        }`}
                      >
                        {draftDynamicZoom ? 'Activado' : 'Desactivado'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
                      <div className="flex items-center gap-2">
                        <Wand2 className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                        <span className="text-xs font-semibold text-text-primary">
                          ¿Tienes un video de referencia?
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!window.lumacut || !ffmpegReady || isAnalyzingRef}
                        onClick={() => void handleAnalyzeReference()}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45 disabled:opacity-50"
                      >
                        {isAnalyzingRef ? 'Analizando…' : 'Clonar ritmo'}
                      </button>
                    </div>
                    {referenceResult && (
                      <p className="text-xs font-medium text-brand-violet">
                        Clonado: {referenceResult.aspectRatio} · ritmo{' '}
                        {referenceResult.recommendedPacing} (~
                        {referenceResult.estimatedCutsPerMinute} cortes/min)
                      </p>
                    )}
                  </>
                ) : (
                  <p className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs text-text-secondary">
                    Cortes desactivados: el video conservará su duración y pausas originales tal como se grabó.
                  </p>
                )}
              </div>

              {/* BLOQUE B: SUBTÍTULOS (INDEPENDIENTE ON / OFF) */}
              <div className="flex flex-col gap-3.5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-elevated text-brand-violet">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-text-primary">
                        Subtítulos automáticos
                      </h2>
                      <p className="text-xs text-text-secondary">
                        Transcribe voz por palabra y elige el estilo, o apágalos si no quieres texto.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={workspace.subtitlesEnabled}
                    onClick={() =>
                      setWorkspace((prev) => ({
                        ...prev,
                        subtitlesEnabled: !prev.subtitlesEnabled
                      }))
                    }
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      workspace.subtitlesEnabled
                        ? 'border-brand-violet bg-brand-violet text-white'
                        : 'border-border-subtle bg-canvas text-text-secondary'
                    }`}
                  >
                    {workspace.subtitlesEnabled ? 'ON · Activado' : 'OFF · Apagado'}
                  </button>
                </div>

                {workspace.subtitlesEnabled ? (
                  <>
                    <button
                      type="button"
                      disabled={
                        isAnalyzingSource ||
                        !ffmpegReady ||
                        !whisperReady ||
                        (!effectivePreviewSourcePath && enabledClips.length === 0)
                      }
                      onClick={() =>
                        void handleAnalyzeAndTranscribe({
                          runSilenceAnalysis: false,
                          runTranscription: true
                        })
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-violet px-4 py-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo disabled:opacity-50"
                    >
                      <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {isAnalyzingSource && analyzingMode === 'subtitles'
                          ? 'Transcribiendo voz…'
                          : !whisperReady
                            ? 'Instala el motor y modelo Whisper en Inicio'
                            : transcript
                              ? 'Volver a generar subtítulos'
                              : 'Generar subtítulos con Whisper'}
                      </span>
                    </button>

                    {isAnalyzingSource &&
                      analyzingMode === 'subtitles' &&
                      engineProgress && (
                        <div className="flex flex-col gap-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                            <div
                              className="h-full rounded-full bg-brand-violet transition-all duration-150"
                              style={{
                                width: `${Math.max(6, engineProgress.progressPct)}%`
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs text-text-secondary">
                            <span className="truncate">{engineProgress.message}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void window.lumacut?.cancelEngineTask(project.id)
                              }
                              className="font-semibold text-brand-violet hover:underline"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}

                    <div className="flex flex-col gap-2.5 border-t border-border-subtle pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-primary">
                          Estilo de subtítulos
                        </span>
                        <span className="text-xs font-semibold text-brand-violet">
                          4 estilos
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {presets.map((preset) => (
                          <SubtitlePresetCard
                            key={preset.id}
                            preset={preset}
                            selected={preset.id === activePreset.id}
                            onSelect={(id) => {
                              setDraftPresetId(id);
                              queuePatch({ presetId: id });
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    {transcript && transcript.words.length > 0 && (
                      <div className="flex flex-col gap-2.5 border-t border-border-subtle pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-text-primary">
                            Texto transcrito ({transcript.words.length} palabras)
                          </span>
                          <button
                            type="button"
                            disabled={isFixingSpelling}
                            onClick={() => void handleFixTranscriptSpelling()}
                            className="inline-flex items-center gap-1 rounded-xl border border-brand-violet/30 bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-brand-violet hover:bg-brand-violet hover:text-white disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            {isFixingSpelling ? 'Corrigiendo…' : 'Ortografía IA'}
                          </button>
                        </div>
                        <textarea
                          rows={4}
                          value={transcriptDraftText}
                          onChange={(e) => setTranscriptDraftText(e.target.value)}
                          aria-label="Editar texto de subtítulos"
                          className="w-full rounded-xl border border-border-subtle bg-canvas p-3 text-xs leading-relaxed text-text-primary"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveTranscriptEdits()}
                          className="self-end rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-xs font-semibold text-brand-violet hover:border-brand-violet/50"
                        >
                          Guardar texto (mantiene sincronía)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs text-text-secondary">
                    Subtítulos apagados: no aparecerán ni en la vista previa ni en el video MP4 exportado.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveStage(1)}
                  className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45"
                >
                  ← Etapa 1
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStage(3)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-brand-violet px-6 py-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo"
                >
                  Continuar a Etapa 3: Marca, IA y Audio
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </section>

            <section className="lg:col-span-6">{renderPreviewPanel()}</section>
          </div>
        )}

        {/* ==================== ETAPA 3: MARCA, IA Y AUDIO ==================== */}
        {activeStage === 3 && (
          <div
            key="stage-3"
            className="fws-stage-enter grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <section className="flex flex-col gap-4 lg:col-span-6">
              {/* Pestañas limpias dentro de Etapa 3 */}
              <div
                role="tablist"
                aria-label="Secciones de Etapa 3"
                className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-sm"
              >
                {(
                  [
                    { id: 'brand', label: 'Marca y Logo', icon: Palette },
                    { id: 'ai', label: 'Gráficos e IA', icon: Bot },
                    { id: 'audio', label: 'Audio y Música', icon: Music }
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = stage3Tab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStage3Tab(tab.id)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition-colors ${
                        active
                          ? 'bg-brand-violet text-white shadow-sm'
                          : 'text-text-secondary hover:bg-canvas hover:text-text-primary'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* SUBPESTAÑA 3A: MARCA Y LOGO */}
              {stage3Tab === 'brand' && (
                <div className="flex flex-col gap-4">
                  {/* Logo de empresa */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-brand-violet">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt="Logo"
                            className="max-h-9 max-w-9 object-contain"
                          />
                        ) : (
                          <ImageIcon className="h-5 w-5" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-text-primary">
                          Logo de empresa
                        </h2>
                        <p className="text-xs text-text-secondary">
                          {workspace.companyLogo.fileName
                            ? `${workspace.companyLogo.fileName} (${
                                workspace.companyLogo.enabled ? 'Visible' : 'Oculto'
                              })`
                            : 'Coloca el logo de tu cliente en una esquina segura.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLogoDialogOpen(true)}
                      className="rounded-xl bg-brand-violet px-4 py-2 text-xs font-semibold text-white hover:bg-brand-indigo"
                    >
                      {workspace.companyLogo.fileName ? 'Configurar Logo' : '+ Subir Logo'}
                    </button>
                  </div>

                  {/* Perfiles de Cliente */}
                  <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
                      <Users className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                      Perfiles de Cliente / Marca guardados
                    </span>
                    {clientProfiles.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {clientProfiles.map((client) => (
                          <div
                            key={client.id}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                              workspace.clientProfileId === client.id
                                ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                                : 'border-border-subtle bg-canvas text-text-primary'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyClientProfile(client)}
                            >
                              {client.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteClientProfile(client.id)}
                              aria-label={`Eliminar marca ${client.name}`}
                              className="text-text-secondary hover:text-amber-700"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        placeholder="Nombre empresa (ej. Clínica Sonrisa)"
                        aria-label="Nombre de cliente o empresa"
                        className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary/65"
                      />
                      <button
                        type="button"
                        disabled={!newClientName.trim()}
                        onClick={() => void handleSaveAsClientProfile()}
                        className="shrink-0 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-brand-violet hover:border-brand-violet/50 disabled:opacity-45"
                      >
                        Guardar marca
                      </button>
                    </div>
                  </div>

                  {/* Kit de Marca del video */}
                  <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-text-primary">
                        Paleta de colores del video
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={workspace.brandKit.showGrid}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            brandKit: {
                              ...prev.brandKit,
                              showGrid: !prev.brandKit.showGrid
                            }
                          }))
                        }
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                          workspace.brandKit.showGrid
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-canvas text-text-secondary'
                        }`}
                      >
                        Cuadrícula: {workspace.brandKit.showGrid ? 'Sí' : 'No'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {DEFAULT_BRAND_KITS.map((kit) => {
                        const selected = workspace.brandKit.id === kit.id;
                        return (
                          <button
                            key={kit.id}
                            type="button"
                            onClick={() =>
                              setWorkspace((prev) => ({
                                ...prev,
                                brandKit: { ...kit }
                              }))
                            }
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                              selected
                                ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                                : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                              style={{
                                background: `linear-gradient(135deg, ${kit.stageBgColor} 50%, ${kit.accentColor} 50%)`
                              }}
                            />
                            <span className="truncate">{kit.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs text-text-secondary">
                      <label className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5">
                        <span>Fondo</span>
                        <input
                          type="color"
                          value={workspace.brandKit.stageBgColor}
                          aria-label="Color de fondo de marca"
                          onChange={(e) =>
                            setWorkspace((prev) => ({
                              ...prev,
                              brandKit: {
                                ...prev.brandKit,
                                id: 'custom',
                                stageBgColor: e.target.value
                              }
                            }))
                          }
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5">
                        <span>Acento</span>
                        <input
                          type="color"
                          value={workspace.brandKit.accentColor}
                          aria-label="Color de acento de marca"
                          onChange={(e) =>
                            setWorkspace((prev) => ({
                              ...prev,
                              brandKit: {
                                ...prev.brandKit,
                                id: 'custom',
                                accentColor: e.target.value
                              }
                            }))
                          }
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5">
                        <span>Detalle</span>
                        <input
                          type="color"
                          value={workspace.brandKit.secondaryColor}
                          aria-label="Color secundario de marca"
                          onChange={(e) =>
                            setWorkspace((prev) => ({
                              ...prev,
                              brandKit: {
                                ...prev.brandKit,
                                id: 'custom',
                                secondaryColor: e.target.value
                              }
                            }))
                          }
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                      <span className="text-text-secondary">
                        Tamaño texto gigante: {Math.round(workspace.brandKit.textScale * 100)}%
                      </span>
                      <input
                        type="range"
                        min={85}
                        max={130}
                        step={5}
                        value={Math.round(workspace.brandKit.textScale * 100)}
                        aria-label="Escala de texto detrás de ti"
                        onChange={(e) => {
                          const pct = Number.parseInt(e.target.value, 10);
                          setWorkspace((prev) => ({
                            ...prev,
                            brandKit: {
                              ...prev.brandKit,
                              textScale: Number.isFinite(pct) ? pct / 100 : 1
                            }
                          }));
                        }}
                        className="w-36 accent-brand-violet"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* SUBPESTAÑA 3B: GRÁFICOS Y MOTOR IA */}
              {stage3Tab === 'ai' && (
                <div className="flex flex-col gap-4">
                  {/* TARJETAS VIRALES + 4 ESTILOS DE EDICIÓN */}
                  <div className="flex flex-col gap-3.5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-text-primary">
                          Estilo de Edición · Tarjetas Virales
                        </span>
                        <p className="text-[11px] text-text-secondary">
                          5 plantillas transparentes en 4 capas reales (sujeto delante en «Detrás»).
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={workspace.viralCards.enabled}
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              viralCards: {
                                ...prev.viralCards,
                                enabled: !prev.viralCards.enabled
                              }
                            }))
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            workspace.viralCards.enabled
                              ? 'border-brand-violet bg-brand-violet text-white'
                              : 'border-border-subtle bg-canvas text-text-secondary'
                          }`}
                        >
                          Tarjetas: {workspace.viralCards.enabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={workspace.viralCards.subjectCutoutForCenterBack}
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              viralCards: {
                                ...prev.viralCards,
                                subjectCutoutForCenterBack:
                                  !prev.viralCards.subjectCutoutForCenterBack
                              }
                            }))
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            workspace.viralCards.subjectCutoutForCenterBack
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary'
                          }`}
                        >
                          Sujeto Capa 3: {workspace.viralCards.subjectCutoutForCenterBack ? 'Sí' : 'No'}
                        </button>
                      </div>
                    </div>

                    <ViralStylePresetSelector
                      value={workspace.viralCards.presetStyle}
                      onChange={(presetStyle: ViralCardPresetStyle) =>
                        setWorkspace((prev) => ({
                          ...prev,
                          viralCards: {
                            ...prev.viralCards,
                            presetStyle
                          }
                        }))
                      }
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isAnalyzingViralCards}
                        onClick={() => void handleAnalyzeViralCardsWithAi()}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-violet px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-50"
                      >
                        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isAnalyzingViralCards ? 'Analizando guion…' : 'Analizar guion IA (5 plantillas)'}
                      </button>

                      <button
                        type="button"
                        onClick={handleGenerateLocalViralCards}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-brand-violet hover:border-brand-violet/50"
                      >
                        Auto local
                      </button>

                      <button
                        type="button"
                        onClick={handleAddViralCardHere}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-text-primary hover:border-brand-violet/50"
                      >
                        + Tarjeta aquí
                      </button>
                    </div>

                    {viralCardsNotice && (
                      <p className="text-xs font-medium text-brand-violet">
                        {viralCardsNotice}
                      </p>
                    )}

                    {workspace.viralCards.cards.length > 0 && (
                      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
                        {workspace.viralCards.cards.map((card) => {
                          const isExpanded = editingViralCardId === card.id;
                          const summaryTitle =
                            card.template === 'metric_hero'
                              ? `${card.data.prefix ?? ''}${card.data.value}${card.data.suffix ?? ''} · ${card.data.eyebrow}`
                              : card.template === 'trend_chart'
                                ? `${card.data.title} (${card.data.highlight_value})`
                                : card.template === 'vs_split'
                                  ? `${card.data.left_label} vs ${card.data.right_label}`
                                  : card.template === 'step_list'
                                    ? card.data.title
                                    : card.data.headline;

                          return (
                            <div
                              key={card.id}
                              className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSeekRequest({ time: card.start_sec, nonce: Date.now() })
                                  }
                                  title="Ir a este momento"
                                  className="shrink-0 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] font-bold tabular-nums text-brand-violet hover:border-brand-violet/50"
                                >
                                  {card.start_sec.toFixed(1)}s
                                </button>
                                <div className="min-w-0 flex-1">
                                  <span className="block text-[10px] font-bold tracking-wider text-brand-violet uppercase">
                                    {VIRAL_TEMPLATE_LABELS[card.template]} ·{' '}
                                    {card.position === 'center-back'
                                      ? 'Detrás del sujeto'
                                      : card.position === 'left'
                                        ? 'Izquierda'
                                        : 'Derecha'}
                                  </span>
                                  <p className="truncate text-xs font-semibold text-text-primary">
                                    {summaryTitle}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingViralCardId(isExpanded ? null : card.id)
                                  }
                                  aria-label="Editar tarjeta viral"
                                  className={`shrink-0 rounded-lg p-1.5 ${
                                    isExpanded
                                      ? 'bg-brand-violet text-white'
                                      : 'text-text-secondary hover:bg-surface hover:text-text-primary'
                                  }`}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveViralCard(card.id)}
                                  aria-label="Eliminar tarjeta viral"
                                  className="shrink-0 rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-amber-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>

                              {isExpanded && (
                                <div className="flex flex-col gap-2 border-t border-border-subtle pt-2.5 text-xs">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={card.template}
                                      aria-label="Plantilla de tarjeta"
                                      onChange={(e) =>
                                        handleChangeViralCardTemplate(
                                          card.id,
                                          e.target.value as ViralCardTemplate
                                        )
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    >
                                      {(
                                        Object.keys(
                                          VIRAL_TEMPLATE_LABELS
                                        ) as ViralCardTemplate[]
                                      ).map((tpl) => (
                                        <option key={tpl} value={tpl}>
                                          {VIRAL_TEMPLATE_LABELS[tpl]}
                                        </option>
                                      ))}
                                    </select>

                                    <select
                                      value={card.position}
                                      aria-label="Posición de tarjeta"
                                      onChange={(e) =>
                                        handleUpdateViralCardMeta(card.id, {
                                          position: e.target.value as ViralCardPosition
                                        })
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    >
                                      <option value="left">Izquierda</option>
                                      <option value="right">Derecha</option>
                                      <option value="center-back">Detrás del sujeto</option>
                                    </select>
                                  </div>

                                  {card.template === 'metric_hero' && (
                                    <div className="grid grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.metric_hero.eyebrow}
                                        value={card.data.eyebrow}
                                        placeholder="Etiqueta superior"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            eyebrow: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      <input
                                        type="number"
                                        value={card.data.value}
                                        placeholder="Valor"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            value: Number(e.target.value) || 0
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.metric_hero.caption}
                                        value={card.data.caption}
                                        placeholder="Subtítulo corto"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            caption: e.target.value
                                          })
                                        }
                                        className="col-span-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                    </div>
                                  )}

                                  {card.template === 'trend_chart' && (
                                    <div className="grid grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.trend_chart.title}
                                        value={card.data.title}
                                        placeholder="Título del gráfico"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            title: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.trend_chart.highlight_value}
                                        value={card.data.highlight_value}
                                        placeholder="Cifra destacada (ej. 92K)"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            highlight_value: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                    </div>
                                  )}

                                  {card.template === 'vs_split' && (
                                    <div className="grid grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.vs_split.left_label}
                                        value={card.data.left_label}
                                        placeholder="Opción izquierda"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            left_label: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.vs_split.right_label}
                                        value={card.data.right_label}
                                        placeholder="Opción derecha"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            right_label: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                    </div>
                                  )}

                                  {card.template === 'step_list' && (
                                    <div className="flex flex-col gap-1.5">
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.step_list.title}
                                        value={card.data.title}
                                        placeholder="Título de la lista"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            title: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      {card.data.items.map((it, idx) => (
                                        <input
                                          key={idx}
                                          type="text"
                                          maxLength={VIRAL_CARD_CHAR_LIMITS.step_list.itemText}
                                          value={it.text}
                                          placeholder={`Paso ${idx + 1}`}
                                          onChange={(e) => {
                                            const nextItems = card.data.items.map((x, j) =>
                                              j === idx ? { ...x, text: e.target.value } : x
                                            );
                                            handleUpdateViralCardData(card.id, {
                                              ...card.data,
                                              items: nextItems
                                            });
                                          }}
                                          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                        />
                                      ))}
                                    </div>
                                  )}

                                  {card.template === 'quote_callout' && (
                                    <div className="flex flex-col gap-1.5">
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.quote_callout.headline}
                                        value={card.data.headline}
                                        placeholder="Titular"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            headline: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                      <input
                                        type="text"
                                        maxLength={VIRAL_CARD_CHAR_LIMITS.quote_callout.body}
                                        value={card.data.body}
                                        placeholder="Descripción breve"
                                        onChange={(e) =>
                                          handleUpdateViralCardData(card.id, {
                                            ...card.data,
                                            body: e.target.value
                                          })
                                        }
                                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                      />
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3.5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-text-primary">
                        Escenas animadas e Inteligencia Artificial
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAiPromptDialogOpen(true)}
                          className="text-xs font-semibold text-brand-violet hover:underline"
                        >
                          Ventana amplia IA
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiDialogOpen(true)}
                          className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-semibold text-text-primary hover:border-brand-violet/45"
                        >
                          3 Agentes IA
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={aiChatInput}
                        onChange={(e) => setAiChatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAiChatEdit();
                          }
                        }}
                        placeholder="Pide cambios: ej. 'fondo azul elegante, más dinámico'…"
                        aria-label="Instrucción rápida para el director IA"
                        className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary/65"
                      />
                      <button
                        type="button"
                        disabled={isApplyingChatEdit || !aiChatInput.trim()}
                        onClick={() => void handleAiChatEdit()}
                        aria-label="Aplicar cambio con IA"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-violet text-white transition-colors hover:bg-brand-indigo disabled:opacity-45"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {aiChatReply && (
                      <p className="text-xs font-medium text-brand-violet">{aiChatReply}</p>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={workspace.motionStoryboard.enabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            motionStoryboard: {
                              ...prev.motionStoryboard,
                              enabled: !prev.motionStoryboard.enabled
                            }
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                          workspace.motionStoryboard.enabled
                            ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                            : 'border-border-subtle bg-canvas text-text-secondary'
                        }`}
                      >
                        Escenas: {workspace.motionStoryboard.enabled ? 'Sí' : 'No'}
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={workspace.motionStoryboard.subjectCutoutEnabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            motionStoryboard: {
                              ...prev.motionStoryboard,
                              subjectCutoutEnabled:
                                !prev.motionStoryboard.subjectCutoutEnabled
                            }
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                          workspace.motionStoryboard.subjectCutoutEnabled
                            ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                            : 'border-border-subtle bg-canvas text-text-secondary'
                        }`}
                      >
                        Recorte IA:{' '}
                        {workspace.motionStoryboard.subjectCutoutEnabled ? 'Sí' : 'No'}
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={workspace.motionStoryboard.showVoiceWave}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            motionStoryboard: {
                              ...prev.motionStoryboard,
                              showVoiceWave: !prev.motionStoryboard.showVoiceWave
                            }
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                          workspace.motionStoryboard.showVoiceWave
                            ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                            : 'border-border-subtle bg-canvas text-text-secondary'
                        }`}
                      >
                        Onda: {workspace.motionStoryboard.showVoiceWave ? 'Sí' : 'No'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'minimal', label: 'Sutil' },
                          { id: 'balanced', label: 'Equilibrado' },
                          { id: 'dynamic', label: 'Viral' }
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              motionStoryboard: {
                                ...prev.motionStoryboard,
                                density: item.id as MotionDensity
                              }
                            }))
                          }
                          aria-pressed={workspace.motionStoryboard.density === item.id}
                          className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                            workspace.motionStoryboard.density === item.id
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isGeneratingGraphics || !transcript}
                        onClick={() => void handleGenerateAiGraphics()}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-violet px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-indigo disabled:opacity-50"
                      >
                        <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                        {isGeneratingGraphics ? 'Dirigiendo…' : 'Generar escenas IA'}
                      </button>

                      <button
                        type="button"
                        disabled={!transcript}
                        onClick={handleGenerateLocalGraphics}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-brand-violet hover:border-brand-violet/50 disabled:opacity-45"
                      >
                        Auto local
                      </button>

                      <button
                        type="button"
                        disabled={!effectivePreviewSourcePath}
                        onClick={handleAddGraphicCueHere}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-text-primary hover:border-brand-violet/50 disabled:opacity-45"
                      >
                        + Aquí
                      </button>
                    </div>

                    {graphicsNotice && (
                      <p className="text-xs font-medium text-brand-violet">
                        {graphicsNotice}
                      </p>
                    )}

                    {workspace.motionStoryboard.scenes.length > 0 && (
                      <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                        {workspace.motionStoryboard.scenes.map((scene) => {
                          const isExpanded = editingSceneId === scene.id;
                          return (
                            <div
                              key={scene.id}
                              className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSeekRequest({ time: scene.start, nonce: Date.now() })
                                  }
                                  title="Ir a este momento"
                                  className="shrink-0 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] font-bold tabular-nums text-brand-violet hover:border-brand-violet/50"
                                >
                                  {scene.start.toFixed(1)}s
                                </button>
                                <div className="min-w-0 flex-1">
                                  <span className="block text-[10px] font-bold tracking-wider text-brand-violet uppercase">
                                    {SCENE_KIND_LABELS[scene.kind]}
                                  </span>
                                  <input
                                    type="text"
                                    value={scene.headline}
                                    maxLength={40}
                                    aria-label={`Texto escena en ${scene.start.toFixed(1)}s`}
                                    onChange={(e) =>
                                      handleUpdateGraphicHeadline(scene.id, e.target.value)
                                    }
                                    className="w-full bg-transparent text-xs font-semibold text-text-primary focus:outline-none"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingSceneId(isExpanded ? null : scene.id)
                                  }
                                  aria-label="Editar detalles de escena"
                                  className={`shrink-0 rounded-lg p-1.5 ${
                                    isExpanded
                                      ? 'bg-brand-violet text-white'
                                      : 'text-text-secondary hover:bg-surface hover:text-text-primary'
                                  }`}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveGraphicCue(scene.id)}
                                  aria-label="Eliminar escena"
                                  className="shrink-0 rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-amber-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>

                              {isExpanded && (
                                <div className="flex flex-col gap-2 border-t border-border-subtle pt-2.5 text-xs">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={scene.kind}
                                      aria-label="Tipo de escena"
                                      onChange={(e) =>
                                        handleUpdateSceneField(scene.id, {
                                          kind: e.target.value as MotionSceneKind,
                                          useSubjectCutout:
                                            e.target.value === 'behind-subject-title'
                                        })
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    >
                                      {(
                                        Object.keys(SCENE_KIND_LABELS) as MotionSceneKind[]
                                      ).map((k) => (
                                        <option key={k} value={k}>
                                          {SCENE_KIND_LABELS[k]}
                                        </option>
                                      ))}
                                    </select>

                                    <select
                                      value={scene.side}
                                      aria-label="Lado en pantalla"
                                      onChange={(e) =>
                                        handleUpdateSceneField(scene.id, {
                                          side: e.target.value as MotionScene['side']
                                        })
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    >
                                      <option value="left">Izquierda</option>
                                      <option value="right">Derecha</option>
                                      <option value="full">Centro / Completa</option>
                                    </select>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="text"
                                      value={scene.pillLabel ?? ''}
                                      maxLength={30}
                                      placeholder="Etiqueta flotante"
                                      onChange={(e) =>
                                        handleUpdateSceneField(scene.id, {
                                          pillLabel: e.target.value
                                        })
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    />
                                    <select
                                      value={scene.sfx}
                                      aria-label="Sonido de escena"
                                      onChange={(e) =>
                                        handleUpdateSceneField(scene.id, {
                                          sfx: e.target.value as MotionSfxType
                                        })
                                      }
                                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                    >
                                      <option value="pop">Sonido Pop</option>
                                      <option value="whoosh">Whoosh</option>
                                      <option value="ding">Ding</option>
                                      <option value="riser">Riser</option>
                                      <option value="click">Click</option>
                                      <option value="none">Sin sonido</option>
                                    </select>
                                  </div>

                                  {(scene.kind === 'ui-checklist-window' ||
                                    scene.kind === 'floating-cards-cascade') && (
                                    <div className="flex flex-col gap-1.5">
                                      <span className="text-[11px] font-medium text-text-secondary">
                                        Ítems de la lista / tarjetas:
                                      </span>
                                      {[0, 1, 2].map((itemIdx) => {
                                        const currItems = scene.items ?? [
                                          'Punto 1',
                                          'Punto 2',
                                          'Punto 3'
                                        ];
                                        return (
                                          <input
                                            key={itemIdx}
                                            type="text"
                                            maxLength={28}
                                            value={currItems[itemIdx] ?? ''}
                                            placeholder={`Ítem ${itemIdx + 1}`}
                                            onChange={(e) => {
                                              const next = [...currItems];
                                              next[itemIdx] = e.target.value;
                                              handleUpdateSceneField(scene.id, {
                                                items: next
                                              });
                                            }}
                                            className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                          />
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUBPESTAÑA 3C: AUDIO Y MÚSICA */}
              {stage3Tab === 'audio' && (
                <div className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                  <div className="flex flex-col gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
                      <Volume2 className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                      Mejora automática de voz
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'off', label: 'Original' },
                          { id: 'clean-voice', label: 'Voz Limpia' },
                          { id: 'studio-podcast', label: 'Estudio Pro' }
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              audioEnhance: item.id as AudioEnhancePreset
                            }))
                          }
                          aria-pressed={workspace.audioEnhance === item.id}
                          className={`rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                            workspace.audioEnhance === item.id
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
                        <Music className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                        Canción de fondo
                      </span>
                      {workspace.backgroundMusic.filePath && (
                        <button
                          type="button"
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              backgroundMusic: {
                                ...prev.backgroundMusic,
                                filePath: null,
                                fileName: null
                              }
                            }))
                          }
                          className="text-xs font-semibold text-text-secondary hover:text-amber-700"
                        >
                          Quitar canción
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!window.lumacut}
                      onClick={() => void handlePickBackgroundMusic()}
                      className="truncate rounded-xl border border-dashed border-border-subtle bg-surface px-3.5 py-2.5 text-left text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/50 disabled:opacity-50"
                    >
                      {workspace.backgroundMusic.fileName ??
                        'Elegir canción (MP3, WAV, M4A)…'}
                    </button>

                    {workspace.backgroundMusic.filePath && (
                      <div className="flex flex-col gap-3 pt-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-text-secondary">
                            Volumen: <strong>{workspace.backgroundMusic.volumePct}%</strong>
                          </span>
                          <input
                            type="range"
                            min={2}
                            max={60}
                            step={1}
                            value={workspace.backgroundMusic.volumePct}
                            aria-label="Volumen de la canción de fondo"
                            onChange={(e) => {
                              const nextVol = Number.parseInt(e.target.value, 10);
                              setWorkspace((prev) => ({
                                ...prev,
                                backgroundMusic: {
                                  ...prev.backgroundMusic,
                                  volumePct: Number.isFinite(nextVol) ? nextVol : 18
                                }
                              }));
                            }}
                            className="w-36 accent-brand-violet"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-text-secondary">Inicio canción (seg)</span>
                          <input
                            type="number"
                            min={0}
                            max={600}
                            step={1}
                            value={workspace.backgroundMusic.startOffsetSeconds}
                            aria-label="Segundo inicial de la canción"
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Number.parseInt(e.target.value || '0', 10) || 0
                              );
                              setWorkspace((prev) => ({
                                ...prev,
                                backgroundMusic: {
                                  ...prev.backgroundMusic,
                                  startOffsetSeconds: val
                                }
                              }));
                            }}
                            className="w-20 rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-right text-xs text-text-primary"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-text-secondary">
                            Bajar música automáticamente al hablar
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={workspace.backgroundMusic.autoDucking}
                            onClick={() =>
                              setWorkspace((prev) => ({
                                ...prev,
                                backgroundMusic: {
                                  ...prev.backgroundMusic,
                                  autoDucking: !prev.backgroundMusic.autoDucking
                                }
                              }))
                            }
                            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                              workspace.backgroundMusic.autoDucking
                                ? 'border-brand-violet bg-brand-violet text-white'
                                : 'border-border-subtle bg-surface text-text-secondary'
                            }`}
                          >
                            {workspace.backgroundMusic.autoDucking ? 'Sí' : 'No'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-bold text-text-primary">
                      Sonidos de impacto (SFX)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'low', label: 'Bajo' },
                          { id: 'medium', label: 'Medio' },
                          { id: 'high', label: 'Alto' }
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setDraftSfxIntensity(item.id);
                            queuePatch({
                              settings: {
                                reframeMode: draftReframeMode,
                                cutPacing: draftCutPacing,
                                dynamicZoom: draftDynamicZoom,
                                sfxIntensity: item.id
                              }
                            });
                          }}
                          aria-pressed={draftSfxIntensity === item.id}
                          className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                            draftSfxIntensity === item.id
                              ? 'border-brand-violet bg-surface-elevated text-brand-violet'
                              : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveStage(2)}
                  className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45"
                >
                  ← Etapa 2
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStage(4)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-brand-violet px-6 py-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-indigo"
                >
                  Continuar a Etapa 4: Revisar y Exportar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </section>

            <section className="lg:col-span-6">{renderPreviewPanel()}</section>
          </div>
        )}

        {/* ==================== ETAPA 4: REVISAR Y EXPORTAR ==================== */}
        {activeStage === 4 && (
          <div
            key="stage-4"
            className="fws-stage-enter grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <section className="flex flex-col gap-4 lg:col-span-6">
              {/* Resumen e interruptores ON/OFF rápidos antes de exportar */}
              <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-text-primary">
                    Resumen y qué incluir en tu video
                  </h2>
                  <span className="text-[11px] font-semibold text-text-secondary">
                    Activa o apaga cada opción
                  </span>
                </div>

                <ul className="flex flex-col gap-2 text-xs">
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          completedStages[1] ? 'text-emerald-600' : 'text-text-secondary/50'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Carpeta / Clips: </span>
                        <span className="truncate text-text-secondary">
                          {enabledClips.length > 0
                            ? `${enabledClips.length} ${
                                enabledClips.length === 1 ? 'clip' : 'clips'
                              } (${totalClipsDuration}s)`
                            : 'Sin clips seleccionados'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveStage(1)}
                      className="shrink-0 font-semibold text-brand-violet hover:underline"
                    >
                      Editar
                    </button>
                  </li>

                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Formato: </span>
                        <span className="truncate text-text-secondary">
                          {draftAspectRatio} ·{' '}
                          {draftReframeMode === 'fill'
                            ? 'Rellenar pantalla'
                            : 'Fondo difuminado'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveStage(1)}
                      className="shrink-0 font-semibold text-brand-violet hover:underline"
                    >
                      Editar
                    </button>
                  </li>

                  {/* Switch Cortes de silencios */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          workspace.silenceCutsEnabled
                            ? 'text-emerald-600'
                            : 'text-text-secondary/40'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">
                          Cortes de silencios:{' '}
                        </span>
                        <span className="truncate text-text-secondary">
                          {workspace.silenceCutsEnabled
                            ? silenceAnalysis
                              ? `-${silenceAnalysis.removedSilenceSeconds}s (${draftCutPacing})`
                              : `Activo (${draftCutPacing})`
                            : 'Apagado (video sin cortes)'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-label="Activar o desactivar cortes de silencios"
                        aria-checked={workspace.silenceCutsEnabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            silenceCutsEnabled: !prev.silenceCutsEnabled
                          }))
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          workspace.silenceCutsEnabled
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-surface text-text-secondary'
                        }`}
                      >
                        {workspace.silenceCutsEnabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage(2)}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </li>

                  {/* Switch Subtítulos */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          workspace.subtitlesEnabled && transcript
                            ? 'text-emerald-600'
                            : 'text-text-secondary/40'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Subtítulos: </span>
                        <span className="truncate text-text-secondary">
                          {workspace.subtitlesEnabled
                            ? transcript
                              ? `${activePreset.name} · ${transcript.words.length} palabras`
                              : `${activePreset.name} (sin transcripción)`
                            : 'Apagados (video limpio)'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-label="Activar o desactivar subtítulos"
                        aria-checked={workspace.subtitlesEnabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            subtitlesEnabled: !prev.subtitlesEnabled
                          }))
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          workspace.subtitlesEnabled
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-surface text-text-secondary'
                        }`}
                      >
                        {workspace.subtitlesEnabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage(2)}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </li>

                  {/* Switch Logo de empresa */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          workspace.companyLogo.filePath && workspace.companyLogo.enabled
                            ? 'text-emerald-600'
                            : 'text-text-secondary/40'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Logo: </span>
                        <span className="truncate text-text-secondary">
                          {workspace.companyLogo.fileName
                            ? workspace.companyLogo.enabled
                              ? workspace.companyLogo.fileName
                              : `${workspace.companyLogo.fileName} (oculto)`
                            : 'Sin logo cargado'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {workspace.companyLogo.filePath && (
                        <button
                          type="button"
                          role="switch"
                          aria-label="Mostrar u ocultar logo"
                          aria-checked={workspace.companyLogo.enabled}
                          onClick={() =>
                            setWorkspace((prev) => ({
                              ...prev,
                              companyLogo: {
                                ...prev.companyLogo,
                                enabled: !prev.companyLogo.enabled
                              }
                            }))
                          }
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                            workspace.companyLogo.enabled
                              ? 'border-brand-violet bg-brand-violet text-white'
                              : 'border-border-subtle bg-surface text-text-secondary'
                          }`}
                        >
                          {workspace.companyLogo.enabled ? 'ON' : 'OFF'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLogoDialogOpen(true)}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Configurar
                      </button>
                    </div>
                  </li>

                  {/* Switch Tarjetas Virales */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          workspace.viralCards.enabled &&
                          workspace.viralCards.cards.length > 0
                            ? 'text-emerald-600'
                            : 'text-text-secondary/40'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Tarjetas Virales: </span>
                        <span className="truncate text-text-secondary">
                          {workspace.viralCards.enabled
                            ? `${workspace.viralCards.cards.length} tarjetas · ${workspace.viralCards.presetStyle}`
                            : 'Apagadas'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-label="Activar o desactivar tarjetas virales"
                        aria-checked={workspace.viralCards.enabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            viralCards: {
                              ...prev.viralCards,
                              enabled: !prev.viralCards.enabled
                            }
                          }))
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          workspace.viralCards.enabled
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-surface text-text-secondary'
                        }`}
                      >
                        {workspace.viralCards.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStage3Tab('ai');
                          setActiveStage(3);
                        }}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </li>

                  {/* Switch Escenas IA */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          workspace.motionStoryboard.enabled &&
                          workspace.motionStoryboard.scenes.length > 0
                            ? 'text-emerald-600'
                            : 'text-text-secondary/40'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Escenas IA: </span>
                        <span className="truncate text-text-secondary">
                          {workspace.motionStoryboard.enabled
                            ? `${workspace.motionStoryboard.scenes.length} escenas activas`
                            : 'Apagadas'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-label="Activar o desactivar escenas IA"
                        aria-checked={workspace.motionStoryboard.enabled}
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            motionStoryboard: {
                              ...prev.motionStoryboard,
                              enabled: !prev.motionStoryboard.enabled
                            }
                          }))
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                          workspace.motionStoryboard.enabled
                            ? 'border-brand-violet bg-brand-violet text-white'
                            : 'border-border-subtle bg-surface text-text-secondary'
                        }`}
                      >
                        {workspace.motionStoryboard.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStage3Tab('ai');
                          setActiveStage(3);
                        }}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </li>

                  {/* Voz y Música */}
                  <li className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary">Voz y Música: </span>
                        <span className="truncate text-text-secondary">
                          {workspace.audioEnhance === 'studio-podcast'
                            ? 'Voz Estudio Pro'
                            : workspace.audioEnhance === 'clean-voice'
                              ? 'Voz Limpia'
                              : 'Audio original'}
                          {workspace.backgroundMusic.fileName
                            ? ` + ${workspace.backgroundMusic.fileName}`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStage3Tab('audio');
                        setActiveStage(3);
                      }}
                      className="shrink-0 font-semibold text-brand-violet hover:underline"
                    >
                      Editar
                    </button>
                  </li>
                </ul>
              </div>

              {/* Estilo de Edición visual antes de exportar */}
              <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    Estilo de Edición (Tarjetas Virales)
                  </span>
                  <span className="text-[11px] font-medium text-text-secondary">
                    Elige el diseño visual antes de exportar
                  </span>
                </div>
                <ViralStylePresetSelector
                  compact
                  value={workspace.viralCards.presetStyle}
                  onChange={(presetStyle: ViralCardPresetStyle) =>
                    setWorkspace((prev) => ({
                      ...prev,
                      viralCards: {
                        ...prev.viralCards,
                        presetStyle
                      }
                    }))
                  }
                />
              </div>

              {/* Calidad, Portada PNG y Guardar Preset */}
              <div className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    Calidad del video MP4
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: 'fast',
                          title: 'Rápido · 720p',
                          sub: 'Ideal para revisar o enviar por WhatsApp'
                        },
                        {
                          id: 'high',
                          title: 'Alta calidad · 1080p',
                          sub: 'Máxima nitidez para publicar'
                        }
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          setWorkspace((prev) => ({
                            ...prev,
                            exportQuality: item.id as ExportQuality
                          }))
                        }
                        aria-pressed={workspace.exportQuality === item.id}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          workspace.exportQuality === item.id
                            ? 'border-brand-violet bg-surface-elevated text-text-primary'
                            : 'border-border-subtle bg-canvas text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <p className="text-xs font-bold">{item.title}</p>
                        <p className="mt-0.5 text-[11px] text-text-secondary">
                          {item.sub}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!mediaUrl}
                    onClick={() => setCaptureCoverNonce((n) => n + 1)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45 disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5 text-brand-violet" aria-hidden="true" />
                    Portada PNG (1 clic)
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveStylePreset()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs font-semibold text-brand-violet transition-colors hover:border-brand-violet/45"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Guardar estilo
                  </button>
                </div>

                {/* Botón principal Exportar MP4 */}
                {isExporting && engineProgress ? (
                  <div className="flex flex-col gap-2 rounded-2xl border border-brand-violet/30 bg-surface-elevated p-4">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-brand-violet transition-all duration-150"
                        style={{ width: `${Math.max(5, engineProgress.progressPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-text-primary">
                        {engineProgress.message}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          exportAbortRef.current?.abort();
                          void window.lumacut?.cancelEngineTask(project.id);
                        }}
                        className="font-semibold text-brand-violet hover:underline"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={
                      !window.lumacut ||
                      (!effectivePreviewSourcePath && enabledClips.length === 0)
                    }
                    onClick={() => void handleExportMp4()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-accent-amber px-5 py-4 text-sm font-bold text-[#1B1528] shadow-sm transition-colors hover:bg-accent-amber-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Exportar MP4
                  </button>
                )}

                {exportedPath && !isExporting && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ¡Video exportado listo!
                    </span>
                    <button
                      type="button"
                      onClick={() => void window.lumacut?.showItemInFolder(exportedPath)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Abrir carpeta del video
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-start pt-1">
                <button
                  type="button"
                  onClick={() => setActiveStage(3)}
                  className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-xs font-semibold text-text-primary hover:border-brand-violet/45"
                >
                  ← Etapa 3
                </button>
              </div>
            </section>

            <section className="lg:col-span-6">{renderPreviewPanel()}</section>
          </div>
        )}
      </main>

      <dialog
        ref={toolsDialogRef}
        aria-labelledby={toolsDialogTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="m-auto w-[min(94vw,760px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h1 id={toolsDialogTitleId} className="text-lg font-bold text-text-primary">
            Herramientas de edición local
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

        <ToolsInstallerPanel alwaysExpanded />
      </dialog>

      <dialog
        ref={aiDialogRef}
        aria-labelledby={aiDialogTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="m-auto w-[min(94vw,860px)] rounded-2xl border border-border-subtle bg-surface p-6 text-text-primary shadow-2xl shadow-brand-violet/20"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h1 id={aiDialogTitleId} className="text-lg font-bold text-text-primary">
            Guía IA · 3 Agentes de Edición Profesional
          </h1>
          <button
            type="button"
            autoFocus
            onClick={() => aiDialogRef.current?.close()}
            aria-label="Cerrar ventana"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-text-secondary transition-colors hover:text-text-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <AiDirectorPanel
          reviewInput={{
            projectTitle: draftTitle,
            aspectRatio: draftAspectRatio,
            currentPresetId: draftPresetId,
            currentPacing: draftCutPacing,
            currentReframeMode: draftReframeMode,
            currentDynamicZoom: draftDynamicZoom,
            currentSfxIntensity: draftSfxIntensity,
            videoMetadata,
            silenceAnalysis,
            transcript
          }}
          skillsInstalled={aiSkillsReady}
          onInstallSkillsClick={() => {
            setAiDialogOpen(false);
            setToolsDialogOpen(true);
          }}
          onApplyReview={handleApplyAiReview}
        />
      </dialog>

      <CompanyLogoDialog
        open={logoDialogOpen}
        logo={workspace.companyLogo}
        logoUrl={logoUrl}
        onClose={() => setLogoDialogOpen(false)}
        onChange={(nextLogo) =>
          setWorkspace((prev) => ({ ...prev, companyLogo: nextLogo }))
        }
        onPickLogoFile={handlePickCompanyLogo}
      />

      <AiPromptDialog
        open={aiPromptDialogOpen}
        isBusy={isApplyingChatEdit}
        canUndo={Boolean(undoAiSnapshot)}
        history={aiPromptHistory}
        onClose={() => setAiPromptDialogOpen(false)}
        onSubmitPrompt={executeAiPromptRequest}
        onUndoLast={handleUndoLastAi}
      />
    </div>
  );
};
