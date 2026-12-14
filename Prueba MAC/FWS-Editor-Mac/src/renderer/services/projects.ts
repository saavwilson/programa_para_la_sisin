import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type DocumentData
} from 'firebase/firestore';
import { DEFAULT_SUBTITLE_PRESETS } from '@engine/presets/default-presets';
import type {
  CreateProjectInput,
  LumaProject,
  ProjectSettings,
  UserProfile
} from '@shared/types';
import { db } from './firebase';

const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  reframeMode: 'fill',
  cutPacing: 'viral',
  dynamicZoom: true,
  sfxIntensity: 'medium'
};

function getPresetName(presetId: LumaProject['presetId']): string {
  return (
    DEFAULT_SUBTITLE_PRESETS.find((item) => item.id === presetId)?.name ??
    'Impacto Viral'
  );
}

function toIsoDate(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function mapDocToProject(id: string, data: DocumentData): LumaProject {
  const settingsData = (data.settings ?? {}) as Partial<ProjectSettings>;
  return {
    id,
    ownerUid: String(data.ownerUid ?? ''),
    title: String(data.title ?? 'Proyecto sin título'),
    aspectRatio: data.aspectRatio === '16:9' ? '16:9' : '9:16',
    presetId: data.presetId ?? 'hormozi',
    presetName: String(data.presetName ?? getPresetName(data.presetId ?? 'hormozi')),
    status:
      data.status === 'processing' || data.status === 'exported'
        ? data.status
        : 'draft',
    thumbnailUrl: typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : null,
    localSourcePath:
      typeof data.localSourcePath === 'string' ? data.localSourcePath : null,
    localOutputPath:
      typeof data.localOutputPath === 'string' ? data.localOutputPath : null,
    localStylePresetPath:
      typeof data.localStylePresetPath === 'string' ? data.localStylePresetPath : null,
    localTranscriptPath:
      typeof data.localTranscriptPath === 'string' ? data.localTranscriptPath : null,
    settings: {
      reframeMode: settingsData.reframeMode === 'blur-bg' ? 'blur-bg' : 'fill',
      cutPacing:
        settingsData.cutPacing === 'smooth' || settingsData.cutPacing === 'fast'
          ? settingsData.cutPacing
          : 'viral',
      dynamicZoom:
        typeof settingsData.dynamicZoom === 'boolean'
          ? settingsData.dynamicZoom
          : true,
      sfxIntensity:
        settingsData.sfxIntensity === 'low' || settingsData.sfxIntensity === 'high'
          ? settingsData.sfxIntensity
          : 'medium'
    },
    createdAt: toIsoDate(data.createdAt),
    updatedAt: toIsoDate(data.updatedAt)
  };
}

export function subscribeToUserProjects(
  user: UserProfile,
  onProjects: (projects: LumaProject[]) => void,
  onError: (message: string) => void
): () => void {
  if (!db) {
    onError('Cloud Firestore no está inicializado en esta sesión.');
    return () => undefined;
  }

  const projectsQuery = query(
    collection(db, 'users', user.uid, 'projects'),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    projectsQuery,
    (snapshot) => {
      const projects = snapshot.docs.map((item) =>
        mapDocToProject(item.id, item.data())
      );
      onProjects(projects);
    },
    (err) => {
      console.error('Error leyendo proyectos de Firestore:', err);
      onError(
        'No pudimos leer tus proyectos desde Cloud Firestore. Verifica que Firestore esté creado y las reglas publicadas.'
      );
    }
  );
}

export async function createUserProject(
  user: UserProfile,
  input: CreateProjectInput
): Promise<LumaProject> {
  const cleanTitle = input.title.trim() || 'Nuevo video';
  const presetName = getPresetName(input.presetId);
  const nowIso = new Date().toISOString();

  if (!db) {
    throw new Error('Inicia sesión con Google para crear proyectos en Firestore.');
  }

  const payload = {
    ownerUid: user.uid,
    title: cleanTitle,
    aspectRatio: input.aspectRatio,
    presetId: input.presetId,
    presetName,
    status: 'draft',
    thumbnailUrl: null,
    localSourcePath: input.localSourcePath,
    localOutputPath: null,
    localStylePresetPath: null,
    localTranscriptPath: null,
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const docRef = await addDoc(
    collection(db, 'users', user.uid, 'projects'),
    payload
  );

  return {
    id: docRef.id,
    ownerUid: user.uid,
    title: cleanTitle,
    aspectRatio: input.aspectRatio,
    presetId: input.presetId,
    presetName,
    status: 'draft',
    thumbnailUrl: null,
    localSourcePath: input.localSourcePath,
    localOutputPath: null,
    localStylePresetPath: null,
    localTranscriptPath: null,
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export async function duplicateUserProject(
  user: UserProfile,
  source: LumaProject
): Promise<LumaProject> {
  const duplicateTitle = `${source.title} (Copia)`.slice(0, 120);
  const nowIso = new Date().toISOString();

  if (!db) {
    throw new Error('Inicia sesión con Google para duplicar proyectos.');
  }

  const payload = {
    ownerUid: user.uid,
    title: duplicateTitle,
    aspectRatio: source.aspectRatio,
    presetId: source.presetId,
    presetName: source.presetName,
    status: 'draft',
    thumbnailUrl: source.thumbnailUrl,
    localSourcePath: source.localSourcePath,
    localOutputPath: null,
    localStylePresetPath: source.localStylePresetPath,
    localTranscriptPath: source.localTranscriptPath,
    settings: { ...source.settings },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const docRef = await addDoc(
    collection(db, 'users', user.uid, 'projects'),
    payload
  );

  return {
    ...source,
    id: docRef.id,
    ownerUid: user.uid,
    title: duplicateTitle,
    status: 'draft',
    localOutputPath: null,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export type ProjectUpdatePatch = Partial<
  Pick<
    LumaProject,
    | 'title'
    | 'aspectRatio'
    | 'presetId'
    | 'presetName'
    | 'status'
    | 'localSourcePath'
    | 'localOutputPath'
    | 'localStylePresetPath'
    | 'localTranscriptPath'
    | 'settings'
  >
>;

export async function updateUserProject(
  user: UserProfile,
  projectId: string,
  patch: ProjectUpdatePatch
): Promise<void> {
  const nextPatch = {
    ...patch,
    ...(patch.presetId ? { presetName: getPresetName(patch.presetId) } : {})
  };

  if (!db) {
    throw new Error('Inicia sesión con Google para guardar cambios.');
  }

  const projectRef = doc(db, 'users', user.uid, 'projects', projectId);
  await updateDoc(projectRef, {
    ...nextPatch,
    updatedAt: serverTimestamp()
  });
}

export async function deleteUserProject(
  user: UserProfile,
  projectId: string
): Promise<void> {
  if (!db) {
    throw new Error('Inicia sesión con Google para eliminar proyectos.');
  }

  await deleteDoc(doc(db, 'users', user.uid, 'projects', projectId));
}
