import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import type { StylePresetFile, SubtitlePresetId } from '@engine/types';
import type { UserProfile } from '@shared/types';
import { db } from './firebase';

export async function saveUserStylePreset(
  user: UserProfile,
  name: string,
  basePresetId: SubtitlePresetId,
  stylePreset: StylePresetFile
): Promise<void> {
  const cleanName = name.trim().slice(0, 80) || 'Mi estilo viral';

  const configMap: Record<string, unknown> = {
    version: stylePreset.version,
    presetId: stylePreset.presetId,
    cutPacing: stylePreset.cutPacing,
    reframeMode: stylePreset.reframeMode,
    dynamicZoom: stylePreset.dynamicZoom,
    sfxIntensity: stylePreset.sfxIntensity
  };

  if (!db) {
    throw new Error('Cloud Firestore no está inicializado.');
  }

  await addDoc(collection(db, 'users', user.uid, 'presets'), {
    ownerUid: user.uid,
    name: cleanName,
    basePresetId,
    config: configMap,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}
