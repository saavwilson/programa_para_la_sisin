import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  DEFAULT_BRAND_KITS,
  DEFAULT_MOTION_STORYBOARD
} from './motion/storyboard-generator';
import type {
  BackgroundMusicConfig,
  CompanyLogoConfig,
  ProjectWorkspaceFile,
  ReactiveGraphicsConfig,
  StylePresetFile,
  TranscriptDocument,
  ViralCardPresetStyle,
  ViralCardsConfig
} from './types';

export const DEFAULT_VIRAL_CARDS: ViralCardsConfig = {
  enabled: true,
  presetStyle: 'cyber-glass',
  subjectCutoutForCenterBack: true,
  cards: []
};

const VALID_VIRAL_PRESET_STYLES = new Set<ViralCardPresetStyle>([
  'cyber-glass',
  'editorial-vox',
  'tactile-paper',
  'minimal-pro'
]);

export const DEFAULT_COMPANY_LOGO: CompanyLogoConfig = {
  filePath: null,
  fileName: null,
  enabled: true,
  corner: 'top-left',
  visibility: 'always',
  sizePct: 14,
  opacityPct: 92,
  backdrop: 'none'
};

export const DEFAULT_BACKGROUND_MUSIC: BackgroundMusicConfig = {
  filePath: null,
  fileName: null,
  volumePct: 18,
  autoDucking: true,
  fadeInSeconds: 0.8,
  fadeOutSeconds: 1.5,
  startOffsetSeconds: 0
};

export const DEFAULT_REACTIVE_GRAPHICS: ReactiveGraphicsConfig = {
  enabled: true,
  showVoiceWave: true,
  intensity: 'dynamic',
  cues: []
};

export function createDefaultProjectWorkspace(): ProjectWorkspaceFile {
  return {
    version: 1,
    rawFolderPath: null,
    clips: [],
    assembledVideoPath: null,
    assembledSignature: null,
    audioEnhance: 'clean-voice',
    backgroundMusic: { ...DEFAULT_BACKGROUND_MUSIC },
    reactiveGraphics: { ...DEFAULT_REACTIVE_GRAPHICS, cues: [] },
    brandKit: { ...DEFAULT_BRAND_KITS[0] },
    motionStoryboard: { ...DEFAULT_MOTION_STORYBOARD, scenes: [] },
    viralCards: { ...DEFAULT_VIRAL_CARDS, cards: [] },
    companyLogo: { ...DEFAULT_COMPANY_LOGO },
    exportQuality: 'high',
    clientProfileId: null,
    silenceCutsEnabled: true,
    subtitlesEnabled: true
  };
}

function getProjectsRootDir(): string {
  return path.join(app.getPath('userData'), 'fws-projects');
}

export function getProjectWorkDir(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(getProjectsRootDir(), safeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getProjectAssetPath(projectId: string, filename: string): string {
  return path.join(getProjectWorkDir(projectId), filename);
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    fs.renameSync(tempPath, filePath);
  } catch {
    fs.copyFileSync(tempPath, filePath);
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

export function saveStylePresetFile(
  projectId: string,
  presetFile: StylePresetFile
): string {
  const filePath = getProjectAssetPath(projectId, 'style-preset.json');
  writeJsonAtomic(filePath, presetFile);
  return filePath;
}

export function loadStylePresetFile(projectId: string): StylePresetFile | null {
  const filePath = getProjectAssetPath(projectId, 'style-preset.json');
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as StylePresetFile;
  } catch {
    return null;
  }
}

export function saveTranscriptFile(
  projectId: string,
  transcript: TranscriptDocument
): string {
  const filePath = getProjectAssetPath(projectId, 'transcript.json');
  writeJsonAtomic(filePath, transcript);
  return filePath;
}

export function loadTranscriptFile(projectId: string): TranscriptDocument | null {
  const filePath = getProjectAssetPath(projectId, 'transcript.json');
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as TranscriptDocument;
  } catch {
    return null;
  }
}

export function saveProjectWorkspaceFile(
  projectId: string,
  workspace: ProjectWorkspaceFile
): string {
  const filePath = getProjectAssetPath(projectId, 'project-workspace.json');
  writeJsonAtomic(filePath, workspace);
  return filePath;
}

export function loadProjectWorkspaceFile(
  projectId: string
): ProjectWorkspaceFile | null {
  const filePath = getProjectAssetPath(projectId, 'project-workspace.json');
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = JSON.parse(
      fs.readFileSync(filePath, 'utf-8')
    ) as Partial<ProjectWorkspaceFile>;
    const defaults = createDefaultProjectWorkspace();
    return {
      version: 1,
      rawFolderPath:
        typeof raw.rawFolderPath === 'string' ? raw.rawFolderPath : null,
      clips: Array.isArray(raw.clips) ? raw.clips : [],
      assembledVideoPath:
        typeof raw.assembledVideoPath === 'string'
          ? raw.assembledVideoPath
          : null,
      assembledSignature:
        typeof raw.assembledSignature === 'string'
          ? raw.assembledSignature
          : null,
      audioEnhance:
        raw.audioEnhance === 'off' ||
        raw.audioEnhance === 'clean-voice' ||
        raw.audioEnhance === 'studio-podcast'
          ? raw.audioEnhance
          : defaults.audioEnhance,
      backgroundMusic: {
        ...DEFAULT_BACKGROUND_MUSIC,
        ...(raw.backgroundMusic ?? {})
      },
      reactiveGraphics: {
        ...DEFAULT_REACTIVE_GRAPHICS,
        ...(raw.reactiveGraphics ?? {}),
        cues: Array.isArray(raw.reactiveGraphics?.cues)
          ? raw.reactiveGraphics.cues
          : []
      },
      brandKit: {
        ...DEFAULT_BRAND_KITS[0],
        ...(raw.brandKit ?? {})
      },
      motionStoryboard: {
        ...DEFAULT_MOTION_STORYBOARD,
        ...(raw.motionStoryboard ?? {}),
        scenes: Array.isArray(raw.motionStoryboard?.scenes)
          ? raw.motionStoryboard.scenes
          : []
      },
      viralCards: {
        enabled:
          typeof raw.viralCards?.enabled === 'boolean'
            ? raw.viralCards.enabled
            : DEFAULT_VIRAL_CARDS.enabled,
        presetStyle: VALID_VIRAL_PRESET_STYLES.has(
          raw.viralCards?.presetStyle as ViralCardPresetStyle
        )
          ? (raw.viralCards!.presetStyle as ViralCardPresetStyle)
          : DEFAULT_VIRAL_CARDS.presetStyle,
        subjectCutoutForCenterBack:
          typeof raw.viralCards?.subjectCutoutForCenterBack === 'boolean'
            ? raw.viralCards.subjectCutoutForCenterBack
            : DEFAULT_VIRAL_CARDS.subjectCutoutForCenterBack,
        cards: Array.isArray(raw.viralCards?.cards) ? raw.viralCards.cards : []
      },
      companyLogo: {
        ...DEFAULT_COMPANY_LOGO,
        ...(raw.companyLogo ?? {})
      },
      exportQuality:
        raw.exportQuality === 'fast' || raw.exportQuality === 'high'
          ? raw.exportQuality
          : 'high',
      clientProfileId:
        typeof raw.clientProfileId === 'string' ? raw.clientProfileId : null,
      silenceCutsEnabled:
        typeof raw.silenceCutsEnabled === 'boolean'
          ? raw.silenceCutsEnabled
          : true,
      subtitlesEnabled:
        typeof raw.subtitlesEnabled === 'boolean' ? raw.subtitlesEnabled : true
    };
  } catch {
    return null;
  }
}
