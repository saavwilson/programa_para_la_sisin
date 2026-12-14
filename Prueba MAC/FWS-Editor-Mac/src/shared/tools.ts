export type ToolId =
  | 'ffmpeg'
  | 'whisper-engine'
  | 'whisper-model'
  | 'sfx-pack'
  | 'ai-agents';

export type ToolInstallState =
  | 'not-installed'
  | 'installing'
  | 'installed'
  | 'error';

export interface ToolStatus {
  id: ToolId;
  name: string;
  technicalName: string;
  description: string;
  estimatedSizeMb: number;
  state: ToolInstallState;
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  installedPath: string | null;
  version: string | null;
  errorMessage: string | null;
}

export interface ToolProgressEvent {
  id: ToolId;
  state: ToolInstallState;
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  message?: string;
  errorMessage?: string | null;
  installedPath?: string | null;
  version?: string | null;
}

export interface InstalledToolPaths {
  ffmpeg: string | null;
  ffprobe: string | null;
  whisperCli: string | null;
  whisperModel: string | null;
  sfxDir: string | null;
  aiAgentsDir: string | null;
}
