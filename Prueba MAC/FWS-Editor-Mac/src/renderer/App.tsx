import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FC
} from 'react';
import type {
  AuthCapabilities,
  CreateProjectInput,
  LumaProject,
  UserProfile
} from '@shared/types';
import { BrandLogo } from './components/BrandLogo';
import { OnboardingGuideDialog } from './components/OnboardingGuideDialog';
import { DashboardScreen } from './pages/DashboardScreen';
import { LoginScreen } from './pages/LoginScreen';
import {
  cancelGoogleLogin,
  loginWithGoogle,
  logoutFromApp,
  subscribeToAuthState
} from './services/auth';
import { firebaseProjectId, isFirebaseConfigured } from './services/firebase';
import {
  createUserProject,
  deleteUserProject,
  duplicateUserProject,
  subscribeToUserProjects,
  updateUserProject,
  type ProjectUpdatePatch
} from './services/projects';

const StudioScreen = lazy(async () => {
  const mod = await import('./pages/StudioScreen');
  return { default: mod.StudioScreen };
});

const ACTIVE_PROJECT_STORAGE_KEY = 'fws_active_project_id';
const ONBOARDING_STORAGE_PREFIX = 'fws_onboarding_seen_v1_';

function readStoredActiveProjectId(): string | null {
  try {
    return window.sessionStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredActiveProjectId(projectId: string | null): void {
  try {
    if (projectId) {
      window.sessionStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
    } else {
      window.sessionStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function formatAuthErrorMessage(err: unknown): string | null {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('OAUTH_CANCELLED')) {
    return null;
  }
  if (raw.includes('FIREBASE_NOT_CONFIGURED')) {
    return 'Faltan las claves de Firebase en .env.local para iniciar sesión con Google.';
  }
  if (raw.includes('OAUTH_TIMEOUT')) {
    return 'Se agotó el tiempo esperando la confirmación en el navegador. Inténtalo de nuevo.';
  }
  if (raw.includes('OAUTH_ERROR:access_denied')) {
    return 'Se canceló el acceso con Google.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Cerraste la ventana de Google antes de completar el inicio de sesión.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Activa el proveedor Google en Firebase Console → Authentication → Sign-in method.';
  }
  return `No se pudo iniciar sesión con Google (${raw}).`;
}

export const App: FC = () => {
  const [authResolved, setAuthResolved] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;

  const [authCapabilities, setAuthCapabilities] = useState<AuthCapabilities>({
    isReady: isFirebaseConfigured,
    authMethod: 'firebase-bridge',
    firebaseProjectId
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [projects, setProjects] = useState<LumaProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    readStoredActiveProjectId()
  );
  const [activeProjectSnapshot, setActiveProjectSnapshot] =
    useState<LumaProject | null>(null);

  const [guideOpen, setGuideOpen] = useState(false);
  const [guideInitialStep, setGuideInitialStep] = useState(0);

  const openProject = useCallback((project: LumaProject) => {
    setActiveProjectId(project.id);
    setActiveProjectSnapshot(project);
    writeStoredActiveProjectId(project.id);
  }, []);

  const clearActiveProject = useCallback(() => {
    setActiveProjectId(null);
    setActiveProjectSnapshot(null);
    writeStoredActiveProjectId(null);
  }, []);

  useEffect(() => {
    const bridge = window.lumacut;
    if (bridge) {
      void bridge.getAuthCapabilities().then((caps) => {
        setAuthCapabilities((prev) => ({
          isReady: isFirebaseConfigured || caps.isReady,
          authMethod: caps.authMethod,
          firebaseProjectId: caps.firebaseProjectId || prev.firebaseProjectId
        }));
      });
    }

    const unsubscribe = subscribeToAuthState((nextUser) => {
      setUser(nextUser);
      setAuthResolved(true);
      if (!nextUser) {
        setProjects([]);
        clearActiveProject();
      }
    });

    return () => unsubscribe();
  }, [clearActiveProject]);

  useEffect(() => {
    const currentUser = userRef.current;
    if (!currentUser) {
      return undefined;
    }

    setIsLoadingProjects(true);
    setProjectsError(null);

    const unsubscribe = subscribeToUserProjects(
      currentUser,
      (nextProjects) => {
        setProjects(nextProjects);
        setIsLoadingProjects(false);
        setActiveProjectSnapshot((prevSnap) => {
          const targetId = readStoredActiveProjectId();
          if (!targetId) {
            return null;
          }
          const matched = nextProjects.find((item) => item.id === targetId);
          return matched ?? prevSnap;
        });
      },
      (errMessage) => {
        setProjectsError(errMessage);
        setIsLoadingProjects(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      return;
    }
    try {
      const seen = window.localStorage.getItem(`${ONBOARDING_STORAGE_PREFIX}${uid}`);
      if (!seen) {
        setGuideInitialStep(0);
        setGuideOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [user?.uid]);

  const handleOpenGuide = useCallback((step = 0) => {
    setGuideInitialStep(step);
    setGuideOpen(true);
  }, []);

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false);
    const uid = userRef.current?.uid;
    if (uid) {
      try {
        window.localStorage.setItem(`${ONBOARDING_STORAGE_PREFIX}${uid}`, '1');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const profile = await loginWithGoogle();
      setUser(profile);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCancelLogin = () => {
    void cancelGoogleLogin();
    setIsSigningIn(false);
    setAuthError(null);
  };

  const handleLogout = async () => {
    clearActiveProject();
    setProjects([]);
    await logoutFromApp();
    setUser(null);
  };

  const handleCreateProject = async (input: CreateProjectInput) => {
    if (!user) {
      return;
    }
    const created = await createUserProject(user, input);
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    openProject(created);
  };

  const handleDuplicateProject = async (project: LumaProject) => {
    if (!user) {
      return;
    }
    await duplicateUserProject(user, project);
  };

  const handleDeleteProject = async (project: LumaProject) => {
    if (!user) {
      return;
    }
    if (activeProjectId === project.id) {
      clearActiveProject();
    }
    await deleteUserProject(user, project.id);
  };

  const handleUpdateProject = useCallback(
    async (projectId: string, patch: ProjectUpdatePatch) => {
      if (!userRef.current) {
        return;
      }
      await updateUserProject(userRef.current, projectId, patch);
    },
    []
  );

  const handleBackToDashboard = useCallback(() => {
    clearActiveProject();
  }, [clearActiveProject]);

  if (!authResolved) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-text-primary">
        <BrandLogo />
        <p className="text-xs text-text-secondary">Preparando tu estudio…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        isAuthReady={isFirebaseConfigured || authCapabilities.isReady}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        onGoogleLogin={handleGoogleLogin}
        onCancelLogin={handleCancelLogin}
      />
    );
  }

  const activeProject =
    projects.find((item) => item.id === activeProjectId) ??
    (activeProjectSnapshot?.id === activeProjectId ? activeProjectSnapshot : null);

  return (
    <>
      {activeProject ? (
        <Suspense
          fallback={
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-text-primary">
              <BrandLogo />
              <p className="text-xs text-text-secondary">Abriendo proyecto…</p>
            </div>
          }
        >
          <StudioScreen
            user={user}
            project={activeProject}
            onBack={handleBackToDashboard}
            onUpdateProject={handleUpdateProject}
            onOpenGuide={handleOpenGuide}
          />
        </Suspense>
      ) : (
        <DashboardScreen
          user={user}
          projects={projects}
          isLoadingProjects={isLoadingProjects}
          projectsError={projectsError}
          onCreateProject={handleCreateProject}
          onOpenProject={openProject}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onLogout={handleLogout}
          onOpenGuide={handleOpenGuide}
        />
      )}

      <OnboardingGuideDialog
        open={guideOpen}
        userName={user.displayName}
        initialStep={guideInitialStep}
        onClose={handleCloseGuide}
      />
    </>
  );
};

export default App;
