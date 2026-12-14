export type AspectRatio = '9:16' | '16:9';

export type ReframeMode = 'fill' | 'blur-bg';

export type CutPacing = 'smooth' | 'viral' | 'fast';

export type SfxIntensity = 'low' | 'medium' | 'high';

export type AudioEnhancePreset = 'off' | 'clean-voice' | 'studio-podcast';

export type GraphicCueKind =
  | 'stat-counter'
  | 'keyword-callout'
  | 'checklist-card'
  | 'quote-highlight'
  | 'callout-alert';

export type GraphicPosition = 'top' | 'upper-center';

export type GraphicIntensity = 'subtle' | 'dynamic' | 'viral';

export interface SourceClip {
  id: string;
  path: string;
  fileName: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  orientation: 'vertical' | 'horizontal' | 'square';
  enabled: boolean;
}

export interface FolderScanResult {
  folderPath: string;
  clips: SourceClip[];
  totalDurationSeconds: number;
}

export interface BackgroundMusicConfig {
  filePath: string | null;
  fileName: string | null;
  volumePct: number;
  autoDucking: boolean;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  startOffsetSeconds: number;
}

export interface ReactiveGraphicCue {
  id: string;
  kind: GraphicCueKind;
  start: number;
  end: number;
  badge: string;
  headline: string;
  subtext?: string;
  metricValue?: number;
  accentColor: 'amber' | 'lavender' | 'violet';
  position: GraphicPosition;
  triggerWord: string;
}

export interface ReactiveGraphicsConfig {
  enabled: boolean;
  showVoiceWave: boolean;
  intensity: GraphicIntensity;
  cues: ReactiveGraphicCue[];
}

export interface BrandKit {
  id: string;
  name: string;
  stageBgColor: string;
  accentColor: string;
  secondaryColor: string;
  cardBgColor: string;
  cardTextColor: string;
  textScale: number;
  showGrid: boolean;
}

export type MotionSceneKind =
  | 'behind-subject-title'
  | 'ui-checklist-window'
  | 'ui-chat-prompt'
  | 'floating-cards-cascade'
  | 'before-after-reveal'
  | 'hand-drawn-arrow-callout'
  | 'cta-browser-card';

export type MotionSfxType =
  | 'none'
  | 'whoosh'
  | 'pop'
  | 'ding'
  | 'riser'
  | 'click';

export type MotionDensity = 'minimal' | 'balanced' | 'dynamic';

export interface MotionScene {
  id: string;
  kind: MotionSceneKind;
  start: number;
  end: number;
  side: 'left' | 'right' | 'full';
  badge: string;
  headline: string;
  subtext?: string;
  items?: string[];
  pillLabel?: string;
  useSubjectCutout?: boolean;
  sfx: MotionSfxType;
  triggerPhrase: string;
}

export interface MotionStoryboardConfig {
  enabled: boolean;
  subjectCutoutEnabled: boolean;
  showVoiceWave: boolean;
  breathingSeconds: number;
  density: MotionDensity;
  scenes: MotionScene[];
}

export type ViralCardPresetStyle =
  | 'cyber-glass'
  | 'editorial-vox'
  | 'tactile-paper'
  | 'minimal-pro';

export type ViralCardTemplate =
  | 'metric_hero'
  | 'trend_chart'
  | 'vs_split'
  | 'step_list'
  | 'quote_callout';

export type ViralCardPosition = 'left' | 'right' | 'center-back';

export interface MetricHeroCardData {
  eyebrow: string;
  value: number;
  prefix?: string;
  suffix?: string;
  caption: string;
}

export interface TrendChartCardData {
  title: string;
  points: number[];
  labels?: string[];
  highlight_value: string;
}

export interface VsSplitCardData {
  left_label: string;
  left_sub: string;
  right_label: string;
  right_sub: string;
  winner: 'left' | 'right';
}

export interface StepListItem {
  text: string;
  at_offset: number;
}

export interface StepListCardData {
  title: string;
  items: StepListItem[];
}

export interface QuoteCalloutCardData {
  tag: string;
  headline: string;
  body: string;
}

export type ViralCardItem =
  | {
      id: string;
      template: 'metric_hero';
      start_sec: number;
      duration_sec: number;
      position: ViralCardPosition;
      data: MetricHeroCardData;
    }
  | {
      id: string;
      template: 'trend_chart';
      start_sec: number;
      duration_sec: number;
      position: ViralCardPosition;
      data: TrendChartCardData;
    }
  | {
      id: string;
      template: 'vs_split';
      start_sec: number;
      duration_sec: number;
      position: ViralCardPosition;
      data: VsSplitCardData;
    }
  | {
      id: string;
      template: 'step_list';
      start_sec: number;
      duration_sec: number;
      position: ViralCardPosition;
      data: StepListCardData;
    }
  | {
      id: string;
      template: 'quote_callout';
      start_sec: number;
      duration_sec: number;
      position: ViralCardPosition;
      data: QuoteCalloutCardData;
    };

export interface ViralCardsPlan {
  preset_style: ViralCardPresetStyle;
  cards: ViralCardItem[];
}

export interface ViralCardsConfig {
  enabled: boolean;
  presetStyle: ViralCardPresetStyle;
  subjectCutoutForCenterBack: boolean;
  cards: ViralCardItem[];
}

export type LogoCorner =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export type LogoVisibility = 'always' | 'intro-outro' | 'outro-only';

export type LogoBackdrop = 'none' | 'dark-pill' | 'light-pill';

export interface CompanyLogoConfig {
  filePath: string | null;
  fileName: string | null;
  enabled: boolean;
  corner: LogoCorner;
  visibility: LogoVisibility;
  sizePct: number;
  opacityPct: number;
  backdrop: LogoBackdrop;
}

export type ExportQuality = 'fast' | 'high';

export interface ClientBrandProfile {
  id: string;
  name: string;
  brandKit: BrandKit;
  companyLogo: CompanyLogoConfig;
  presetId: SubtitlePresetId;
  audioEnhance: AudioEnhancePreset;
  defaultMusicPath: string | null;
  defaultMusicName: string | null;
  updatedAt: string;
}

export interface ProjectWorkspaceFile {
  version: 1;
  rawFolderPath: string | null;
  clips: SourceClip[];
  assembledVideoPath: string | null;
  assembledSignature: string | null;
  audioEnhance: AudioEnhancePreset;
  backgroundMusic: BackgroundMusicConfig;
  reactiveGraphics: ReactiveGraphicsConfig;
  brandKit: BrandKit;
  motionStoryboard: MotionStoryboardConfig;
  viralCards: ViralCardsConfig;
  companyLogo: CompanyLogoConfig;
  exportQuality: ExportQuality;
  clientProfileId: string | null;
  silenceCutsEnabled: boolean;
  subtitlesEnabled: boolean;
}

export type SubtitlePresetId =
  | 'hormozi'
  | 'apple-minimal'
  | 'neon-karaoke'
  | 'editorial-capsule';

export interface SubtitleLayoutConfig {
  fontSizePx: number;
  safeMarginBottomPct: number;
  safeMarginXPercent: number;
  maxWordsPerLine: number;
}

export interface SubtitlePreset {
  id: SubtitlePresetId;
  name: string;
  subtitle: string;
  description: string;
  fontWeight: number;
  uppercase: boolean;
  wordsPerChunk: number;
  activeWordColor: string;
  textColor: string;
  glowColor?: string;
  backdropBlur?: boolean;
  animation: 'pop' | 'fade' | 'karaoke' | 'slide';
  layoutByAspect: Record<AspectRatio, SubtitleLayoutConfig>;
  sampleWords: string[];
  activeSampleIndex: number;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface TranscriptDocument {
  version: 1;
  language: string;
  durationSeconds: number;
  words: TranscriptWord[];
}

export interface StylePresetFile {
  version: 1;
  presetId: SubtitlePresetId;
  customFontWeight?: number;
  customActiveWordColor?: string;
  cutPacing: CutPacing;
  reframeMode: ReframeMode;
  dynamicZoom: boolean;
  sfxIntensity: SfxIntensity;
  audioEnhance?: AudioEnhancePreset;
  graphicsIntensity?: GraphicIntensity;
  layoutOverrides?: Partial<Record<AspectRatio, Partial<SubtitleLayoutConfig>>>;
}

export type EngineModuleState = 'ready' | 'pending-phase-3' | 'missing-tool';

export interface EngineStatus {
  ffmpeg: EngineModuleState;
  whisper: EngineModuleState;
  presetsLoaded: number;
}

export interface VideoMetadata {
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  hasAudio: boolean;
  orientation: 'vertical' | 'horizontal' | 'square';
}

export interface SpeechSegment {
  start: number;
  end: number;
  duration: number;
}

export interface SilenceAnalysisResult {
  durationSeconds: number;
  silenceThresholdSeconds: number;
  segments: SpeechSegment[];
  removedSilenceSeconds: number;
  resultingDurationSeconds: number;
}

export interface ReferenceAnalysisResult {
  aspectRatio: AspectRatio;
  recommendedPacing: CutPacing;
  averagePauseSeconds: number;
  estimatedCutsPerMinute: number;
}

export interface ExportProgressEvent {
  projectId: string;
  stage:
    | 'assembling'
    | 'analyzing'
    | 'transcribing'
    | 'rendering'
    | 'done'
    | 'error'
    | 'cancelled';
  progressPct: number;
  message: string;
  outputPath?: string | null;
  errorMessage?: string | null;
}

export interface ExportMp4Options {
  projectId: string;
  inputPath: string;
  outputPath: string;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  cutPacing: CutPacing;
  dynamicZoom: boolean;
  sfxIntensity: SfxIntensity;
  presetId: SubtitlePresetId;
  segments?: SpeechSegment[];
  transcript?: TranscriptDocument | null;
  clips?: SourceClip[];
  existingSignature?: string | null;
  audioEnhance?: AudioEnhancePreset;
  backgroundMusic?: BackgroundMusicConfig;
  reactiveGraphics?: ReactiveGraphicsConfig;
  motionOverlayPath?: string | null;
  motionScenes?: MotionScene[];
  cardsOverlayPath?: string | null;
  subjectCutoutPath?: string | null;
  targetFps?: number;
  exportQuality?: ExportQuality;
  silenceCutsEnabled?: boolean;
  subtitlesEnabled?: boolean;
}

export interface EngineTaskResult {
  outputPath: string;
  durationSeconds: number;
  sizeBytes: number;
}
