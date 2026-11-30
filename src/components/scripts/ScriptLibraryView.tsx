import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Eraser,
  FileText,
  FolderPlus,
  Loader2,
  Plus,
  Redo2,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import { analyzeScript, cleanScriptFormatting, formatDuration } from '../../lib/textSegmentation';
import {
  PROJECT_CATEGORIES,
  type ProjectRecord,
  type ScriptRecord,
} from '../../types/studio';

interface ScriptLibraryViewProps {
  scripts: ScriptRecord[];
  projects: ProjectRecord[];
  activeScriptId: string | null;
  onSelectScript: (id: string | null) => void;
  onSaveScript: (script: ScriptRecord) => Promise<void>;
  onDeleteScript: (id: string) => Promise<void>;
  onSendScriptToProject: (script: ScriptRecord, targetProjectId: string) => Promise<void>;
  onCreateProjectFromScript: (script: ScriptRecord) => Promise<void>;
}

const SCRIPT_FOLDERS = ['All', 'Favorites', ...PROJECT_CATEGORIES, 'Drafts'] as const;

export { cleanScriptFormatting };

export const ScriptLibraryView: React.FC<ScriptLibraryViewProps> = ({
  scripts,
  projects,
  activeScriptId,
  onSelectScript,
  onSaveScript,
  onDeleteScript,
  onSendScriptToProject,
  onCreateProjectFromScript,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('All');
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  const selectedScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) ?? scripts[0] ?? null,
    [scripts, activeScriptId]
  );

  // Local editor draft state with real autosave + undo/redo history
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCategory, setDraftCategory] = useState<string>('General Voiceover');
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const [assignProjectId, setAssignProjectId] = useState<string>('');
  const [attachBanner, setAttachBanner] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ScriptRecord | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Undo / Redo stack
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const lastSavedSnapshotRef = useRef<{
    id: string;
    title: string;
    content: string;
    category: string;
  } | null>(null);
  const dirtyDraftRef = useRef<{
    script: ScriptRecord;
    title: string;
    content: string;
    category: string;
  } | null>(null);

  // Sync editor when active script switches
  useEffect(() => {
    if (!selectedScript) {
      setDraftTitle('');
      setDraftContent('');
      setDraftCategory('General Voiceover');
      setSaveState('saved');
      lastSavedSnapshotRef.current = null;
      dirtyDraftRef.current = null;
      undoStackRef.current = [];
      redoStackRef.current = [];
      return;
    }

    setDraftTitle(selectedScript.title);
    setDraftContent(selectedScript.content);
    setDraftCategory(selectedScript.category || 'General Voiceover');
    setAssignProjectId(selectedScript.projectId || projects[0]?.id || '');
    setSaveState('saved');
    setAttachBanner(null);
    undoStackRef.current = [selectedScript.content];
    redoStackRef.current = [];
    lastSavedSnapshotRef.current = {
      id: selectedScript.id,
      title: selectedScript.title,
      content: selectedScript.content,
      category: selectedScript.category || 'General Voiceover',
    };
    dirtyDraftRef.current = null;
  }, [selectedScript?.id]);

  // Real debounced autosave (650ms)
  useEffect(() => {
    if (!selectedScript) return;
    const snap = lastSavedSnapshotRef.current;
    const isChanged =
      !snap ||
      snap.id !== selectedScript.id ||
      snap.title !== draftTitle ||
      snap.content !== draftContent ||
      snap.category !== draftCategory;

    if (!isChanged) {
      dirtyDraftRef.current = null;
      return;
    }

    setSaveState('dirty');
    dirtyDraftRef.current = {
      script: selectedScript,
      title: draftTitle,
      content: draftContent,
      category: draftCategory,
    };

    const timer = window.setTimeout(async () => {
      await persistCurrentDraft(selectedScript, draftTitle, draftContent, draftCategory);
    }, 650);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draftTitle, draftContent, draftCategory, selectedScript]);

  // Flush dirty script on unmount & warn on tab close if mid-typing
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyDraftRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (dirtyDraftRef.current) {
        const pending = dirtyDraftRef.current;
        void onSaveScript({
          ...pending.script,
          title: pending.title.trim() || 'Untitled Script',
          content: pending.content,
          category: pending.category,
          updatedAt: Date.now(),
        });
      }
    };
  }, []);

  const persistCurrentDraft = async (
    base: ScriptRecord,
    titleVal: string,
    contentVal: string,
    categoryVal: string
  ) => {
    setSaveState('saving');
    const cleanTitle = titleVal.trim() || 'Untitled Script';
    const next: ScriptRecord = {
      ...base,
      title: cleanTitle,
      content: contentVal,
      category: categoryVal,
      updatedAt: Date.now(),
    };
    await onSaveScript(next);
    lastSavedSnapshotRef.current = {
      id: next.id,
      title: next.title,
      content: next.content,
      category: next.category,
    };
    dirtyDraftRef.current = null;
    setSaveState('saved');
  };

  const filteredScripts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scripts.filter((s) => {
      if (folderFilter === 'Favorites' && !s.isFavorite) return false;
      if (folderFilter !== 'All' && folderFilter !== 'Favorites' && s.category !== folderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [scripts, folderFilter, searchQuery]);

  const stats = useMemo(() => analyzeScript(draftContent), [draftContent]);

  const handleCreateNewScript = async () => {
    if (dirtyDraftRef.current) {
      const p = dirtyDraftRef.current;
      await persistCurrentDraft(p.script, p.title, p.content, p.category);
    }
    const now = Date.now();
    const created: ScriptRecord = {
      id: `scr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Script Draft ${scripts.length + 1}`,
      content: '',
      category:
        folderFilter !== 'All' && folderFilter !== 'Favorites'
          ? folderFilter
          : 'General Voiceover',
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveScript(created);
    onSelectScript(created.id);
    setMobileShowEditor(true);
  };

  const handleDuplicateScript = async (source: ScriptRecord) => {
    const now = Date.now();
    const copy: ScriptRecord = {
      ...source,
      id: `scr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title} (Copy)`,
      projectId: undefined,
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveScript(copy);
    onSelectScript(copy.id);
    setMobileShowEditor(true);
  };

  const updateEditorContent = (nextText: string) => {
    const stack = undoStackRef.current;
    if (stack[stack.length - 1] !== nextText) {
      stack.push(nextText);
      if (stack.length > 50) stack.shift();
      redoStackRef.current = [];
    }
    setDraftContent(nextText);
  };

  const handleUndo = () => {
    const stack = undoStackRef.current;
    if (stack.length <= 1) return;
    const current = stack.pop();
    if (current !== undefined) {
      redoStackRef.current.push(current);
    }
    const prev = stack[stack.length - 1] ?? '';
    setDraftContent(prev);
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (next === undefined) return;
    undoStackRef.current.push(next);
    setDraftContent(next);
  };

  const handleClearFormatting = () => {
    const cleaned = cleanScriptFormatting(draftContent);
    if (cleaned !== draftContent) {
      updateEditorContent(cleaned);
    }
  };

  const handleAttachToExistingProject = async () => {
    if (!selectedScript || !assignProjectId) return;
    const savedCopy: ScriptRecord = {
      ...selectedScript,
      title: draftTitle.trim() || 'Untitled Script',
      content: draftContent,
      category: draftCategory,
      projectId: assignProjectId,
      updatedAt: Date.now(),
    };
    await onSaveScript(savedCopy);
    await onSendScriptToProject(savedCopy, assignProjectId);
    const targetName = projects.find((p) => p.id === assignProjectId)?.title || 'project';
    setAttachBanner(`Loaded script into "${targetName}".`);
  };

  const handleCreateProjectAndGenerate = async () => {
    if (!selectedScript) return;
    const savedCopy: ScriptRecord = {
      ...selectedScript,
      title: draftTitle.trim() || 'Untitled Script',
      content: draftContent,
      category: draftCategory,
      updatedAt: Date.now(),
    };
    await onSaveScript(savedCopy);
    await onCreateProjectFromScript(savedCopy);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            Script Library
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Draft, clean, organize, and autosave narration scripts before sending them to any project.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCreateNewScript()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2.5 text-sm font-semibold text-[#09090F] transition-transform hover:bg-[#E9D5FF] active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>New Script</span>
        </button>
      </div>

      {/* Main Responsive Split: Left List (5 cols) + Right Writing Editor (7 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Script List Column */}
        <div className={`lg:col-span-5 space-y-3 ${mobileShowEditor ? 'hidden lg:block' : 'block'}`}>
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9292A6]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search script titles or body..."
              className="w-full min-h-[44px] rounded-xl bg-[#11111B] border border-white/[0.08] pl-10 pr-3.5 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
            />
          </div>

          {/* Folder / Category Horizontal Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {SCRIPT_FOLDERS.map((folder) => {
              const active = folderFilter === folder;
              return (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setFolderFilter(folder)}
                  className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#A78BFA] text-[#09090F] font-semibold'
                      : 'bg-[#11111B] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]'
                  }`}
                >
                  {folder}
                </button>
              );
            })}
          </div>

          {/* Scripts List */}
          {filteredScripts.length === 0 ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-6 text-center space-y-3">
              <FileText className="mx-auto h-6 w-6 text-[#A78BFA]" />
              <p className="text-sm font-semibold text-[#F5F3FF]">
                {scripts.length === 0 ? 'No saved scripts yet' : 'No scripts match this filter'}
              </p>
              <p className="text-xs text-[#9292A6]">
                Write standalone narration drafts here and attach them to projects whenever ready.
              </p>
              <button
                type="button"
                onClick={() => void handleCreateNewScript()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create First Script</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
              {filteredScripts.map((scriptItem) => {
                const isSelected = selectedScript?.id === scriptItem.id;
                const itemStats = analyzeScript(scriptItem.content);
                const isRenaming = renamingId === scriptItem.id;

                return (
                  <div
                    key={scriptItem.id}
                    className={`p-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                      isSelected ? 'bg-[#191925]' : 'hover:bg-[#191925]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <div className="flex flex-1 items-center gap-1.5">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const clean = renameDraft.trim() || scriptItem.title;
                                void onSaveScript({ ...scriptItem, title: clean, updatedAt: Date.now() });
                                if (selectedScript?.id === scriptItem.id) setDraftTitle(clean);
                                setRenamingId(null);
                              }
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            maxLength={90}
                            className="w-full rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-2.5 py-1 text-xs font-semibold text-[#F5F3FF]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = renameDraft.trim() || scriptItem.title;
                              void onSaveScript({ ...scriptItem, title: clean, updatedAt: Date.now() });
                              if (selectedScript?.id === scriptItem.id) setDraftTitle(clean);
                              setRenamingId(null);
                            }}
                            className="min-h-[34px] rounded-lg bg-[#A78BFA] px-2.5 text-xs font-semibold text-[#09090F]"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectScript(scriptItem.id);
                            setMobileShowEditor(true);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                            {scriptItem.title}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                            {scriptItem.category} · {itemStats.wordCount} words ·{' '}
                            {new Date(scriptItem.updatedAt).toLocaleDateString()}
                          </p>
                          {scriptItem.content.trim() && (
                            <p className="mt-1 text-xs text-[#9292A6]/80 line-clamp-1">
                              {scriptItem.content}
                            </p>
                          )}
                        </button>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={scriptItem.isFavorite ? 'Remove script from favorites' : 'Favorite script'}
                          onClick={() =>
                            void onSaveScript({
                              ...scriptItem,
                              isFavorite: !scriptItem.isFavorite,
                            })
                          }
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#67E8F9]"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              scriptItem.isFavorite ? 'fill-[#67E8F9] text-[#67E8F9]' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Rename ${scriptItem.title}`}
                          onClick={() => {
                            setRenamingId(scriptItem.id);
                            setRenameDraft(scriptItem.title);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#F5F3FF]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Duplicate ${scriptItem.title}`}
                          onClick={() => void handleDuplicateScript(scriptItem)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#E9D5FF]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${scriptItem.title}`}
                          onClick={() => setConfirmDelete(scriptItem)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Writing Studio Editor */}
        <div className={`lg:col-span-7 space-y-4 ${mobileShowEditor || !selectedScript ? 'block' : 'hidden lg:block'}`}>
          {selectedScript ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-6 space-y-4">
              {/* Mobile Back to Scripts */}
              <div className="flex items-center justify-between gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileShowEditor(false)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-medium text-[#A78BFA]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Scripts</span>
                </button>
                <span className="font-mono-tabular text-[11px] text-[#9292A6]">
                  {saveState === 'saving'
                    ? 'Saving...'
                    : saveState === 'dirty'
                    ? 'Unsaved edits'
                    : 'Saved locally'}
                </span>
              </div>

              {/* Title + Category + Autosave Status */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Script Title"
                  maxLength={90}
                  aria-label="Script title"
                  className="flex-1 rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 py-2.5 font-display text-lg font-bold text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    aria-label="Script category folder"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value)}
                    className="min-h-[42px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#E9D5FF] focus:outline-none"
                  >
                    {PROJECT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="Drafts">Drafts</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      void persistCurrentDraft(
                        selectedScript,
                        draftTitle,
                        draftContent,
                        draftCategory
                      )
                    }
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
                  >
                    {saveState === 'saving' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#67E8F9]" />
                    ) : (
                      <Save className="h-3.5 w-3.5 text-[#67E8F9]" />
                    )}
                    <span>{saveState === 'saved' ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              </div>

              {/* Editor Formatting & Undo/Redo Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStackRef.current.length <= 1}
                    aria-label="Undo edit"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-xs text-[#E9D5FF] disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStackRef.current.length === 0}
                    aria-label="Redo edit"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-xs text-[#E9D5FF] disabled:opacity-40"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                    <span>Redo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearFormatting}
                    disabled={!draftContent.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-xs text-[#9292A6] hover:text-[#F5F3FF] disabled:opacity-40"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clean Formatting</span>
                  </button>
                </div>

                <span className="hidden lg:inline font-mono-tabular text-xs text-[#9292A6]">
                  {saveState === 'saving' ? (
                    'Autosaving...'
                  ) : saveState === 'dirty' ? (
                    'Editing...'
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#67E8F9]">
                      <Check className="h-3.5 w-3.5" />
                      Autosaved
                    </span>
                  )}
                </span>
              </div>

              {/* Script Textarea */}
              <textarea
                value={draftContent}
                onChange={(e) => updateEditorContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                    e.preventDefault();
                    if (e.shiftKey) {
                      handleRedo();
                    } else {
                      handleUndo();
                    }
                  }
                }}
                rows={13}
                placeholder="Write or paste your script here. Clean Formatting removes extra spaces and uneven line breaks without changing your words..."
                className="w-full resize-y rounded-xl bg-[#09090F] border border-white/[0.06] p-4 text-sm leading-relaxed text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none sm:text-[15px]"
              />

              {/* Live Speaking Metrics */}
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-xs text-[#9292A6]">
                <span>
                  {stats.wordCount} words · {stats.charCount} chars · {stats.chunkCount}{' '}
                  {stats.chunkCount === 1 ? 'chunk' : 'chunks'}
                </span>
                <span className="text-[#E9D5FF]">
                  Est. speaking time: {formatDuration(stats.estimatedDurationSec)}
                </span>
              </div>

              {/* Script-to-Project & Voice Production Handoff */}
              <div className="pt-4 border-t border-white/[0.08] space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => void handleCreateProjectAndGenerate()}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>Produce Speech in New Project</span>
                  </button>

                  {projects.length > 0 && (
                    <div className="flex flex-1 items-center gap-2">
                      <select
                        aria-label="Choose existing project"
                        value={assignProjectId}
                        onChange={(e) => setAssignProjectId(e.target.value)}
                        className="min-h-[46px] flex-1 min-w-0 rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF]"
                      >
                        {projects
                          .filter((p) => p.status !== 'archived')
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleAttachToExistingProject()}
                        className="inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl bg-[#191925] border border-[#67E8F9]/40 px-3.5 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>Send to Project</span>
                      </button>
                    </div>
                  )}
                </div>

                {attachBanner && (
                  <p className="text-xs text-[#67E8F9] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{attachBanner}</span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
              <p className="font-display text-lg font-semibold text-[#F5F3FF]">
                Select or create a script
              </p>
              <p className="mt-1 text-xs text-[#9292A6]">
                Scripts autosave locally so you never lose works-in-progress.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Delete Script Confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">Delete Script?</h2>
            <p className="mt-2 text-sm text-[#9292A6]">
              Remove <strong className="text-[#F5F3FF]">{confirmDelete.title}</strong> from your Script Library? Existing projects keep their copies.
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
                  await onDeleteScript(id);
                  setMobileShowEditor(false);
                }}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400"
              >
                Delete Script
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
