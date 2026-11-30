import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  Edit3,
  FolderOpen,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { analyzeScript } from '../lib/textSegmentation';
import {
  PROJECT_CATEGORIES,
  type AudioAssetRecord,
  type EnhancedAudioRecord,
  type ProjectRecord,
} from '../types/studio';

interface ProjectsViewProps {
  projects: ProjectRecord[];
  audioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  activeProjectId: string | null;
  onOpenCreateModal: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onUpdateProject: (updated: ProjectRecord) => Promise<void>;
  onDuplicateProject: (project: ProjectRecord) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onPlayAudioAsset: (asset: AudioAssetRecord) => void;
  onEnhanceAudioAsset: (assetId: string) => void;
}

type StatusFilter = 'active' | 'archived' | 'favorites' | 'all';
type SortMode = 'updated' | 'created' | 'name';

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  audioAssets,
  enhancedVersions,
  activeProjectId,
  onOpenCreateModal,
  onOpenProject,
  onUpdateProject,
  onDuplicateProject,
  onDeleteProject,
  onPlayAudioAsset,
  onEnhanceAudioAsset,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('updated');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ProjectRecord | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      const isArchived = p.status === 'archived';
      if (statusFilter === 'active' && isArchived) return false;
      if (statusFilter === 'archived' && !isArchived) return false;
      if (statusFilter === 'favorites' && !p.isFavorite) return false;
      if (categoryFilter !== 'all' && (p.category || 'General Voiceover') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        p.voiceId.toLowerCase().includes(q) ||
        p.script.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortMode === 'name') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortMode === 'created') {
      sorted.sort((a, b) => b.createdAt - a.createdAt);
    } else {
      sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return sorted;
  }, [projects, searchQuery, statusFilter, categoryFilter, sortMode]);

  const startRename = (project: ProjectRecord) => {
    setEditingId(project.id);
    setDraftTitle(project.title);
  };

  const commitRename = async (project: ProjectRecord) => {
    const clean = draftTitle.trim() || 'Untitled Voice Script';
    await onUpdateProject({
      ...project,
      title: clean,
      updatedAt: Date.now(),
    });
    setEditingId(null);
  };

  const archivedCount = projects.filter((p) => p.status === 'archived').length;
  const activeCount = projects.length - archivedCount;
  const favoritesCount = projects.filter((p) => p.isFavorite).length;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            Projects
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Scripts, speaker settings, enhancement history, and linked exports stored locally.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateModal}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2.5 text-sm font-semibold text-[#09090F] transition-transform hover:bg-[#E9D5FF] active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>New Project</span>
        </button>
      </div>

      {/* Search, Status Tabs, Category Filter & Sort */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9292A6]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by title, category, voice, or script..."
              className="w-full min-h-[44px] rounded-xl bg-[#11111B] border border-white/[0.08] pl-10 pr-3.5 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-[#11111B] border border-white/[0.08] px-3 text-xs text-[#E9D5FF] focus:outline-none"
            >
              <option value="all">All Categories</option>
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              aria-label="Sort projects"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full min-h-[44px] rounded-xl bg-[#11111B] border border-white/[0.08] px-3 text-xs text-[#E9D5FF] focus:outline-none"
            >
              <option value="updated">Last Modified</option>
              <option value="created">Date Created</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'active', label: `Active (${activeCount})` },
              { id: 'favorites', label: `Favorites (${favoritesCount})` },
              { id: 'archived', label: `Archived (${archivedCount})` },
              { id: 'all', label: `All (${projects.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#A78BFA] text-[#09090F] font-semibold'
                  : 'bg-[#11111B] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
          <p className="font-display text-lg font-semibold text-[#F5F3FF]">
            {projects.length === 0 ? 'No projects yet' : 'No matching projects'}
          </p>
          <p className="mt-1.5 text-sm text-[#9292A6]">
            {projects.length === 0
              ? 'Create your first voice project to draft scripts, choose speakers, and master recordings.'
              : 'Adjust your search query or switch between Active and Archived filters.'}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 py-2.5 text-sm font-semibold text-[#09090F]"
            >
              <Plus className="h-4 w-4" />
              <span>Create Voice Project</span>
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
          {filteredProjects.map((project) => {
            const stats = analyzeScript(project.script);
            const linkedAudio = project.audioAssetId
              ? audioAssets.find((a) => a.id === project.audioAssetId)
              : audioAssets.find((a) => a.projectId === project.id);
            const projectEnhanced = enhancedVersions.filter(
              (ev) =>
                ev.sourceProjectId === project.id ||
                (linkedAudio && ev.sourceAssetId === linkedAudio.id)
            );
            const isCurrent = project.id === activeProjectId;
            const isEditing = editingId === project.id;
            const isArchived = project.status === 'archived';

            return (
              <div
                key={project.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(project);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        maxLength={90}
                        aria-label="Rename project"
                        className="w-full max-w-sm rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-sm font-semibold text-[#F5F3FF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void commitRename(project)}
                        aria-label="Confirm rename"
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#A78BFA] text-[#09090F]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#191925] text-[#9292A6]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="font-display text-base font-semibold text-[#F5F3FF] truncate">
                        {project.title}
                      </h2>
                      {isCurrent && !isArchived && (
                        <span className="text-xs font-medium text-[#67E8F9] shrink-0">
                          · Active
                        </span>
                      )}
                      {isArchived && (
                        <span className="text-xs font-medium text-amber-300 shrink-0">
                          · Archived
                        </span>
                      )}
                    </div>
                  )}

                  <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular truncate">
                    {project.category || 'General Voiceover'} · {project.voiceId} · {stats.wordCount} words ·{' '}
                    {project.generationStatus} · Modified {new Date(project.updatedAt).toLocaleDateString()}
                    {projectEnhanced.length > 0 ? (
                      <span className="text-[#67E8F9]">
                        {' '}
                        · {projectEnhanced.length} enhanced
                      </span>
                    ) : null}
                  </p>
                  {(project.description || project.script.trim()) && (
                    <p className="mt-1.5 text-xs text-[#9292A6]/80 line-clamp-1">
                      {project.description || project.script}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {linkedAudio && (
                    <>
                      <button
                        type="button"
                        onClick={() => onPlayAudioAsset(linkedAudio)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#67E8F9] hover:border-[#67E8F9]/40"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Replay</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnhanceAudioAsset(linkedAudio.id)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF] hover:border-[#A78BFA]/50"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[#A78BFA]" />
                        <span>Enhance</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenProject(project)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#A78BFA] px-3.5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Open</span>
                  </button>

                  <button
                    type="button"
                    aria-label={project.isFavorite ? `Remove ${project.title} from favorites` : `Favorite ${project.title}`}
                    onClick={() =>
                      void onUpdateProject({
                        ...project,
                        isFavorite: !project.isFavorite,
                      })
                    }
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#67E8F9]"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        project.isFavorite ? 'fill-[#67E8F9] text-[#67E8F9]' : ''
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => startRename(project)}
                    aria-label={`Rename ${project.title}`}
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void onDuplicateProject(project)}
                    aria-label={`Duplicate ${project.title}`}
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#E9D5FF]"
                  >
                    <Copy className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateProject({
                        ...project,
                        status: isArchived ? 'active' : 'archived',
                        updatedAt: Date.now(),
                      })
                    }
                    aria-label={isArchived ? `Restore ${project.title}` : `Archive ${project.title}`}
                    title={isArchived ? 'Restore project' : 'Archive project'}
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-amber-300"
                  >
                    {isArchived ? (
                      <ArchiveRestore className="h-4 w-4 text-[#67E8F9]" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(project)}
                    aria-label={`Delete ${project.title}`}
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Project Confirmation Dialog */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Delete Project?
            </h2>
            <p className="mt-2 text-sm text-[#9292A6] leading-relaxed">
              Permanently remove <strong className="text-[#F5F3FF]">{confirmDelete.title}</strong> from your saved projects? Generated audio and exports remain accessible in your Library.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDelete.id;
                  setConfirmDelete(null);
                  await onDeleteProject(id);
                }}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
