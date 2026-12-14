import type {
  AspectRatio,
  ClientBrandProfile,
  CutPacing,
  EngineStatus,
  EngineTaskResult,
  ExportMp4Options,
  ExportProgressEvent,
  ExportQuality,
  FolderScanResult,
  GraphicIntensity,
  MotionScene,
  ProjectWorkspaceFile,
  ReactiveGraphicCue,
  ReframeMode,
  ReferenceAnalysisResult,
  SfxIntensity,
  SilenceAnalysisResult,
  SourceClip,
  StylePresetFile,
  SubtitlePreset,
  SubtitlePresetId,
  TranscriptDocument,
  VideoMetadata,
  ViralCardItem,
  ViralCardPresetStyle
} from '../engine/types';
import type {
  AntigravityDetectionResult,
  InstalledAiSkillsBundle
} from './ai';
import type { ToolId, ToolProgressEvent, ToolStatus } from './tools';

export * from './tools';
export * from './ai';
export type { ClientBrandProfile };

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
  electronVersion: string;
  nodeVersion: string;
  phase: number;
  engineStatus: EngineStatus;
}

export type ProjectStatus = 'draft' | 'processing' | 'exported';

export interface ProjectSettings {
  reframeMode: ReframeMode;
  cutPacing: CutPacing;
  dynamicZoom: boolean;
  sfxIntensity: SfxIntensity;
}

export interface LumaProject {
  id: string;
  ownerUid: string;
  title: string;
  aspectRatio: AspectRatio;
  presetId: SubtitlePresetId;
  presetName: string;
  status: ProjectStatus;
  thumbnailUrl: string | null;
  localSourcePath: string | null;
  localOutputPath: string | null;
  localStylePresetPath: string | null;
  localTranscriptPath: string | null;
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  title: string;
  aspectRatio: AspectRatio;
  presetId: SubtitlePresetId;
  localSourcePath: string | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  mode: 'firebase';
}

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export interface AuthCapabilities {
  isReady: boolean;
  authMethod: 'firebase-bridge' | 'desktop-oauth';
  firebaseProjectId: string;
}

export interface GoogleOAuthTokens {
  idToken?: string;
  accessToken?: string;
}

export interface SourcePathInspection {
  kind: 'folder' | 'file' | 'missing';
  path: string;
}

export interface AssembleClipsInput {
  projectId: string;
  clips: SourceClip[];
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  existingSignature?: string | null;
}

export interface AssembleClipsResult {
  outputPath: string;
  signature: string;
  durationSeconds: number;
  wasAssembled: boolean;
}

export interface AnalyzeAndTranscribeInput {
  projectId: string;
  inputPath: string;
  pacing: CutPacing;
  language?: string;
  clips?: SourceClip[];
  aspectRatio?: AspectRatio;
  reframeMode?: ReframeMode;
  existingSignature?: string | null;
  graphicsIntensity?: GraphicIntensity;
  runSilenceAnalysis?: boolean;
  runTranscription?: boolean;
}

export interface AnalyzeAndTranscribeResult {
  effectiveSourcePath: string;
  assembledSignature: string | null;
  metadata: VideoMetadata;
  silenceAnalysis: SilenceAnalysisResult | null;
  transcript: TranscriptDocument | null;
  transcriptPath: string | null;
  graphicCues: ReactiveGraphicCue[];
  motionScenes: MotionScene[];
  warningMessage: string | null;
}

export interface MotionOverlaySessionInput {
  projectId: string;
  width: number;
  height: number;
  fps: number;
  fileName?: 'motion-overlay.mov' | 'subject-cutout.mov';
}

export interface RenderViralCardsInput {
  projectId: string;
  aspectRatio: AspectRatio;
  exportQuality: ExportQuality;
  fps: number;
  totalDurationSeconds: number;
  presetStyle: ViralCardPresetStyle;
  cards: ViralCardItem[];
}

export interface LoadedProjectAssets {
  transcript: TranscriptDocument | null;
  stylePreset: StylePresetFile | null;
  workspace: ProjectWorkspaceFile | null;
}

export interface LumaCutApi {
  getAppInfo: () => Promise<AppInfo>;
  getSubtitlePresets: () => Promise<SubtitlePreset[]>;
  getAuthCapabilities: () => Promise<AuthCapabilities>;
  signInWithGoogle: (firebaseConfig?: FirebasePublicConfig) => Promise<GoogleOAuthTokens>;
  cancelGoogleSignIn: () => Promise<void>;
  pickVideoFile: () => Promise<string | null>;
  pickSourceFolder: () => Promise<string | null>;
  pickAudioFile: () => Promise<string | null>;
  pickImageFile: () => Promise<string | null>;
  pickExportPath: (defaultName: string) => Promise<string | null>;
  saveCoverPng: (defaultName: string, pngBytes: Uint8Array) => Promise<string | null>;
  authorizeMediaFile: (filePath: string) => Promise<string | null>;
  getPathForFile: (file: File) => string;
  openExternalUrl: (url: string) => Promise<void>;
  showItemInFolder: (filePath: string) => Promise<void>;
  getToolsStatus: () => Promise<ToolStatus[]>;
  installTool: (toolId: ToolId) => Promise<ToolStatus>;
  cancelToolInstall: (toolId: ToolId) => Promise<void>;
  uninstallTool: (toolId: ToolId) => Promise<ToolStatus>;
  onToolProgress: (listener: (event: ToolProgressEvent) => void) => () => void;
  probeVideo: (filePath: string) => Promise<VideoMetadata>;
  inspectSourcePath: (targetPath: string) => Promise<SourcePathInspection>;
  scanVideoFolder: (folderPath: string) => Promise<FolderScanResult>;
  assembleProjectClips: (input: AssembleClipsInput) => Promise<AssembleClipsResult>;
  analyzeAndTranscribe: (
    input: AnalyzeAndTranscribeInput
  ) => Promise<AnalyzeAndTranscribeResult>;
  analyzeReferenceVideo: (filePath: string) => Promise<ReferenceAnalysisResult>;
  loadProjectAssets: (projectId: string) => Promise<LoadedProjectAssets>;
  saveProjectWorkspace: (
    projectId: string,
    workspace: ProjectWorkspaceFile
  ) => Promise<string>;
  saveStylePresetFile: (
    projectId: string,
    stylePreset: StylePresetFile
  ) => Promise<string>;
  saveTranscriptFile: (
    projectId: string,
    transcript: TranscriptDocument
  ) => Promise<string>;
  exportMp4: (options: ExportMp4Options) => Promise<EngineTaskResult>;
  startMotionOverlaySession: (input: MotionOverlaySessionInput) => Promise<void>;
  writeMotionOverlayFrame: (
    projectId: string,
    rgba: Uint8Array,
    fileName?: 'motion-overlay.mov' | 'subject-cutout.mov'
  ) => Promise<void>;
  finishMotionOverlaySession: (
    projectId: string,
    fileName?: 'motion-overlay.mov' | 'subject-cutout.mov'
  ) => Promise<string>;
  abortMotionOverlaySession: (projectId: string) => Promise<void>;
  renderViralCardsOverlay: (input: RenderViralCardsInput) => Promise<string>;
  cancelEngineTask: (projectId: string) => Promise<void>;
  onEngineProgress: (listener: (event: ExportProgressEvent) => void) => () => void;
  loadAiSkills: () => Promise<InstalledAiSkillsBundle>;
  detectAntigravity: () => Promise<AntigravityDetectionResult>;
  listClientProfiles: () => Promise<ClientBrandProfile[]>;
  saveClientProfile: (profile: ClientBrandProfile) => Promise<ClientBrandProfile[]>;
  deleteClientProfile: (profileId: string) => Promise<ClientBrandProfile[]>;
  ensureProjectThumbnail: (
    projectId: string,
    sourceVideoPath: string
  ) => Promise<string | null>;
  getProjectThumbnails: (
    projectIds: string[]
  ) => Promise<Record<string, string>>;
}
