import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  FileUp,
  Loader2,
  Mic2,
  Play,
  Redo2,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { buildDownloadFilename, formatBytes, mergeAudioChunksToWav } from '../lib/audioEngine';
import { analyzeScript, formatDuration, segmentScript } from '../lib/textSegmentation';
import {
  PROJECT_CATEGORIES,
  type AudioAssetRecord,
  type CustomVoiceProfile,
  type EnhancedAudioRecord,
  type ExportFormatOption,
  type ExportRecord,
  type GenerationStage,
  type ProjectCategory,
  type ProjectRecord,
  type ScriptChunkState,
  type ScriptRecord,
  type SpeechModelId,
  type SpeechModelInfo,
  type VoiceProfile,
} from '../types/studio';
import { VOICE_DIRECTION_PRESETS } from '../types/studio';
import { AudioPlayer } from './AudioPlayer';
import { cleanScriptFormatting } from '../lib/textSegmentation';

interface TtsWorkspaceProps {
  project: ProjectRecord;
  scripts: ScriptRecord[];
  voices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  favoriteVoiceIds: string[];
  models: SpeechModelInfo[];
  activeAudioAsset: AudioAssetRecord | null;
  projectAudioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  exportsList: ExportRecord[];
  lowDataMode: boolean;
  reducedMotion: boolean;
  isOnline: boolean;
  onUpdateProject: (updated: ProjectRecord) => Promise<void>;
  onSaveAudioAsset: (asset: AudioAssetRecord) => Promise<void>;
  onSelectAudioAsset: (assetId: string) => void;
  onSaveScriptToLibrary: (script: ScriptRecord) => Promise<void>;
  onToggleFavoriteProject: (project: ProjectRecord) => Promise<void>;
  onToggleFavoriteVoice: (voiceId: string) => Promise<void>;
  onCreateNewProject: () => void;
  onOpenVoiceLibrary: () => void;
  onOpenVoiceLab: () => void;
  onEnhanceAudioAsset: (assetId: string) => void;
  onExportAudio: (params: {
    sourceType: 'original' | 'enhanced';
    assetId: string;
    format: ExportFormatOption | 'wav-original';
    title: string;
    projectId?: string;
  }) => Promise<ExportRecord>;
  onDownloadExport: (exp: ExportRecord) => Promise<void>;
  onCustomVoiceUsed?: (providerVoiceId: string) => void;
}

type WorkspaceAssetTab = 'takes' | 'enhancements' | 'exports';

export const TtsWorkspace: React.FC<TtsWorkspaceProps> = ({
  project,
  scripts,
  voices,
  customVoices,
  favoriteVoiceIds,
  models,
  activeAudioAsset,
  projectAudioAssets,
  enhancedVersions,
  exportsList,
  lowDataMode,
  reducedMotion,
  isOnline,
  onUpdateProject,
  onSaveAudioAsset,
  onSelectAudioAsset,
  onSaveScriptToLibrary,
  onToggleFavoriteProject,
  onToggleFavoriteVoice,
  onCreateNewProject,
  onOpenVoiceLibrary,
  onOpenVoiceLab,
  onEnhanceAudioAsset,
  onExportAudio,
  onDownloadExport,
  onCustomVoiceUsed,
}) => {
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? '');
  const [category, setCategory] = useState<ProjectCategory>(
    project.category ?? 'General Voiceover'
  );
  const [notes, setNotes] = useState(project.notes ?? '');
  const [script, setScript] = useState(project.script);
  const [voiceId, setVoiceId] = useState(project.voiceId);
  const [voiceDirection, setVoiceDirection] = useState(project.voiceDirection);
  const [modelId, setModelId] = useState<SpeechModelId>(project.modelId);
  const [chunks, setChunks] = useState<ScriptChunkState[]>(project.chunks);

  const [stage, setStage] = useState<GenerationStage>('idle');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const [scriptSavedBanner, setScriptSavedBanner] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showVoiceDrawer, setShowVoiceDrawer] = useState(false);
  const [showImportScriptModal, setShowImportScriptModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showLowDataConfirm, setShowLowDataConfirm] = useState(false);
  const [assetTab, setAssetTab] = useState<WorkspaceAssetTab>('takes');
  const [exportFormat, setExportFormat] = useState<ExportFormatOption | 'wav-original'>(
    'wav-original'
  );
  const [exportingAssetKey, setExportingAssetKey] = useState<string | null>(null);

  // Undo / Redo stack for script edits
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const isGeneratingRef = useRef(false);

  // Track latest dirty state cleanly for unmount & beforeunload flush
  const latestDraftRef = useRef<{
    project: ProjectRecord;
    title: string;
    description: string;
    category: ProjectCategory;
    notes: string;
    script: string;
    voiceId: string;
    voiceDirection: string;
    modelId: SpeechModelId;
    chunks: ScriptChunkState[];
    dirty: boolean;
  }>({
    project,
    title: project.title,
    description: project.description ?? '',
    category: project.category ?? 'General Voiceover',
    notes: project.notes ?? '',
    script: project.script,
    voiceId: project.voiceId,
    voiceDirection: project.voiceDirection,
    modelId: project.modelId,
    chunks: project.chunks,
    dirty: false,
  });

  // Sync local editor state when switching projects
  useEffect(() => {
    setTitle(project.title);
    setDescription(project.description ?? '');
    setCategory(project.category ?? 'General Voiceover');
    setNotes(project.notes ?? '');
    setScript(project.script);
    setVoiceId(project.voiceId);
    setVoiceDirection(project.voiceDirection);
    setModelId(project.modelId);
    setChunks(project.chunks);
    setStage('idle');
    setErrorBanner(null);
    setSaveFeedback('saved');
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    latestDraftRef.current = {
      project,
      title: project.title,
      description: project.description ?? '',
      category: project.category ?? 'General Voiceover',
      notes: project.notes ?? '',
      script: project.script,
      voiceId: project.voiceId,
      voiceDirection: project.voiceDirection,
      modelId: project.modelId,
      chunks: project.chunks,
      dirty: false,
    };
  }, [project.id]);

  // Keep voiceId / voiceDirection in sync if changed externally (e.g. from Voice Library)
  useEffect(() => {
    if (project.voiceId !== voiceId && !latestDraftRef.current.dirty) {
      setVoiceId(project.voiceId);
    }
    if (project.voiceDirection !== voiceDirection && !latestDraftRef.current.dirty) {
      setVoiceDirection(project.voiceDirection);
    }
  }, [project.voiceId, project.voiceDirection]);

  const metrics = useMemo(() => analyzeScript(script), [script]);
  const selectedCustomVoice = customVoices.find((cv) => cv.providerVoiceId === voiceId);
  const selectedPresetVoice = voices.find((v) => v.id === voiceId);
  const selectedSpeakerLabel = selectedCustomVoice
    ? selectedCustomVoice.displayName
    : selectedPresetVoice?.name ?? voiceId;
  const selectedModel = models.find((m) => m.id === modelId) ?? models[0];
  const isBusy = stage === 'preparing' || stage === 'synthesizing' || stage === 'decoding';

  const completedChunkCount = chunks.filter((c) => c.status === 'completed').length;
  const failedChunkCount = chunks.filter((c) => c.status === 'failed').length;

  const projectEnhanced = useMemo(
    () =>
      enhancedVersions.filter(
        (ev) =>
          ev.sourceProjectId === project.id ||
          projectAudioAssets.some((a) => a.id === ev.sourceAssetId)
      ),
    [enhancedVersions, project.id, projectAudioAssets]
  );

  const projectExports = useMemo(
    () =>
      exportsList.filter(
        (exp) =>
          exp.projectId === project.id ||
          projectAudioAssets.some((a) => a.id === exp.sourceAssetId) ||
          projectEnhanced.some((ev) => ev.id === exp.enhancedAssetId)
      ),
    [exportsList, project.id, projectAudioAssets, projectEnhanced]
  );

  const buildUpdatedProject = useCallback(
    (override?: Partial<ProjectRecord>, snapshot = latestDraftRef.current): ProjectRecord => {
      const nextChunks = override?.chunks ?? snapshot.chunks;
      const allCompleted =
        nextChunks.length > 0 && nextChunks.every((c) => c.status === 'completed');
      const anyCompleted = nextChunks.some((c) => c.status === 'completed');
      const anyFailed = nextChunks.some((c) => c.status === 'failed');

      const generationStatus = override?.generationStatus
        ? override.generationStatus
        : allCompleted
        ? 'completed'
        : anyCompleted
        ? 'partial'
        : anyFailed
        ? 'failed'
        : 'draft';

      return {
        ...snapshot.project,
        ...project,
        title: snapshot.title.trim() || 'Untitled Voice Script',
        description: snapshot.description.trim(),
        category: snapshot.category,
        notes: snapshot.notes,
        script: snapshot.script,
        voiceId: snapshot.voiceId,
        voiceDirection: snapshot.voiceDirection,
        modelId: snapshot.modelId,
        chunks: nextChunks,
        generationStatus,
        updatedAt: Date.now(),
        ...override,
      };
    },
    [project]
  );

  // Sync ref and schedule 800ms debounced autosave whenever editable fields change
  useEffect(() => {
    const hasChanged =
      title !== project.title ||
      description !== (project.description ?? '') ||
      category !== (project.category ?? 'General Voiceover') ||
      notes !== (project.notes ?? '') ||
      script !== project.script ||
      voiceId !== project.voiceId ||
      voiceDirection !== project.voiceDirection ||
      modelId !== project.modelId;

    latestDraftRef.current = {
      project,
      title,
      description,
      category,
      notes,
      script,
      voiceId,
      voiceDirection,
      modelId,
      chunks,
      dirty: hasChanged,
    };

    if (!hasChanged) return;

    setSaveFeedback('dirty');
    const timer = window.setTimeout(async () => {
      if (!latestDraftRef.current.dirty) return;
      setSaveFeedback('saving');
      try {
        const updated = buildUpdatedProject(undefined, latestDraftRef.current);
        await onUpdateProject(updated);
        latestDraftRef.current.dirty = false;
        setSaveFeedback('saved');
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Autosave failed.');
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [title, description, category, notes, script, voiceId, voiceDirection, modelId, chunks, project]);

  // Warn on tab close/reload if unsaved changes exist; flush on unmount
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latestDraftRef.current.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (latestDraftRef.current.dirty) {
        const updated = buildUpdatedProject(undefined, latestDraftRef.current);
        void onUpdateProject(updated);
      }
    };
  }, []);

  const handleSaveProject = async () => {
    setSaveFeedback('saving');
    try {
      const updated = buildUpdatedProject(undefined, {
        ...latestDraftRef.current,
        title,
        description,
        category,
        notes,
        script,
        voiceId,
        voiceDirection,
        modelId,
        chunks,
      });
      await onUpdateProject(updated);
      latestDraftRef.current.dirty = false;
      setSaveFeedback('saved');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save project.');
    }
  };

  const handleScriptChange = (nextText: string) => {
    if (nextText === script) return;
    undoStackRef.current.push(script);
    if (undoStackRef.current.length > 50) undoStackRef.current.shift();
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
    setScript(nextText);
  };

  const handleUndo = () => {
    const prev = undoStackRef.current.pop();
    if (prev === undefined) return;
    redoStackRef.current.push(script);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    setScript(prev);
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (next === undefined) return;
    undoStackRef.current.push(script);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    setScript(next);
  };

  const handleCleanFormatting = () => {
    const cleaned = cleanScriptFormatting(script);
    if (cleaned !== script) {
      handleScriptChange(cleaned);
    }
  };

  const handleSaveCopyToScripts = async () => {
    const existing = project.scriptId
      ? scripts.find((s) => s.id === project.scriptId)
      : undefined;
    const now = Date.now();
    const scriptRecord: ScriptRecord = existing
      ? {
          ...existing,
          title: title.trim() || existing.title,
          content: script,
          category,
          projectId: project.id,
          updatedAt: now,
        }
      : {
          id: `scr-${now}-${Math.random().toString(36).slice(2, 6)}`,
          title: title.trim() || 'Untitled Script',
          content: script,
          category,
          projectId: project.id,
          isFavorite: false,
          createdAt: now,
          updatedAt: now,
        };

    await onSaveScriptToLibrary(scriptRecord);
    if (project.scriptId !== scriptRecord.id) {
      await onUpdateProject(
        buildUpdatedProject({ scriptId: scriptRecord.id }, latestDraftRef.current)
      );
    }
    setScriptSavedBanner(existing ? 'Updated linked script in Script Library' : 'Saved copy to Script Library');
    window.setTimeout(() => setScriptSavedBanner(null), 2400);
  };

  const handleImportScript = async (selected: ScriptRecord) => {
    handleScriptChange(selected.content);
    setShowImportScriptModal(false);
    const updated = buildUpdatedProject(
      {
        script: selected.content,
        scriptId: selected.id,
        title: title === 'Untitled Voice Script' ? selected.title : title,
      },
      {
        ...latestDraftRef.current,
        script: selected.content,
        title: title === 'Untitled Voice Script' ? selected.title : title,
      }
    );
    if (title === 'Untitled Voice Script') setTitle(selected.title);
    await onUpdateProject(updated);
    latestDraftRef.current.dirty = false;
    setSaveFeedback('saved');
  };

  const synthesizeSingleChunk = async (
    chunkText: string,
    signal: AbortSignal
  ): Promise<{ audioBase64: string; mimeType: string }> => {
    const response = await fetch('/api/tts/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        text: chunkText,
        voiceId,
        direction: voiceDirection,
        modelId,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      audioBase64?: string;
      mimeType?: string;
      error?: string;
    };

    if (!response.ok || !payload.audioBase64) {
      throw new Error(payload.error || `Speech request failed (HTTP ${response.status}).`);
    }

    return {
      audioBase64: payload.audioBase64,
      mimeType: payload.mimeType || 'audio/wav',
    };
  };

  const finalizeAudioFromCompletedChunks = async (
    currentChunks: ScriptChunkState[],
    allDone: boolean
  ) => {
    const completed = currentChunks.filter((c) => c.status === 'completed' && c.audioBase64);
    if (completed.length === 0) return;

    setStage('decoding');
    const merged = mergeAudioChunksToWav(completed.map((c) => c.audioBase64 as string));
    const assetId = `audio-${project.id}-${Date.now()}`;
    const takeNum = projectAudioAssets.length + 1;
    const baseTitle = title.trim() || 'Untitled Voice Script';
    const asset: AudioAssetRecord = {
      id: assetId,
      projectId: project.id,
      title: takeNum > 1 ? `${baseTitle} · Take ${takeNum}` : baseTitle,
      voiceId,
      voiceName: selectedSpeakerLabel,
      voiceDirection,
      scriptId: project.scriptId,
      scriptSnapshot: script,
      modelId,
      durationSec: merged.durationSec,
      format: 'WAV',
      mimeType: 'audio/wav',
      sampleRateHz: merged.sampleRateHz,
      byteSize: merged.blob.size,
      blob: merged.blob,
      peaks: merged.peaks,
      generationStatus: allDone ? 'completed' : 'partial',
      createdAt: Date.now(),
    };

    await onSaveAudioAsset(asset);
    const prevIds = Array.isArray(project.audioAssetIds)
      ? project.audioAssetIds
      : project.audioAssetId
      ? [project.audioAssetId]
      : [];
    const nextAssetIds = [asset.id, ...prevIds.filter((id) => id !== asset.id)];

    const updatedProject = buildUpdatedProject(
      {
        chunks: currentChunks,
        audioAssetId: asset.id,
        audioAssetIds: nextAssetIds,
        generationStatus: allDone ? 'completed' : 'partial',
      },
      latestDraftRef.current
    );
    await onUpdateProject(updatedProject);
    latestDraftRef.current.dirty = false;
    setSaveFeedback('saved');
  };

  const runGeneration = async (targetChunks: ScriptChunkState[]) => {
    if (isGeneratingRef.current) return;
    if (!isOnline) {
      setErrorBanner(
        'Internet connection required for cloud speech synthesis. Your saved scripts and library remain offline.'
      );
      setStage('error');
      return;
    }

    isGeneratingRef.current = true;
    setErrorBanner(null);
    setStage('preparing');

    const controller = new AbortController();
    abortRef.current = controller;

    let working = [...targetChunks];
    setChunks(working);

    let wasCancelled = false;

    try {
      setStage('synthesizing');
      for (let i = 0; i < working.length; i++) {
        if (controller.signal.aborted) {
          wasCancelled = true;
          break;
        }
        if (working[i].status === 'completed' && working[i].audioBase64) {
          continue;
        }

        working = working.map((c, idx) =>
          idx === i ? { ...c, status: 'generating', error: undefined } : c
        );
        setChunks(working);

        try {
          const res = await synthesizeSingleChunk(working[i].text, controller.signal);
          working = working.map((c, idx) =>
            idx === i
              ? {
                  ...c,
                  status: 'completed',
                  audioBase64: res.audioBase64,
                  mimeType: res.mimeType,
                  error: undefined,
                }
              : c
          );
          setChunks(working);
        } catch (chunkErr: unknown) {
          if (controller.signal.aborted) {
            working = working.map((c, idx) =>
              idx === i ? { ...c, status: 'pending' } : c
            );
            setChunks(working);
            wasCancelled = true;
            break;
          }
          const msg = chunkErr instanceof Error ? chunkErr.message : 'Chunk synthesis failed.';
          working = working.map((c, idx) =>
            idx === i ? { ...c, status: 'failed', error: msg } : c
          );
          setChunks(working);
          setErrorBanner(msg);
        }
      }

      const allCompleted = working.length > 0 && working.every((c) => c.status === 'completed');
      const anyCompleted = working.some((c) => c.status === 'completed');

      if (anyCompleted) {
        await finalizeAudioFromCompletedChunks(working, allCompleted);
        if (selectedCustomVoice) {
          onCustomVoiceUsed?.(selectedCustomVoice.providerVoiceId);
        }
      } else {
        await onUpdateProject(buildUpdatedProject({ chunks: working }, latestDraftRef.current));
      }

      if (wasCancelled) {
        setStage('cancelled');
      } else if (allCompleted) {
        setStage('completed');
      } else if (anyCompleted) {
        setStage('partial');
      } else {
        setStage('error');
      }
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Audio decoding failed.');
      setStage('error');
    } finally {
      isGeneratingRef.current = false;
      abortRef.current = null;
    }
  };

  const initiateGenerate = () => {
    if (!script.trim() || isBusy) return;
    if (lowDataMode) {
      setShowLowDataConfirm(true);
      return;
    }
    void startFreshGeneration();
  };

  const startFreshGeneration = async () => {
    setShowLowDataConfirm(false);
    const segmented = segmentScript(script);
    const initialChunks: ScriptChunkState[] = segmented.map((text, index) => ({
      index,
      text,
      status: 'pending',
    }));
    await runGeneration(initialChunks);
  };

  const handleRetryFailedChunks = async () => {
    if (isBusy || chunks.length === 0) return;
    await runGeneration(chunks);
  };

  const handleRetrySingleChunk = async (chunkIndex: number) => {
    if (isBusy) return;
    const resetTarget = chunks.map((c, idx) =>
      idx === chunkIndex ? { ...c, status: 'pending' as const, error: undefined } : c
    );
    await runGeneration(resetTarget);
  };

  const handleCancelGeneration = () => {
    abortRef.current?.abort();
  };

  const handleClearScript = () => {
    handleScriptChange('');
    setChunks([]);
    setStage('idle');
    setErrorBanner(null);
    setShowClearConfirm(false);
  };

  const handleQuickExport = async (
    sourceType: 'original' | 'enhanced',
    assetId: string,
    assetTitle: string
  ) => {
    const key = `${sourceType}:${assetId}`;
    setExportingAssetKey(key);
    setErrorBanner(null);
    try {
      const created = await onExportAudio({
        sourceType,
        assetId,
        format: exportFormat,
        title: assetTitle,
        projectId: project.id,
      });
      await onDownloadExport(created);
      setAssetTab('exports');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to export audio.');
    } finally {
      setExportingAssetKey(null);
    }
  };

  const totalChunksForBar = Math.max(1, chunks.length || metrics.chunkCount);
  const progressPct =
    chunks.length > 0 ? Math.round((completedChunkCount / totalChunksForBar) * 100) : 0;

  const isArchived = project.status === 'archived';

  const sortedCustomVoices = useMemo(
    () =>
      [...customVoices].sort((a, b) => {
        const af = favoriteVoiceIds.includes(a.providerVoiceId) ? 1 : 0;
        const bf = favoriteVoiceIds.includes(b.providerVoiceId) ? 1 : 0;
        return bf - af || b.createdAt - a.createdAt;
      }),
    [customVoices, favoriteVoiceIds]
  );

  const sortedPresetVoices = useMemo(
    () =>
      [...voices].sort((a, b) => {
        const af = favoriteVoiceIds.includes(a.id) ? 1 : 0;
        const bf = favoriteVoiceIds.includes(b.id) ? 1 : 0;
        return bf - af;
      }),
    [voices, favoriteVoiceIds]
  );

  return (
    <section className="space-y-6">
      {/* Project Header Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => void onToggleFavoriteProject(project)}
              aria-label={project.isFavorite ? 'Remove project from favorites' : 'Favorite project'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#11111B] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
            >
              <Star
                className={`h-4 w-4 ${
                  project.isFavorite ? 'fill-[#A78BFA] text-[#A78BFA]' : ''
                }`}
              />
            </button>
            <div className="flex-1 min-w-0">
              <label htmlFor="project-title-input" className="sr-only">
                Project title
              </label>
              <input
                id="project-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Untitled Voice Script"
                maxLength={90}
                className="w-full rounded-xl bg-transparent px-2 py-1.5 font-display text-xl font-bold tracking-tight text-[#F5F3FF] placeholder:text-[#9292A6]/60 hover:bg-[#11111B] focus:bg-[#11111B] focus:outline-none focus:ring-2 focus:ring-[#A78BFA] sm:text-2xl"
              />
              <p className="px-2 text-[11px] text-[#9292A6] font-mono-tabular truncate">
                {category}
                {isArchived ? ' · Archived' : ''} · Updated{' '}
                {new Date(project.updatedAt).toLocaleDateString()} ·{' '}
                <span
                  className={
                    saveFeedback === 'saved'
                      ? 'text-[#67E8F9]'
                      : saveFeedback === 'saving'
                      ? 'text-[#A78BFA]'
                      : 'text-amber-300'
                  }
                >
                  {saveFeedback === 'saving'
                    ? 'Saving...'
                    : saveFeedback === 'dirty'
                    ? 'Unsaved edits'
                    : 'Autosaved'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 py-2 text-xs font-medium text-[#E9D5FF] hover:border-[#A78BFA]/40"
            >
              <span>Details</span>
              {showDetails ? (
                <ChevronUp className="h-3.5 w-3.5 text-[#9292A6]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[#9292A6]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSaveProject()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#F5F3FF] transition-colors hover:border-[#A78BFA]/40"
            >
              {saveFeedback === 'saved' ? (
                <Check className="h-4 w-4 text-[#67E8F9]" />
              ) : (
                <Save className="h-4 w-4 text-[#A78BFA]" />
              )}
              <span>{saveFeedback === 'saved' ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={onCreateNewProject}
              disabled={isBusy}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#11111B] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#E9D5FF] transition-colors hover:border-[#A78BFA]/40 disabled:opacity-40"
            >
              <span>New Project</span>
            </button>
          </div>
        </div>

        {/* Collapsible Project Details & Notes Panel */}
        {showDetails && (
          <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="workspace-category"
                  className="block text-xs font-semibold text-[#E9D5FF]"
                >
                  Category
                </label>
                <select
                  id="workspace-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
                >
                  {PROJECT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="text-xs text-[#9292A6] font-mono-tabular">
                  <p>Created: {new Date(project.createdAt).toLocaleString()}</p>
                  <p className="mt-1">Modified: {new Date(project.updatedAt).toLocaleString()}</p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void onUpdateProject({
                      ...buildUpdatedProject(undefined, latestDraftRef.current),
                      status: isArchived ? 'active' : 'archived',
                      updatedAt: Date.now(),
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
                >
                  {isArchived ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5 text-[#67E8F9]" />
                      <span>Restore Project</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archive</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="workspace-description"
                  className="block text-xs font-semibold text-[#E9D5FF]"
                >
                  Project Description
                </label>
                <textarea
                  id="workspace-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  maxLength={280}
                  placeholder="Episode brief, channel target, or client notes..."
                  className="mt-1.5 w-full resize-none rounded-xl bg-[#09090F] border border-white/[0.08] p-3 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="workspace-notes"
                  className="block text-xs font-semibold text-[#E9D5FF]"
                >
                  Production Notes
                </label>
                <textarea
                  id="workspace-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="Pronunciation cues, pause reminders, mastering notes..."
                  className="mt-1.5 w-full resize-none rounded-xl bg-[#09090F] border border-white/[0.08] p-3 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Studio Grid: Editor + Direction & Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Script Editor Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="script-editor"
                  className="text-xs font-semibold tracking-wide text-[#E9D5FF]"
                >
                  Script Editor
                </label>
                <span className="font-mono-tabular text-xs text-[#9292A6]">
                  · {metrics.wordCount} words · {metrics.charCount} chars
                </span>
              </div>

              {/* Script Actions Toolbar (Undo, Redo, Clean, Import, Save Copy) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoCount === 0}
                  aria-label="Undo edit"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF] disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoCount === 0}
                  aria-label="Redo edit"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF] disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCleanFormatting}
                  disabled={!script.trim()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-[11px] font-medium text-[#9292A6] hover:text-[#F5F3FF] disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3 text-[#67E8F9]" />
                  <span>Clean</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportScriptModal(true)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-[11px] font-medium text-[#E9D5FF] hover:border-[#A78BFA]/40"
                >
                  <FileUp className="h-3 w-3 text-[#A78BFA]" />
                  <span>Import Script</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveCopyToScripts()}
                  disabled={!script.trim()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-[11px] font-medium text-[#67E8F9] hover:border-[#67E8F9]/40 disabled:opacity-40"
                >
                  <BookOpen className="h-3 w-3" />
                  <span>Save to Scripts</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (script.trim()) setShowClearConfirm(true);
                  }}
                  disabled={!script.trim() || isBusy}
                  aria-label="Clear script"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-rose-400 disabled:opacity-35"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {scriptSavedBanner && (
              <p className="mb-2.5 rounded-lg bg-[#191925] border border-[#67E8F9]/30 px-3 py-2 text-xs text-[#67E8F9]">
                {scriptSavedBanner}
              </p>
            )}

            <textarea
              id="script-editor"
              value={script}
              onChange={(e) => handleScriptChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                  if (e.shiftKey) {
                    e.preventDefault();
                    handleRedo();
                  } else {
                    e.preventDefault();
                    handleUndo();
                  }
                } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
                  e.preventDefault();
                  handleRedo();
                }
              }}
              placeholder="Write or paste your narration script here, or import a draft from your Script Library. Long scripts are segmented cleanly by paragraph and sentence without altering your words..."
              rows={11}
              className="w-full resize-y rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 text-sm leading-relaxed text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none sm:text-[15px]"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9292A6] font-mono-tabular">
              <span>
                {metrics.chunkCount} {metrics.chunkCount === 1 ? 'chunk' : 'chunks'} · Est.{' '}
                {formatDuration(metrics.estimatedDurationSec)}
              </span>
              <span>Paragraphs &amp; punctuation preserved</span>
            </div>
          </div>

          {/* Active Audio Player */}
          {activeAudioAsset && (
            <div className="space-y-3">
              <AudioPlayer asset={activeAudioAsset} reducedMotion={reducedMotion} />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#11111B] border border-white/[0.08] px-4 py-2.5">
                <div className="min-w-0 text-xs text-[#9292A6]">
                  {projectEnhanced.length === 0
                    ? 'Master this narration with noise cleanup, EQ, compression, and LUFS loudness in Audio Lab.'
                    : `${projectEnhanced.length} enhanced ${
                        projectEnhanced.length === 1 ? 'version' : 'versions'
                      } saved separately for this project.`}
                </div>
                <button
                  type="button"
                  onClick={() => onEnhanceAudioAsset(activeAudioAsset.id)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#191925] border border-[#67E8F9]/40 px-3.5 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Enhance in Audio Lab</span>
                </button>
              </div>
            </div>
          )}

          {/* Project Production Assets: Takes, Enhancements & Exports */}
          {(projectAudioAssets.length > 0 ||
            projectEnhanced.length > 0 ||
            projectExports.length > 0) && (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-xl bg-[#09090F] border border-white/[0.06] p-1">
                  {(
                    [
                      { id: 'takes', label: `Takes (${projectAudioAssets.length})` },
                      { id: 'enhancements', label: `Enhanced (${projectEnhanced.length})` },
                      { id: 'exports', label: `Exports (${projectExports.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAssetTab(t.id)}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors ${
                        assetTab === t.id
                          ? 'bg-[#191925] text-[#F5F3FF]'
                          : 'text-[#9292A6] hover:text-[#F5F3FF]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {assetTab !== 'exports' && (
                  <select
                    aria-label="Quick export format"
                    value={exportFormat}
                    onChange={(e) =>
                      setExportFormat(e.target.value as ExportFormatOption | 'wav-original')
                    }
                    className="min-h-[38px] rounded-xl bg-[#09090F] border border-white/[0.08] px-2.5 text-xs text-[#E9D5FF] focus:outline-none"
                  >
                    <option value="wav-original">Export: WAV (Original)</option>
                    <option value="wav-48k">Export: WAV 48 kHz</option>
                    <option value="mp3-192">Export: MP3 192 kbps</option>
                    <option value="mp3-320">Export: MP3 320 kbps</option>
                    <option value="m4a-192">Export: M4A 192 kbps</option>
                  </select>
                )}
              </div>

              {assetTab === 'takes' && (
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#09090F] border border-white/[0.06]">
                  {projectAudioAssets.map((take) => {
                    const isActive = activeAudioAsset?.id === take.id;
                    const busyExport = exportingAssetKey === `original:${take.id}`;
                    return (
                      <div
                        key={take.id}
                        className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F5F3FF] truncate">
                            {take.title}
                            {isActive && (
                              <span className="ml-2 text-[#67E8F9] font-normal">· Active</span>
                            )}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                            {take.voiceName || take.voiceId} · {formatDuration(take.durationSec)} ·{' '}
                            {formatBytes(take.byteSize)} · {new Date(take.createdAt).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => onSelectAudioAsset(take.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.08] px-2.5 text-[11px] font-medium text-[#F5F3FF]"
                            >
                              <Play className="h-3 w-3 fill-current text-[#67E8F9]" />
                              <span>Load</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEnhanceAudioAsset(take.id)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.08] px-2.5 text-[11px] font-medium text-[#67E8F9]"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>Enhance</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyExport}
                            onClick={() => void handleQuickExport('original', take.id, take.title)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.08] px-2.5 text-[11px] font-medium text-[#E9D5FF] disabled:opacity-50"
                          >
                            {busyExport ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3 text-[#A78BFA]" />
                            )}
                            <span>Export</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {assetTab === 'enhancements' && (
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#09090F] border border-white/[0.06]">
                  {projectEnhanced.length === 0 ? (
                    <p className="p-4 text-xs text-[#9292A6]">
                      No enhanced masters saved for this project yet.
                    </p>
                  ) : (
                    projectEnhanced.map((ev) => {
                      const busyExport = exportingAssetKey === `enhanced:${ev.id}`;
                      return (
                        <div
                          key={ev.id}
                          className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#F5F3FF] truncate">{ev.title}</p>
                            <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                              {formatDuration(ev.durationSec)} ·{' '}
                              {ev.afterMetrics.integratedLufs !== null
                                ? `${ev.afterMetrics.integratedLufs} LUFS`
                                : 'Normalized'}{' '}
                              · {formatBytes(ev.byteSize)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyExport}
                              onClick={() => void handleQuickExport('enhanced', ev.id, ev.title)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.08] px-3 text-[11px] font-medium text-[#E9D5FF] disabled:opacity-50"
                            >
                              {busyExport ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3 text-[#67E8F9]" />
                              )}
                              <span>Export</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {assetTab === 'exports' && (
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#09090F] border border-white/[0.06]">
                  {projectExports.length === 0 ? (
                    <p className="p-4 text-xs text-[#9292A6]">
                      No exports recorded for this project yet. Use Export on any take or enhanced master.
                    </p>
                  ) : (
                    projectExports.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between gap-3 p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F5F3FF] truncate">
                            {exp.fileName || buildDownloadFilename(exp.title, exp.format.toLowerCase())}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                            {exp.format} · {exp.isEnhanced ? 'Enhanced Master' : 'Original TTS'} ·{' '}
                            {formatBytes(exp.byteSize)} · {new Date(exp.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDownloadExport(exp)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#191925] border border-white/[0.08] px-3 text-[11px] font-medium text-[#67E8F9]"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Voice, Direction & Synthesis Console Column */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E9D5FF]">Speaker Voice</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void onToggleFavoriteVoice(voiceId)}
                    aria-label={
                      favoriteVoiceIds.includes(voiceId)
                        ? 'Unfavorite selected voice'
                        : 'Favorite selected voice'
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#9292A6] hover:text-[#F5F3FF]"
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${
                        favoriteVoiceIds.includes(voiceId)
                          ? 'fill-[#67E8F9] text-[#67E8F9]'
                          : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenVoiceLab}
                    className="text-xs font-medium text-[#67E8F9] hover:text-[#E9D5FF]"
                  >
                    Voice Lab
                  </button>
                  <button
                    type="button"
                    onClick={onOpenVoiceLibrary}
                    className="text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
                  >
                    Voices
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVoiceDrawer(true)}
                className="mt-2 flex w-full min-h-[52px] items-center justify-between gap-3 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2.5 text-left transition-colors hover:border-[#A78BFA]/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#09090F] text-[#67E8F9]">
                    <Mic2 className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                      {selectedCustomVoice ? (
                        <>
                          {selectedCustomVoice.displayName} ·{' '}
                          <span className="text-[#67E8F9]">
                            {selectedCustomVoice.voiceType === 'prompted'
                              ? 'Custom Designed'
                              : 'Personal Replica'}
                          </span>
                        </>
                      ) : selectedPresetVoice ? (
                        <>
                          {selectedPresetVoice.name} · {selectedPresetVoice.character}
                        </>
                      ) : (
                        <>Custom Voice · {voiceId}</>
                      )}
                    </p>
                    <p className="text-xs text-[#9292A6] truncate font-mono-tabular">
                      {selectedCustomVoice
                        ? `${selectedCustomVoice.providerVoiceId} · ${selectedCustomVoice.status}`
                        : selectedPresetVoice?.tone ?? 'Provider custom voice ID'}
                    </p>
                  </div>
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-[#9292A6]" />
              </button>
            </div>

            {/* Speech Model Engine Selection */}
            <div>
              <span className="block text-xs font-semibold text-[#E9D5FF]">Speech Engine</span>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {models.map((m) => {
                  const active = m.id === modelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModelId(m.id)}
                      className={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors ${
                        active
                          ? 'bg-[#191925] border-[#A78BFA]/60 text-[#F5F3FF]'
                          : 'bg-[#09090F] border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">
                        {m.label.replace('Gemini ', '')}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#9292A6] line-clamp-1">
                        {m.supportsVoiceDesign ? 'Expressive studio' : 'Fast & efficient'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Voice Direction */}
            <div>
              <label
                htmlFor="voice-direction-input"
                className="block text-xs font-semibold text-[#E9D5FF]"
              >
                Voice Direction
              </label>
              <textarea
                id="voice-direction-input"
                value={voiceDirection}
                onChange={(e) => setVoiceDirection(e.target.value)}
                rows={3}
                maxLength={400}
                placeholder="Speak naturally with a warm, confident, conversational tone."
                className="mt-2 w-full resize-none rounded-xl bg-[#09090F] border border-white/[0.06] p-3 text-xs leading-relaxed text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
              />

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {VOICE_DIRECTION_PRESETS.map((preset) => {
                  const isSelected = voiceDirection.trim() === preset.instruction;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setVoiceDirection(preset.instruction)}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-[#A78BFA]/20 text-[#E9D5FF] border border-[#A78BFA]/50'
                          : 'bg-[#191925] text-[#9292A6] border border-white/[0.06] hover:text-[#F5F3FF]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Generate / Cancel Action */}
            <div className="pt-2">
              {!isBusy ? (
                <button
                  type="button"
                  onClick={initiateGenerate}
                  disabled={!script.trim()}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-5 py-3 text-sm font-semibold text-[#09090F] transition-transform hover:bg-[#E9D5FF] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>
                    Generate Speech ({metrics.chunkCount}{' '}
                    {metrics.chunkCount === 1 ? 'chunk' : 'chunks'})
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-rose-400/40 px-5 py-3 text-sm font-semibold text-rose-300 transition-colors hover:bg-rose-500/10"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>Cancel Generation</span>
                </button>
              )}

              {!isOnline && (
                <p className="mt-2 text-xs text-amber-300">
                  Offline: Cloud AI generation requires an internet connection.
                </p>
              )}
            </div>
          </div>

          {/* Generation Progress & Per-Chunk Monitor */}
          {(chunks.length > 0 || stage !== 'idle') && (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isBusy && !reducedMotion && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
                  )}
                  <span className="text-xs font-semibold text-[#F5F3FF]">
                    {stage === 'preparing' && 'Preparing chunks...'}
                    {stage === 'synthesizing' &&
                      `Synthesizing ${completedChunkCount} of ${chunks.length} chunks`}
                    {stage === 'decoding' && 'Decoding & merging WAV...'}
                    {stage === 'completed' && 'Narration complete'}
                    {stage === 'partial' && 'Partially completed (chunks preserved)'}
                    {stage === 'cancelled' && 'Cancelled (completed chunks saved)'}
                    {stage === 'error' && 'Synthesis interrupted'}
                    {stage === 'idle' && 'Chunk queue'}
                  </span>
                </div>
                <span className="font-mono-tabular text-xs text-[#67E8F9]">{progressPct}%</span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#09090F]">
                <div
                  className="h-full bg-[#67E8F9] transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {isBusy && !reducedMotion && (
                <div className="flex h-7 items-end justify-center gap-1 pt-1" aria-hidden="true">
                  {[0.4, 0.8, 0.55, 1, 0.65, 0.9, 0.45, 0.75, 0.5].map((h, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 rounded-full bg-[#A78BFA]/80 animate-wave-bar"
                      style={{
                        height: `${Math.round(h * 100)}%`,
                        animationDelay: `${idx * 75}ms`,
                      }}
                    />
                  ))}
                </div>
              )}

              {errorBanner && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>{errorBanner}</span>
                </div>
              )}

              {failedChunkCount > 0 && !isBusy && (
                <button
                  type="button"
                  onClick={handleRetryFailedChunks}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-[#A78BFA]/40 px-4 py-2 text-xs font-semibold text-[#E9D5FF] hover:bg-[#A78BFA]/15"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    Retry {failedChunkCount} failed {failedChunkCount === 1 ? 'chunk' : 'chunks'}
                  </span>
                </button>
              )}

              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] rounded-xl bg-[#09090F] border border-white/[0.06]">
                {chunks.map((chunk) => (
                  <div
                    key={chunk.index}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono-tabular text-[11px] text-[#9292A6]">
                        Chunk {chunk.index + 1} ·{' '}
                        <span
                          className={
                            chunk.status === 'completed'
                              ? 'text-[#67E8F9]'
                              : chunk.status === 'failed'
                              ? 'text-rose-400'
                              : chunk.status === 'generating'
                              ? 'text-[#A78BFA]'
                              : 'text-[#9292A6]'
                          }
                        >
                          {chunk.status}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[#F5F3FF] truncate">{chunk.text}</p>
                    </div>

                    {chunk.status === 'failed' && !isBusy && (
                      <button
                        type="button"
                        onClick={() => void handleRetrySingleChunk(chunk.index)}
                        className="min-h-[36px] shrink-0 rounded-lg bg-[#191925] px-2.5 text-[11px] font-medium text-[#E9D5FF] hover:bg-[#A78BFA]/20"
                      >
                        Retry
                      </button>
                    )}
                    {chunk.status === 'completed' && (
                      <Check className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Import Script from Script Library Modal */}
      {showImportScriptModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-script-title"
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#191925] border border-white/[0.1] p-5 max-h-[82vh] flex flex-col">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#9292A6]/40 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <h2 id="import-script-title" className="font-display text-lg font-semibold text-[#F5F3FF]">
                  Import from Script Library
                </h2>
                <p className="text-xs text-[#9292A6]">
                  Copies the script into this project so you can generate narration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportScriptModal(false)}
                aria-label="Close script import"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9292A6] hover:text-[#F5F3FF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 overflow-y-auto divide-y divide-white/[0.06]">
              {scripts.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#9292A6]">
                  Your Script Library is empty. Save scripts from the Scripts tab first.
                </p>
              ) : (
                scripts.map((scr) => {
                  const scrMetrics = analyzeScript(scr.content);
                  return (
                    <button
                      key={scr.id}
                      type="button"
                      onClick={() => void handleImportScript(scr)}
                      className="flex w-full min-h-[60px] items-center justify-between gap-3 px-2 py-3 text-left hover:bg-[#11111B]/70"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F5F3FF] truncate">{scr.title}</p>
                        <p className="mt-0.5 text-xs text-[#9292A6] font-mono-tabular truncate">
                          {scr.category} · {scrMetrics.wordCount} words ·{' '}
                          {formatDuration(scrMetrics.estimatedDurationSec)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#67E8F9] shrink-0">Import</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Speaker Quick-Picker Bottom Sheet / Modal */}
      {showVoiceDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="voice-picker-title"
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#191925] border border-white/[0.1] p-5 max-h-[82vh] flex flex-col">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#9292A6]/40 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <h2 id="voice-picker-title" className="font-display text-lg font-semibold text-[#F5F3FF]">
                  Select Google AI Speaker
                </h2>
                <p className="text-xs text-[#9292A6]">{selectedModel?.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowVoiceDrawer(false)}
                aria-label="Close speaker picker"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9292A6] hover:text-[#F5F3FF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 overflow-y-auto space-y-4">
              <div>
                <div className="flex items-center justify-between px-1 pb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#67E8F9]">
                    My Custom Voices ({sortedCustomVoices.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowVoiceDrawer(false);
                      onOpenVoiceLab();
                    }}
                    className="text-[11px] font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
                  >
                    Open Voice Lab
                  </button>
                </div>

                {sortedCustomVoices.length === 0 ? (
                  <p className="rounded-xl bg-[#11111B] border border-white/[0.06] px-3 py-2.5 text-xs text-[#9292A6]">
                    No custom voices yet. Create one in Voice Lab.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-xl bg-[#11111B] border border-white/[0.06]">
                    {sortedCustomVoices.map((cv) => {
                      const selected = cv.providerVoiceId === voiceId;
                      const isFav = favoriteVoiceIds.includes(cv.providerVoiceId);
                      return (
                        <div
                          key={cv.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                            selected ? 'bg-[#A78BFA]/10' : 'hover:bg-[#09090F]/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setVoiceId(cv.providerVoiceId);
                              setModelId('gemini-3.8-flash-tts');
                              setShowVoiceDrawer(false);
                            }}
                            className="flex-1 min-w-0 text-left min-h-[48px]"
                          >
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {cv.displayName}{' '}
                              <span className="font-normal text-xs text-[#67E8F9]">
                                · {cv.voiceType === 'prompted' ? 'Designed' : 'Replicated'}
                              </span>
                            </p>
                            <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                              {cv.providerVoiceId} · {cv.status}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => void onToggleFavoriteVoice(cv.providerVoiceId)}
                            aria-label={`Favorite ${cv.displayName}`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#F5F3FF]"
                          >
                            <Star
                              className={`h-4 w-4 ${isFav ? 'fill-[#67E8F9] text-[#67E8F9]' : ''}`}
                            />
                          </button>
                          {selected && <Check className="h-4 w-4 shrink-0 text-[#67E8F9]" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <span className="block px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#E9D5FF]">
                  Google Preset Speakers ({sortedPresetVoices.length})
                </span>
                <div className="divide-y divide-white/[0.06] rounded-xl bg-[#11111B] border border-white/[0.06]">
                  {sortedPresetVoices.map((v) => {
                    const selected = v.id === voiceId;
                    const isFav = favoriteVoiceIds.includes(v.id);
                    return (
                      <div
                        key={v.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                          selected ? 'bg-[#A78BFA]/10' : 'hover:bg-[#09090F]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceId(v.id);
                            setShowVoiceDrawer(false);
                          }}
                          className="flex-1 min-w-0 text-left min-h-[48px]"
                        >
                          <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                            {v.name}{' '}
                            <span className="font-normal text-xs text-[#E9D5FF]">
                              · {v.character}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[#9292A6] truncate">{v.tone}</p>
                        </button>

                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteVoice(v.id)}
                          aria-label={`Favorite ${v.name}`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#F5F3FF]"
                        >
                          <Star
                            className={`h-4 w-4 ${isFav ? 'fill-[#A78BFA] text-[#A78BFA]' : ''}`}
                          />
                        </button>
                        {selected && <Check className="h-4 w-4 shrink-0 text-[#67E8F9]" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clear Script Confirmation Modal */}
      {showClearConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">Clear Script?</h2>
            <p className="mt-2 text-sm text-[#9292A6]">
              This will clear the current editor text and chunk queue for this project.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearScript}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400"
              >
                Clear Script
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Low-Data Mode Chunk Confirmation Modal */}
      {showLowDataConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Confirm Speech Synthesis
            </h2>
            <p className="mt-2 text-sm text-[#9292A6] leading-relaxed">
              Low-Data Mode is active. Generating this script will send{' '}
              <strong className="text-[#F5F3FF] font-mono-tabular">
                {metrics.chunkCount} {metrics.chunkCount === 1 ? 'chunk' : 'chunks'}
              </strong>{' '}
              ({metrics.wordCount} words) to Google AI using {selectedSpeakerLabel} and download WAV audio.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLowDataConfirm(false)}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void startFreshGeneration()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Generate Now</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
