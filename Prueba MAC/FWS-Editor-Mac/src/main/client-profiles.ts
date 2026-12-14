import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { DEFAULT_BRAND_KITS } from '../engine/motion/storyboard-generator';
import { DEFAULT_COMPANY_LOGO } from '../engine/project-files';
import type { ClientBrandProfile } from '../engine/types';

function getClientsStorePath(): string {
  return path.join(app.getPath('userData'), 'fws-clients.json');
}

export function listClientProfiles(): ClientBrandProfile[] {
  const filePath = getClientsStorePath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .map((item) => ({
        id: item.id,
        name: item.name,
        brandKit: { ...DEFAULT_BRAND_KITS[0], ...(item.brandKit ?? {}) },
        companyLogo: { ...DEFAULT_COMPANY_LOGO, ...(item.companyLogo ?? {}) },
        presetId: item.presetId ?? 'hormozi',
        audioEnhance: item.audioEnhance ?? 'clean-voice',
        defaultMusicPath:
          typeof item.defaultMusicPath === 'string' ? item.defaultMusicPath : null,
        defaultMusicName:
          typeof item.defaultMusicName === 'string' ? item.defaultMusicName : null,
        updatedAt:
          typeof item.updatedAt === 'string'
            ? item.updatedAt
            : new Date().toISOString()
      }));
  } catch {
    return [];
  }
}

function writeProfilesAtomic(filePath: string, data: ClientBrandProfile[]): void {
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

export function saveClientProfile(
  profile: ClientBrandProfile
): ClientBrandProfile[] {
  const existing = listClientProfiles();
  const nextProfile: ClientBrandProfile = {
    ...profile,
    name: profile.name.trim() || 'Cliente sin nombre',
    updatedAt: new Date().toISOString()
  };

  const idx = existing.findIndex((p) => p.id === nextProfile.id);
  const updated =
    idx >= 0
      ? existing.map((p) => (p.id === nextProfile.id ? nextProfile : p))
      : [nextProfile, ...existing];

  writeProfilesAtomic(getClientsStorePath(), updated);
  return updated;
}

export function deleteClientProfile(profileId: string): ClientBrandProfile[] {
  const updated = listClientProfiles().filter((p) => p.id !== profileId);
  writeProfilesAtomic(getClientsStorePath(), updated);
  return updated;
}
