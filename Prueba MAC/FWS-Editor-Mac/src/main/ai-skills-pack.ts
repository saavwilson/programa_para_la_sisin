import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AiSkillDefinition,
  AntigravityDetectionResult,
  InstalledAiSkillsBundle
} from '../shared/ai';

const execFileAsync = promisify(execFile);

export const AI_SKILLS_PACK_VERSION = '1.0.0';

export const DEFAULT_AI_SKILLS: AiSkillDefinition[] = [
  {
    id: 'retention-director',
    skillName: 'fws-retention-director',
    agentTitle: 'Agente 1 · Director de Ritmo y Retención',
    summary:
      'Evalúa el gancho de los primeros 3 segundos y define ritmo de cortes y zoom dinámico.',
    instructions: [
      'Analiza la primera frase del guion para detectar saludos lentos o muletillas.',
      'Propón un gancho directo de máximo 10 palabras si el arranque es débil.',
      'Recomienda recommendedPacing ("fast" para tips cortos <45s en 9:16, "viral" estándar, "smooth" para 16:9 o narrativas pausadas) y recommendedDynamicZoom (boolean).'
    ].join('\n')
  },
  {
    id: 'subtitle-stylist',
    skillName: 'fws-subtitle-stylist',
    agentTitle: 'Agente 2 · Diseñador de Estilo y Subtítulos',
    summary:
      'Elige el preset viral óptimo, el reencuadre inteligente y pule ortografía sin mover timestamps.',
    instructions: [
      'Selecciona recommendedPresetId entre "hormozi", "apple-minimal", "neon-karaoke" y "editorial-capsule".',
      'Recomienda recommendedReframeMode ("fill" o "blur-bg") considerando si la orientación cruda coincide con la salida.',
      'Devuelve wordCorrections con el índice exacto de cada palabra de transcript.json que requiera tilde, mayúscula o corrección ortográfica sin fusionar ni dividir palabras.'
    ].join('\n')
  },
  {
    id: 'final-qa',
    skillName: 'fws-final-qa',
    agentTitle: 'Agente 3 · Supervisor de Pulido Final (QA)',
    summary:
      'Audita la duración, ajusta intensidad de SFX y genera título, descripción y hashtags.',
    instructions: [
      'Evalúa la duración resultante frente al formato elegido (9:16 <= 60s ideal; 16:9 flexible).',
      'Define recommendedSfxIntensity ("low", "medium" o "high") acorde al ritmo y formato.',
      'Entrega readinessScore (0-100), qaChecklist breve en español, suggestedTitle, suggestedDescription y suggestedHashtags.'
    ].join('\n')
  }
];

function renderSkillMarkdown(skill: AiSkillDefinition): string {
  return [
    '---',
    `name: ${skill.skillName}`,
    `description: ${skill.summary}`,
    '---',
    '',
    `# ${skill.agentTitle}`,
    '',
    skill.instructions,
    ''
  ].join('\n');
}

export function installAiAgentsPack(targetDir: string): string {
  fs.mkdirSync(targetDir, { recursive: true });

  for (const skill of DEFAULT_AI_SKILLS) {
    const skillDir = path.join(targetDir, skill.skillName);
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      renderSkillMarkdown(skill),
      'utf-8'
    );
  }

  const manifestPath = path.join(targetDir, 'agents-manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        version: AI_SKILLS_PACK_VERSION,
        installedAt: new Date().toISOString(),
        skills: DEFAULT_AI_SKILLS.map((s) => ({
          id: s.id,
          skillName: s.skillName,
          agentTitle: s.agentTitle,
          summary: s.summary
        }))
      },
      null,
      2
    ),
    'utf-8'
  );

  return targetDir;
}

export function isAiAgentsPackInstalled(targetDir: string): boolean {
  if (!fs.existsSync(path.join(targetDir, 'agents-manifest.json'))) {
    return false;
  }
  return DEFAULT_AI_SKILLS.every((skill) =>
    fs.existsSync(path.join(targetDir, skill.skillName, 'SKILL.md'))
  );
}

export function loadInstalledAiSkills(targetDir: string): InstalledAiSkillsBundle {
  if (!isAiAgentsPackInstalled(targetDir)) {
    return {
      installed: false,
      skillsDir: null,
      version: null,
      skills: []
    };
  }

  let version: string | null = AI_SKILLS_PACK_VERSION;
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(targetDir, 'agents-manifest.json'), 'utf-8')
    ) as { version?: string };
    version = raw.version ?? AI_SKILLS_PACK_VERSION;
  } catch {
    // ignore
  }

  const loadedSkills: AiSkillDefinition[] = DEFAULT_AI_SKILLS.map((skill) => {
    const mdPath = path.join(targetDir, skill.skillName, 'SKILL.md');
    const content = fs.existsSync(mdPath)
      ? fs.readFileSync(mdPath, 'utf-8')
      : skill.instructions;
    return {
      ...skill,
      instructions: content
    };
  });

  return {
    installed: true,
    skillsDir: targetDir,
    version,
    skills: loadedSkills
  };
}

export async function detectAntigravityCli(): Promise<AntigravityDetectionResult> {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    const { stdout } = await execFileAsync(cmd, ['agy'], { timeout: 2500 });
    const firstMatch = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstMatch && fs.existsSync(firstMatch)) {
      return { installed: true, executablePath: firstMatch };
    }
  } catch {
    // not in PATH; check standard locations below
  }

  const home = os.homedir();
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(
            process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'),
            'Programs',
            'antigravity',
            'Antigravity.exe'
          ),
          path.join(
            process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'),
            'Programs',
            'antigravity',
            'bin',
            'agy.cmd'
          )
        ]
      : [
          '/Applications/Antigravity.app',
          '/usr/local/bin/agy',
          '/opt/homebrew/bin/agy',
          path.join(home, '.local', 'bin', 'agy')
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { installed: true, executablePath: candidate };
    }
  }

  return { installed: false, executablePath: null };
}
