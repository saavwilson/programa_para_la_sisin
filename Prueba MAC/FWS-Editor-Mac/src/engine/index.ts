import { DEFAULT_SUBTITLE_PRESETS } from './presets/default-presets';
import type { EngineModuleState, EngineStatus } from './types';

export * from './types';
export { DEFAULT_SUBTITLE_PRESETS } from './presets/default-presets';
export * from './ffmpeg';
export * from './ffmpeg/exporter';
export * from './graphics/cue-generator';
export * from './motion/storyboard-generator';
export * from './motion/viral-cards-generator';
export * from './whisper';
export * from './subtitles/ass-generator';
export * from './subtitles/transcript-editor';
export * from './project-files';

export function getEngineStatus(
  ffmpegReady = false,
  whisperReady = false
): EngineStatus {
  const toState = (ready: boolean): EngineModuleState =>
    ready ? 'ready' : 'missing-tool';

  return {
    ffmpeg: toState(ffmpegReady),
    whisper: toState(whisperReady),
    presetsLoaded: DEFAULT_SUBTITLE_PRESETS.length
  };
}
