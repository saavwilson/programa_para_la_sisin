import { useEffect, useMemo, useState, type FC } from 'react';
import {
  Cloud,
  Download,
  FolderClock,
  FolderKanban,
  HelpCircle,
  LogOut,
  Plus,
  Search,
  Sparkles,
  Wrench
} from 'lucide-react';
import type { AspectRatio } from '@engine/types';
import type { CreateProjectInput, LumaProject, UserProfile } from '@shared/types';
import { BrandLogo } from '../components/BrandLogo';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog';
import { NewProjectDialog } from '../components/NewProjectDialog';
import { ProjectCard } from '../components/ProjectCard';
import { ToolsInstallerPanel } from '../components/ToolsInstallerPanel';

interface DashboardScreenProps {
  user: UserProfile;
  projects: LumaProject[];
  isLoadingProjects: boolean;
  projectsError: string | null;
  onCreateProject: (input: CreateProjectInput) => Promise<void>;
  onOpenProject: (project: LumaProject) => void;
  onDuplicateProject: (project: LumaProject) => Promise<void>;
  onDeleteProject: (project: LumaProject) => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenGuide: (step?: number) => void;
}

type FormatFilter = 'all' | AspectRatio;

function getFirstName(displayName: string): string {
  const first = displayName.trim().split(/\s+/)[0];
  return first || 'Creador';
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || 'FW';
}

export const DashboardScreen: FC<DashboardScreenProps> = ({
  user,
  projects,
  isLoadingProjects,
  projectsError,
  onCreateProject,
  onOpenProject,
  onDuplicateProject,
  onDeleteProject,
  onLogout,
  onOpenGuide
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [projectPendingDelete, setProjectPendingDelete] = useState<LumaProject | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [thumbnailsById, setThumbnailsById] = useState<Record<string, string>>({});
  const [toolsSummary, setToolsSummary] = useState({ installed: 0, total: 5 });

  useEffect(() => {
    const bridge = window.lumacut;
    if (!bridge || projects.length === 0) {
      return;
    }
    let active = true;
    void bridge
      .getProjectThumbnails(projects.map((p) => p.id))
      .then((map) => {
        if (active) {
          setThumbnailsById(map);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      if (formatFilter !== 'all' && project.aspectRatio !== formatFilter) {
        return false;
      }
      if (!queryText) {
        return true;
      }
      return (
        project.title.toLowerCase().includes(queryText) ||
        project.presetName.toLowerCase().includes(queryText)
      );
    });
  }, [projects, formatFilter, searchQuery]);

  const handleCreate = async (input: CreateProjectInput) => {
    setIsCreating(true);
    try {
      await onCreateProject(input);
      setDialogOpen(false);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDuplicate = async (project: LumaProject) => {
    setBusyProjectId(project.id);
    try {
      await onDuplicateProject(project);
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleConfirmDelete = async (project: LumaProject) => {
    setIsDeleting(true);
    setBusyProjectId(project.id);
    try {
      await onDeleteProject(project);
      setProjectPendingDelete(null);
    } finally {
      setIsDeleting(false);
      setBusyProjectId(null);
    }
  };

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  };

  const firstName = getFirstName(user.displayName);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-text-primary lg:flex-row">
      {/* Menú lateral izquierdo */}
      <aside
        aria-label="Menú principal"
        className="flex w-full shrink-0 flex-col justify-between border-b border-border-subtle bg-surface p-4 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:border-r lg:border-b-0"
      >
        <div className="flex flex-col gap-6">
          <BrandLogo />

          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-accent-amber px-4 py-3 text-sm font-bold text-[#1B1528] shadow-sm transition-colors hover:bg-accent-amber-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo Video
          </button>

          <nav aria-label="Secciones de inicio" className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => scrollToSection('projects-section')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-brand-violet/25 bg-surface-elevated px-3.5 py-2.5 text-left text-xs font-bold text-brand-violet transition-colors"
            >
              <FolderKanban className="h-4 w-4 shrink-0" aria-hidden="true" />
              Tus Proyectos
              <span className="ml-auto rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-text-primary">
                {projects.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('tools-section')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-transparent px-3.5 py-2.5 text-left text-xs font-semibold text-text-secondary transition-colors hover:border-border-subtle hover:bg-canvas hover:text-text-primary"
            >
              <Wrench className="h-4 w-4 shrink-0 text-brand-violet" aria-hidden="true" />
              Instalables y Motores
              <span className="ml-auto rounded-full border border-border-subtle bg-canvas px-2 py-0.5 text-[11px] font-semibold text-text-secondary">
                {toolsSummary.installed}/{toolsSummary.total}
              </span>
            </button>
          </nav>
        </div>

        {/* Esquina inferior izquierda: cuenta + botón persistente de Guía */}
        <div className="mt-6 flex flex-col gap-2.5 border-t border-border-subtle pt-4">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              {user.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  onError={() => setAvatarFailed(true)}
                  className="h-8 w-8 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-violet text-xs font-bold text-white">
                  {getInitials(user.displayName)}
                </div>
              )}

              <div className="min-w-0 leading-tight">
                <p className="truncate text-xs font-semibold text-text-primary">
                  {user.displayName}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] text-text-secondary">
                  <Cloud className="h-3 w-3 text-brand-violet" aria-hidden="true" />
                  Sincronizado
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onLogout()}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-brand-violet/45 hover:text-text-primary"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenGuide(0)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-violet/30 bg-surface-elevated px-3.5 py-2.5 text-xs font-semibold text-brand-violet transition-colors hover:bg-brand-violet hover:text-white"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            Guía paso a paso
          </button>
        </div>
      </aside>

      {/* Área principal */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-7">
        {/* Bienvenida animada con el nombre del usuario */}
        <section
          aria-label="Bienvenida"
          className="fws-welcome-rise relative overflow-hidden rounded-3xl border border-border-subtle bg-surface p-6 shadow-sm sm:p-7"
          style={{
            background:
              'linear-gradient(125deg, #FFFFFF 0%, #F4EFFD 58%, #FFF8E1 100%)'
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex flex-col gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-brand-violet/25 bg-surface px-3 py-1 text-xs font-semibold text-brand-violet">
                <span className="fws-wave-badge" aria-hidden="true">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                </span>
                Estudio listo para crear
              </span>

              <h1 className="text-2xl font-extrabold tracking-tight text-text-primary sm:text-3xl">
                ¡Hola, <span className="fws-animated-name">{firstName}</span>!
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-text-secondary">
                Abre un proyecto o crea uno nuevo: primero eliges tu carpeta con
                tomas crudas y en 4 etapas claras tendrás tu video viral listo para
                exportar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenGuide(0)}
                className="inline-flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface px-4 py-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-brand-violet/45"
              >
                <HelpCircle className="h-4 w-4 text-brand-violet" aria-hidden="true" />
                Ver recorrido rápido
              </button>

              <button
                type="button"
                onClick={() => setDialogOpen(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-accent-amber px-5 py-2.5 text-sm font-bold text-[#1B1528] shadow-sm transition-colors hover:bg-accent-amber-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nuevo Video
              </button>
            </div>
          </div>
        </section>

        {/* SECCIÓN 1: TUS PROYECTOS */}
        <section id="projects-section" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">
                Tus Proyectos
              </h2>
              <p className="text-sm text-text-secondary">
                Retoma cualquier video exactamente donde lo dejaste o empieza uno nuevo en segundos.
              </p>
            </div>

            {projects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar proyecto…"
                    aria-label="Buscar proyecto"
                    className="w-48 rounded-xl border border-border-subtle bg-surface py-2 pr-3 pl-8 text-xs text-text-primary placeholder:text-text-secondary/70"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Filtrar por formato"
                  className="inline-flex rounded-xl border border-border-subtle bg-surface p-1"
                >
                  {(['all', '9:16', '16:9'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setFormatFilter(option)}
                      aria-pressed={formatFilter === option}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        formatFilter === option
                          ? 'bg-brand-violet text-white'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {option === 'all' ? 'Todos' : option}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {projectsError && (
            <div
              role="alert"
              className="rounded-2xl border border-brand-violet/35 bg-surface px-5 py-4 text-sm text-text-primary"
            >
              {projectsError}
            </div>
          )}

          {isLoadingProjects ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-72 animate-pulse rounded-2xl border border-border-subtle bg-surface/80"
                />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <section className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border-subtle bg-surface px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-violet/25 bg-surface-elevated text-brand-violet">
                {projects.length === 0 ? (
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <FolderClock className="h-5 w-5" aria-hidden="true" />
                )}
              </div>

              <div className="flex max-w-md flex-col gap-1.5">
                <h3 className="text-lg font-semibold text-text-primary">
                  {projects.length === 0
                    ? 'Aún no tienes videos en tu historial'
                    : 'No hay proyectos con ese filtro'}
                </h3>
                <p className="text-sm text-text-secondary">
                  {projects.length === 0
                    ? 'Crea tu primer proyecto para elegir la carpeta de tomas crudas y pasar por nuestras 4 etapas guiadas.'
                    : 'Prueba limpiando la búsqueda o seleccionando Todos los formatos.'}
                </p>
              </div>

              {projects.length === 0 && (
                <button
                  type="button"
                  onClick={() => setDialogOpen(true)}
                  className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-accent-amber px-5 py-3 text-sm font-bold text-[#1B1528] transition-colors hover:bg-accent-amber-hover"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Crear mi primer video
                </button>
              )}
            </section>
          ) : (
            <section
              aria-label="Lista de proyectos"
              className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {filteredProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  thumbnailSrc={thumbnailsById[project.id] ?? project.thumbnailUrl}
                  onOpen={onOpenProject}
                  onDuplicate={(p) => void handleDuplicate(p)}
                  onDelete={(p) => setProjectPendingDelete(p)}
                  busyId={busyProjectId}
                />
              ))}
            </section>
          )}
        </section>

        {/* SECCIÓN 2 (DEBAJO DE LOS PROYECTOS): TODOS LOS INSTALABLES */}
        <section id="tools-section" className="flex flex-col gap-3 pt-2">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-brand-violet" aria-hidden="true" />
            <h2 className="text-base font-bold text-text-primary">
              Motores e Instalables locales
            </h2>
          </div>
          <ToolsInstallerPanel
            onStatusSummaryChange={(installed, total) =>
              setToolsSummary({ installed, total })
            }
          />
        </section>
      </main>

      <NewProjectDialog
        open={dialogOpen}
        isSubmitting={isCreating}
        onClose={() => setDialogOpen(false)}
        onCreate={handleCreate}
      />

      <ConfirmDeleteDialog
        project={projectPendingDelete}
        isDeleting={isDeleting}
        onClose={() => {
          if (!isDeleting) {
            setProjectPendingDelete(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
