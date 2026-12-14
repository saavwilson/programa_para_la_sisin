import type {
  CutPacing,
  ReframeMode,
  SfxIntensity,
  SubtitlePresetId
} from '../engine/types';

export type AiAgentId = 'retention-director' | 'subtitle-stylist' | 'final-qa';

export interface AiSkillDefinition {
  id: AiAgentId;
  skillName: string;
  agentTitle: string;
  summary: string;
  instructions: string;
}

export interface InstalledAiSkillsBundle {
  installed: boolean;
  skillsDir: string | null;
  version: string | null;
  skills: AiSkillDefinition[];
}

export interface AntigravityDetectionResult {
  installed: boolean;
  executablePath: string | null;
}

export interface RetentionAgentOutput {
  hookScore: number;
  hookDiagnosis: string;
  suggestedHookLine: string;
  recommendedPacing: CutPacing;
  recommendedDynamicZoom: boolean;
  pacingReason: string;
}

export interface TranscriptWordCorrection {
  index: number;
  correctedWord: string;
}

export interface StylistAgentOutput {
  recommendedPresetId: SubtitlePresetId;
  recommendedReframeMode: ReframeMode;
  styleReason: string;
  wordCorrections: TranscriptWordCorrection[];
}

export interface FinalQaAgentOutput {
  readinessScore: number;
  recommendedSfxIntensity: SfxIntensity;
  qaChecklist: string[];
  suggestedTitle: string;
  suggestedDescription: string;
  suggestedHashtags: string[];
}

export interface AiEditorialReview {
  source: 'firebase-ai-logic' | 'local-skill-fallback';
  modelUsed: string;
  generatedAt: string;
  notice: string | null;
  retention: RetentionAgentOutput;
  stylist: StylistAgentOutput;
  finalQa: FinalQaAgentOutput;
}

export interface AiReviewProgressEvent {
  agentId: AiAgentId;
  step: 1 | 2 | 3;
  totalSteps: 3;
  pct: number;
  message: string;
}
