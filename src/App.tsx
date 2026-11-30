import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import type { LibrarySubTab } from './components/AudioLibraryView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NavigationShell } from './components/NavigationShell';
import { OnboardingFlow } from './components/OnboardingFlow';
import { SplashIntro } from './components/SplashIntro';
import { StudioHome } from './components/StudioHome';
import { TtsWorkspace } from './components/TtsWorkspace';
import { base64ToUint8Array, buildDownloadFilename } from './lib/audioEngine';
import { blobToBase64 } from './lib/audioRecorder';
import { usePWAInstall } from './lib/usePWAInstall';

const AudioLibraryView = lazy(() =>
  import('./components/AudioLibraryView').then((m) => ({ default: m.AudioLibraryView }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);
const HelpAboutView = lazy(() =>
  import('./components/HelpAboutView').then((m) => ({ default: m.HelpAboutView }))
);
const ProjectCreateModal = lazy(() =>
  import('./components/ProjectCreateModal').then((m) => ({ default: m.ProjectCreateModal }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const VoiceLibraryView = lazy(() =>
  import('./components/VoiceLibraryView').then((m) => ({ default: m.VoiceLibraryView }))
);
const AudioLabView = lazy(() =>
  import('./components/audio-lab/AudioLabView').then((m) => ({ default: m.AudioLabView }))
);
const ScriptLibraryView = lazy(() =>
  import('./components/scripts/ScriptLibraryView').then((m) => ({ default: m.ScriptLibraryView }))
);
const VoiceLabView = lazy(() =>
  import('./components/voice-lab/VoiceLabView').then((m) => ({ default: m.VoiceLabView }))
);
import {
  DEFAULT_SETTINGS,
  deleteAudioAsset,
  deleteCustomVoice,
  deleteEnhancedAudio,
  deleteExportRecord,
  deleteProject,
  deleteScript,
  getStudioSettings,
  listAudioAssets,
  listCustomVoices,
  listEnhancedAudio,
  listExports,
  listProjects,
  listScripts,
  saveAudioAsset,
  saveCustomVoice,
  saveEnhancedAudio,
  saveExportRecord,
  saveProject,
  saveScript,
  saveStudioSettings,
} from './lib/storage';
import { useOnlineStatus } from './lib/useOnlineStatus';
import {
  DEFAULT_MODELS,
  DEFAULT_VOICES,
  VOICE_DIRECTION_PRESETS,
  type AudioAssetRecord,
  type CustomVoiceProfile,
  type EnhancedAudioRecord,
  type ExportFormatOption,
  type ExportRecord,
  type NavTab,
  type ProjectCategory,
  type ProjectRecord,
  type ScriptRecord,
  type SpeechModelInfo,
  type StudioSettings,
  type VoiceProfile,
} from './types/studio';

function createBlankProject(
  settings: StudioSettings,
  override?: Partial<ProjectRecord>
): ProjectRecord {
  const now = Date.now();
  return {
    id: `proj-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'Untitled Voice Script',
    description: '',
    category: 'General Voiceover',
    notes: '',
    status: 'active',
    isFavorite: false,
    script: '',
    voiceId: settings.defaultVoiceId || 'Kore',
    voiceDirection: VOICE_DIRECTION_PRESETS[0].instruction,
    modelId: settings.preferredModel || 'gemini-3.8-flash-lite-tts',
    createdAt: now,
    updatedAt: now,
    generationStatus: 'draft',
    chunks: [],
    audioAssetIds: [],
    ...override,
  };
}

function triggerFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const EXPORT_FORMAT_LABELS: Record<ExportFormatOption | 'wav-original', string> = {
  'wav-original': 'WAV · Original PCM',
  'wav-24k': 'WAV · 24 kHz Voice Standard',
  'wav-48k': 'WAV · 48 kHz Studio Master',
  'mp3-128': 'MP3 · 128 kbps Low-Data Mobile',
  'mp3-192': 'MP3 · 192 kbps Balanced',
  'mp3-320': 'MP3 · 320 kbps High Quality',
  'm4a-192': 'M4A · 192 kbps AAC',
};

export default function App() {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);
  const [justReconnected, setJustReconnected] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [hydrated, setHydrated] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [scripts, setScripts] = useState<ScriptRecord[]>([]);
  const [audioAssets, setAudioAssets] = useState<AudioAssetRecord[]>([]);
  const [enhancedVersions, setEnhancedVersions] = useState<EnhancedAudioRecord[]>([]);
  const [exportsList, setExportsList] = useState<ExportRecord[]>([]);
  const [customVoices, setCustomVoices] = useState<CustomVoiceProfile[]>([]);
  const [voices, setVoices] = useState<VoiceProfile[]>(DEFAULT_VOICES);
  const [models, setModels] = useState<SpeechModelInfo[]>(DEFAULT_MODELS);

  const [activeTab, setActiveTab] = useState<NavTab>('studio');
  const [studioMode, setStudioMode] = useState<'home' | 'workspace'>('home');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [selectedLibraryAudioId, setSelectedLibraryAudioId] = useState<string | null>(null);
  const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('history');
  const [audioLabImportAssetId, setAudioLabImportAssetId] = useState<string | null>(null);

  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setJustReconnected(false);
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setJustReconnected(true);
      const timer = window.setTimeout(() => setJustReconnected(false), 4500);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Global Cmd/Ctrl + K search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Load IndexedDB state & sync voice catalog from backend
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [
          loadedSettings,
          loadedProjects,
          loadedScripts,
          loadedAssets,
          loadedCustomVoices,
          loadedEnhanced,
          loadedExports,
        ] = await Promise.all([
          getStudioSettings(),
          listProjects(),
          listScripts(),
          listAudioAssets(),
          listCustomVoices(),
          listEnhancedAudio(),
          listExports(),
        ]);
        if (!active) return;

        setSettings(loadedSettings);
        setProjects(loadedProjects);
        setScripts(loadedScripts);
        setAudioAssets(loadedAssets);
        setCustomVoices(loadedCustomVoices);
        setEnhancedVersions(loadedEnhanced);
        setExportsList(loadedExports);
        setShowOnboarding(!loadedSettings.onboardingCompleted);

        if (loadedProjects.length > 0) {
          setActiveProjectId(loadedProjects[0].id);
        }
        if (loadedScripts.length > 0) {
          setActiveScriptId(loadedScripts[0].id);
        }
      } finally {
        if (active) setHydrated(true);
      }

      try {
        const res = await fetch('/api/voices');
        if (res.ok) {
          const data = (await res.json()) as {
            voices?: VoiceProfile[];
            models?: SpeechModelInfo[];
          };
          if (active && Array.isArray(data.voices) && data.voices.length > 0) {
            setVoices(data.voices);
          }
          if (active && Array.isArray(data.models) && data.models.length > 0) {
            setModels(data.models);
          }
        }
      } catch {
        // Offline or network unavailable — keep static supported metadata
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const effectiveReducedMotion = osReducedMotion || settings.reducedMotion || settings.lowDataMode;

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', effectiveReducedMotion);
  }, [effectiveReducedMotion]);

  const activeProject = useMemo(() => {
    if (activeProjectId) {
      const found = projects.find((p) => p.id === activeProjectId);
      if (found) return found;
    }
    return projects[0] ?? createBlankProject(settings);
  }, [activeProjectId, projects, settings]);

  const projectAudioAssets = useMemo(
    () =>
      audioAssets
        .filter(
          (a) =>
            a.projectId === activeProject.id ||
            (activeProject.audioAssetIds?.includes(a.id) ?? false)
        )
        .sort((a, b) => b.createdAt - a.createdAt),
    [audioAssets, activeProject]
  );

  const activeWorkspaceAudio = useMemo(() => {
    if (activeProject.audioAssetId) {
      const exact = audioAssets.find((a) => a.id === activeProject.audioAssetId);
      if (exact) return exact;
    }
    return projectAudioAssets[0] ?? null;
  }, [activeProject, audioAssets, projectAudioAssets]);

  const activeCustomVoice = useMemo(
    () => customVoices.find((cv) => cv.providerVoiceId === activeProject.voiceId) ?? null,
    [customVoices, activeProject.voiceId]
  );

  const activeVoice = useMemo(
    () => voices.find((v) => v.id === activeProject.voiceId) ?? voices[0],
    [voices, activeProject.voiceId]
  );

  const favoriteVoiceIds = settings.favoriteVoiceIds ?? [];

  const handleUpdateSettings = async (patch: Partial<StudioSettings>) => {
    const next = await saveStudioSettings(patch);
    setSettings(next);
  };

  const handleFinishOnboarding = async () => {
    await handleUpdateSettings({ onboardingCompleted: true });
    setShowOnboarding(false);
  };

  // M4 Project Handlers
  const handleCreateQuickProject = async () => {
    const created = createBlankProject(settings);
    await saveProject(created);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  const handleCreateRichProject = async (input: {
    title: string;
    category: ProjectCategory;
    description: string;
    voiceId: string;
  }) => {
    const isCustom = customVoices.some((cv) => cv.providerVoiceId === input.voiceId);
    const created = createBlankProject(settings, {
      title: input.title,
      category: input.category,
      description: input.description,
      voiceId: input.voiceId,
      modelId: isCustom ? 'gemini-3.8-flash-tts' : settings.preferredModel,
    });
    await saveProject(created);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  const handleOpenProject = (project: ProjectRecord) => {
    setActiveProjectId(project.id);
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  const handleUpdateProject = async (updated: ProjectRecord) => {
    const saved = await saveProject(updated);
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev
          .map((p) => (p.id === saved.id ? saved : p))
          .sort((a, b) => b.updatedAt - a.updatedAt);
      }
      return [saved, ...prev];
    });
    setActiveProjectId(saved.id);
  };

  const handleDuplicateProject = async (project: ProjectRecord) => {
    const now = Date.now();
    const copy = createBlankProject(settings, {
      title: `${project.title} (Copy)`,
      description: project.description,
      category: project.category,
      notes: project.notes,
      script: project.script,
      scriptId: project.scriptId,
      voiceId: project.voiceId,
      voiceDirection: project.voiceDirection,
      modelId: project.modelId,
      status: 'active',
      isFavorite: false,
      generationStatus: 'draft',
      chunks: [],
      audioAssetId: undefined,
      audioAssetIds: [],
      createdAt: now,
      updatedAt: now,
    });
    await saveProject(copy);
    setProjects((prev) => [copy, ...prev]);
    setActiveProjectId(copy.id);
  };

  const handleToggleFavoriteProject = async (project: ProjectRecord) => {
    await handleUpdateProject({
      ...project,
      isFavorite: !project.isFavorite,
      updatedAt: Date.now(),
    });
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteProject(projectId);
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== projectId);
      if (activeProjectId === projectId) {
        setActiveProjectId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  // M4 Script Library Handlers
  const handleSaveScript = async (script: ScriptRecord) => {
    const saved = await saveScript(script);
    setScripts((prev) => {
      const exists = prev.some((s) => s.id === saved.id);
      if (exists) {
        return prev
          .map((s) => (s.id === saved.id ? saved : s))
          .sort((a, b) => b.updatedAt - a.updatedAt);
      }
      return [saved, ...prev];
    });
  };

  const handleDeleteScript = async (id: string) => {
    await deleteScript(id);
    setScripts((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeScriptId === id) {
        setActiveScriptId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleSendScriptToProject = async (script: ScriptRecord, targetProjectId: string) => {
    const target = projects.find((p) => p.id === targetProjectId);
    if (!target) return;
    const updatedProj: ProjectRecord = {
      ...target,
      script: script.content,
      scriptId: script.id,
      chunks: [],
      generationStatus: 'draft',
      updatedAt: Date.now(),
    };
    await handleUpdateProject(updatedProj);
    await handleSaveScript({ ...script, projectId: target.id, updatedAt: Date.now() });
    setActiveProjectId(updatedProj.id);
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  const handleCreateProjectFromScript = async (script: ScriptRecord) => {
    const created = createBlankProject(settings, {
      title: script.title || 'Script Narration',
      category: (script.category as ProjectCategory) || 'General Voiceover',
      script: script.content,
      scriptId: script.id,
    });
    await saveProject(created);
    setProjects((prev) => [created, ...prev]);
    await handleSaveScript({ ...script, projectId: created.id, updatedAt: Date.now() });
    setActiveProjectId(created.id);
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  // Audio Take & Generation History Handlers
  const handleSaveAudioAsset = async (asset: AudioAssetRecord) => {
    await saveAudioAsset(asset);
    setAudioAssets((prev) => [asset, ...prev.filter((a) => a.id !== asset.id)]);
    setSelectedLibraryAudioId(asset.id);
  };

  const handleUpdateAudioAsset = async (asset: AudioAssetRecord) => {
    await saveAudioAsset(asset);
    setAudioAssets((prev) => prev.map((a) => (a.id === asset.id ? asset : a)));
  };

  const handleDeleteAudioAsset = async (assetId: string) => {
    await deleteAudioAsset(assetId);
    setAudioAssets((prev) => prev.filter((a) => a.id !== assetId));
    if (selectedLibraryAudioId === assetId) {
      setSelectedLibraryAudioId(null);
    }
  };

  const handlePlayAudioInLibrary = (asset: AudioAssetRecord) => {
    setSelectedLibraryAudioId(asset.id);
    setLibrarySubTab('history');
    setActiveTab('library');
  };

  const handleRegenerateFromAudioAsset = async (asset: AudioAssetRecord) => {
    const existing = projects.find((p) => p.id === asset.projectId);
    if (existing) {
      const updated: ProjectRecord = {
        ...existing,
        script: asset.scriptSnapshot ?? existing.script,
        voiceId: asset.voiceId || existing.voiceId,
        voiceDirection: asset.voiceDirection ?? existing.voiceDirection,
        modelId: asset.modelId || existing.modelId,
        chunks: [],
        updatedAt: Date.now(),
      };
      await handleUpdateProject(updated);
      setActiveProjectId(updated.id);
    } else {
      const created = createBlankProject(settings, {
        title: asset.title,
        script: asset.scriptSnapshot ?? '',
        voiceId: asset.voiceId || settings.defaultVoiceId,
        voiceDirection: asset.voiceDirection ?? VOICE_DIRECTION_PRESETS[0].instruction,
        modelId: asset.modelId || settings.preferredModel,
      });
      await saveProject(created);
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
    }
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  // Voice & Favorite Handlers
  const handleToggleFavoriteVoice = async (voiceId: string) => {
    const current = settings.favoriteVoiceIds ?? [];
    const next = current.includes(voiceId)
      ? current.filter((id) => id !== voiceId)
      : [...current, voiceId];
    await handleUpdateSettings({ favoriteVoiceIds: next });
  };

  const handleSelectVoiceFromLibrary = async (voiceId: string, isCustom = false) => {
    await handleUpdateSettings({ defaultVoiceId: voiceId });
    const nextModel = isCustom ? ('gemini-3.8-flash-tts' as const) : activeProject.modelId;
    if (projects.some((p) => p.id === activeProject.id)) {
      await handleUpdateProject({
        ...activeProject,
        voiceId,
        modelId: nextModel,
        updatedAt: Date.now(),
      });
    } else {
      const created = { ...activeProject, voiceId, modelId: nextModel };
      await handleUpdateProject(created);
    }
  };

  const handleUpdateDirectionFromLibrary = async (voiceDirection: string) => {
    if (projects.some((p) => p.id === activeProject.id)) {
      await handleUpdateProject({
        ...activeProject,
        voiceDirection,
        updatedAt: Date.now(),
      });
    }
  };

  // M2 Custom Voice Lifecycle Handlers
  const handleVoiceCreated = async (voice: CustomVoiceProfile) => {
    await saveCustomVoice(voice);
    setCustomVoices((prev) => [voice, ...prev.filter((v) => v.id !== voice.id)]);
  };

  const handleUpdateCustomVoice = async (voice: CustomVoiceProfile) => {
    await saveCustomVoice(voice);
    setCustomVoices((prev) => prev.map((v) => (v.id === voice.id ? voice : v)));
  };

  const handleDeleteCustomVoice = async (voiceId: string, deleteFromProvider: boolean) => {
    const target = customVoices.find((v) => v.id === voiceId);
    if (!target) return;

    if (deleteFromProvider) {
      const res = await fetch(`/api/voices/custom/${encodeURIComponent(target.providerVoiceId)}`, {
        method: 'DELETE',
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || `Provider voice deletion failed (HTTP ${res.status}).`);
      }
    }

    await deleteCustomVoice(voiceId);
    setCustomVoices((prev) => prev.filter((v) => v.id !== voiceId));
  };

  const handleSyncProviderVoices = async (): Promise<{ syncedCount: number; message: string }> => {
    const res = await fetch('/api/voices/custom');
    const payload = (await res.json().catch(() => ({}))) as {
      voices?: Array<{
        id: string;
        displayName: string;
        type: string;
        description?: string;
        accent?: string;
        gender?: string;
        persona?: string;
        pitch?: string;
        model?: string;
        expireTime?: string;
      }>;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(payload.error || `Unable to sync Google custom voices (HTTP ${res.status}).`);
    }

    const remoteVoices = payload.voices ?? [];
    const remoteIds = new Set(remoteVoices.map((rv) => rv.id));
    let importedCount = 0;

    const updatedLocal = customVoices.map((local) => {
      if (local.providerVoiceId.startsWith('voice_') && !remoteIds.has(local.providerVoiceId)) {
        return { ...local, status: 'expired' as const };
      }
      return { ...local, status: 'active' as const };
    });

    const additions: CustomVoiceProfile[] = [];
    for (const rv of remoteVoices) {
      const exists = updatedLocal.some((local) => local.providerVoiceId === rv.id);
      if (!exists) {
        importedCount++;
        additions.push({
          id: `cv-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          displayName: rv.displayName || rv.id,
          voiceType: rv.type === 'replicated' ? 'replicated' : 'prompted',
          description: rv.description || 'Synced from Google Voices API storage.',
          provider: 'google-gemini-voices',
          providerVoiceId: rv.id,
          modelId: rv.model || 'gemini-3.8-flash-tts',
          createdAt: Date.now(),
          expireTime: rv.expireTime,
          status: 'active',
          accent: rv.accent,
          gender: rv.gender,
          persona: rv.persona,
          pitch:
            rv.pitch === 'low' || rv.pitch === 'medium' || rv.pitch === 'high'
              ? rv.pitch
              : undefined,
        });
      }
    }

    const merged = [...additions, ...updatedLocal];
    for (const item of merged) {
      await saveCustomVoice(item);
    }
    setCustomVoices(merged);

    return {
      syncedCount: remoteVoices.length,
      message:
        remoteVoices.length === 0
          ? 'Sync complete: 0 stored custom voices found on Google for this key.'
          : `Sync complete: ${remoteVoices.length} stored custom voices verified (${importedCount} imported).`,
    };
  };

  const handleUseCustomVoiceInStudio = async (providerVoiceId: string) => {
    const nextModel = 'gemini-3.8-flash-tts' as const;
    if (projects.some((p) => p.id === activeProject.id)) {
      await handleUpdateProject({
        ...activeProject,
        voiceId: providerVoiceId,
        modelId: nextModel,
        updatedAt: Date.now(),
      });
    } else {
      await handleUpdateProject({
        ...activeProject,
        voiceId: providerVoiceId,
        modelId: nextModel,
      });
    }
    setStudioMode('workspace');
    setActiveTab('studio');
  };

  const handleCustomVoiceUsed = async (providerVoiceId: string) => {
    const target = customVoices.find((v) => v.providerVoiceId === providerVoiceId);
    if (!target) return;
    await handleUpdateCustomVoice({
      ...target,
      lastUsedAt: Date.now(),
    });
  };

  // M3 Audio Lab Handlers
  const handleSaveEnhancedVersion = async (record: EnhancedAudioRecord) => {
    await saveEnhancedAudio(record);
    setEnhancedVersions((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
  };

  const handleDeleteEnhancedVersion = async (id: string) => {
    await deleteEnhancedAudio(id);
    setEnhancedVersions((prev) => prev.filter((r) => r.id !== id));
  };

  const handleEnhanceAudioAsset = (assetId: string) => {
    setAudioLabImportAssetId(assetId);
    setActiveTab('audio-lab');
  };

  // M4 Export Manager Handlers
  const handleRegisterExport = async (record: ExportRecord) => {
    const saved = await saveExportRecord(record);
    setExportsList((prev) => [saved, ...prev.filter((e) => e.id !== saved.id)]);
  };

  const handleUpdateExport = async (record: ExportRecord) => {
    const saved = await saveExportRecord(record);
    setExportsList((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
  };

  const handleDeleteExport = async (id: string) => {
    await deleteExportRecord(id);
    setExportsList((prev) => prev.filter((e) => e.id !== id));
  };

  const encodeTrackOnServer = async (
    sourceBlob: Blob,
    formatOption: ExportFormatOption
  ): Promise<{ blob: Blob; mimeType: string; ext: string }> => {
    const audioBase64 = await blobToBase64(sourceBlob);
    const res = await fetch('/api/audio/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, format: formatOption }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      audioBase64?: string;
      mimeType?: string;
      extension?: string;
      error?: string;
    };
    if (!res.ok || !payload.audioBase64 || !payload.extension) {
      throw new Error(payload.error || `Export failed (HTTP ${res.status}).`);
    }
    const bytes = base64ToUint8Array(payload.audioBase64);
    const mimeType = payload.mimeType || 'audio/wav';
    return {
      blob: new Blob([bytes.buffer as ArrayBuffer], { type: mimeType }),
      mimeType,
      ext: payload.extension,
    };
  };

  const handleCreateExport = async (params: {
    sourceType: 'original' | 'enhanced';
    assetId: string;
    format: ExportFormatOption | 'wav-original';
    title: string;
    projectId?: string;
  }): Promise<ExportRecord> => {
    const original =
      params.sourceType === 'original'
        ? audioAssets.find((a) => a.id === params.assetId)
        : undefined;
    const enhanced =
      params.sourceType === 'enhanced'
        ? enhancedVersions.find((e) => e.id === params.assetId)
        : undefined;

    const sourceBlob = enhanced?.blob ?? original?.blob;
    const durationSec = enhanced?.durationSec ?? original?.durationSec ?? 0;
    if (!sourceBlob) {
      throw new Error('Source audio track was not found on this device.');
    }

    let finalBlob = sourceBlob;
    let mimeType = 'audio/wav';
    let ext = 'wav';

    if (params.format !== 'wav-original') {
      if (params.format === 'wav-24k' && (enhanced?.sampleRateHz ?? original?.sampleRateHz) === 24000) {
        ext = 'wav';
        mimeType = 'audio/wav';
      } else {
        const encoded = await encodeTrackOnServer(sourceBlob, params.format);
        finalBlob = encoded.blob;
        mimeType = encoded.mimeType;
        ext = encoded.ext;
      }
    }

    const fmtUpper: 'WAV' | 'MP3' | 'M4A' =
      ext === 'mp3' ? 'MP3' : ext === 'm4a' ? 'M4A' : 'WAV';
    const fileName = buildDownloadFilename(params.title || 'tell-talk-audio', ext);

    const record: ExportRecord = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName,
      title: params.title,
      format: fmtUpper,
      formatOption: params.format,
      formatLabel: EXPORT_FORMAT_LABELS[params.format] ?? fmtUpper,
      mimeType,
      byteSize: finalBlob.size,
      durationSec,
      projectId: params.projectId ?? enhanced?.sourceProjectId ?? original?.projectId,
      sourceAssetId: original?.id ?? enhanced?.sourceAssetId,
      enhancedAssetId: enhanced?.id,
      isEnhanced: params.sourceType === 'enhanced',
      blob: fmtUpper === 'WAV' ? undefined : finalBlob,
      createdAt: Date.now(),
    };

    const saved = await saveExportRecord(record);
    setExportsList((prev) => [saved, ...prev]);
    // Return with resolved blob in memory so immediate download works cleanly
    return { ...saved, blob: finalBlob };
  };

  const resolveExportBlob = async (exp: ExportRecord): Promise<Blob> => {
    if (exp.blob) return exp.blob;

    const enhanced = exp.enhancedAssetId
      ? enhancedVersions.find((e) => e.id === exp.enhancedAssetId)
      : undefined;
    const original = exp.sourceAssetId
      ? audioAssets.find((a) => a.id === exp.sourceAssetId)
      : undefined;

    const baseBlob = enhanced?.blob ?? original?.blob;
    if (!baseBlob) {
      throw new Error('The linked source audio for this export has been deleted from device storage.');
    }

    if (
      exp.format === 'WAV' &&
      (exp.formatOption === 'wav-original' || exp.formatOption === 'wav-24k')
    ) {
      return baseBlob;
    }

    if (exp.formatOption !== 'wav-original') {
      const encoded = await encodeTrackOnServer(baseBlob, exp.formatOption);
      return encoded.blob;
    }
    return baseBlob;
  };

  const handleDownloadExport = async (exp: ExportRecord) => {
    const blob = await resolveExportBlob(exp);
    const fname =
      exp.fileName || buildDownloadFilename(exp.title, exp.format.toLowerCase());
    triggerFileDownload(blob, fname);
  };

  const handleShareExport = async (exp: ExportRecord): Promise<string | null> => {
    const blob = await resolveExportBlob(exp);
    const fname =
      exp.fileName || buildDownloadFilename(exp.title, exp.format.toLowerCase());
    const file = new File([blob], fname, { type: exp.mimeType || blob.type || 'audio/wav' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: exp.title,
          text: `${exp.title} · Produced with TELL TALK`,
          files: [file],
        });
        return `Shared ${fname}`;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return null;
        }
      }
    }

    triggerFileDownload(blob, fname);
    return `Downloaded ${fname} for sharing (native file share sheet unavailable in this browser).`;
  };

  const handleResolveExportPlayerAsset = async (
    exp: ExportRecord
  ): Promise<AudioAssetRecord | null> => {
    const blob = await resolveExportBlob(exp);
    return {
      id: exp.id,
      projectId: exp.projectId || '',
      title: exp.fileName || exp.title,
      voiceId: `${exp.format} · ${exp.isEnhanced ? 'Enhanced Master' : 'Original TTS'}`,
      modelId: 'gemini-3.8-flash-tts',
      durationSec: exp.durationSec,
      format: 'WAV',
      mimeType: exp.mimeType || 'audio/wav',
      sampleRateHz: 24000,
      byteSize: blob.size,
      blob,
      peaks: Array.from({ length: 40 }, () => 0.35),
      createdAt: exp.createdAt,
    };
  };

  return (
    <>
      {showSplash && (
        <SplashIntro
          reducedMotion={effectiveReducedMotion}
          onComplete={() => setShowSplash(false)}
        />
      )}

      {hydrated && showOnboarding && !showSplash && (
        <OnboardingFlow
          reducedMotion={effectiveReducedMotion}
          onFinish={() => void handleFinishOnboarding()}
        />
      )}

      {showCreateProjectModal && (
        <Suspense fallback={null}>
          <ProjectCreateModal
            isOpen={showCreateProjectModal}
            defaultVoiceId={settings.defaultVoiceId}
            presetVoices={voices}
            customVoices={customVoices}
            onClose={() => setShowCreateProjectModal(false)}
            onCreate={handleCreateRichProject}
          />
        </Suspense>
      )}

      {showGlobalSearch && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            isOpen={showGlobalSearch}
            projects={projects}
            scripts={scripts}
            audioAssets={audioAssets}
            enhancedVersions={enhancedVersions}
            presetVoices={voices}
            customVoices={customVoices}
            exportsList={exportsList}
            onClose={() => setShowGlobalSearch(false)}
            onOpenProject={handleOpenProject}
            onOpenScript={(scr) => {
              setActiveScriptId(scr.id);
              setActiveTab('scripts');
            }}
            onPlayAudioAsset={handlePlayAudioInLibrary}
            onSelectVoice={(vId, isCustom) => {
              void handleSelectVoiceFromLibrary(vId, isCustom);
              setActiveTab('voices');
            }}
            onOpenExportsTab={() => {
              setLibrarySubTab('exports');
              setActiveTab('library');
            }}
          />
        </Suspense>
      )}

      <NavigationShell
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenSearch={() => setShowGlobalSearch(true)}
        isOnline={isOnline}
        justReconnected={justReconnected}
        lowDataMode={settings.lowDataMode}
      >
        <ErrorBoundary
          onResetWorkspace={() => {
            setStudioMode('home');
            setActiveTab('studio');
          }}
        >
          <Suspense
            fallback={
              <div className="flex min-h-[260px] items-center justify-center rounded-2xl bg-[#11111B] border border-white/[0.08] p-8">
                <div className="flex items-center gap-2.5 text-xs text-[#9292A6]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#A78BFA]" />
                  <span>Loading studio module...</span>
                </div>
              </div>
            }
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeTab}-${activeTab === 'studio' ? studioMode : 'main'}`}
                initial={effectiveReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={effectiveReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
            {activeTab === 'studio' && studioMode === 'home' && (
              <StudioHome
                creatorName={settings.creatorName}
                projects={projects}
                scripts={scripts}
                audioAssets={audioAssets}
                enhancedVersions={enhancedVersions}
                presetVoices={voices}
                customVoices={customVoices}
                favoriteVoiceIds={favoriteVoiceIds}
                activeVoice={activeVoice}
                activeCustomVoice={activeCustomVoice}
                lowDataMode={settings.lowDataMode}
                onCreateProjectModal={() => setShowCreateProjectModal(true)}
                onQuickStartTts={() => void handleCreateQuickProject()}
                onOpenAudioLab={() => setActiveTab('audio-lab')}
                onOpenProject={handleOpenProject}
                onOpenScript={(scr) => {
                  setActiveScriptId(scr.id);
                  setActiveTab('scripts');
                }}
                onOpenScripts={() => setActiveTab('scripts')}
                onOpenVoices={() => setActiveTab('voices')}
                onOpenVoiceLab={() => setActiveTab('voice-lab')}
                onPlayAudioAsset={handlePlayAudioInLibrary}
                onEnhanceAudioAsset={handleEnhanceAudioAsset}
                onOpenLibrary={() => setActiveTab('library')}
                onOpenProjects={() => setActiveTab('projects')}
                onToggleFavoriteProject={handleToggleFavoriteProject}
              />
            )}

            {activeTab === 'studio' && studioMode === 'workspace' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setStudioMode('home')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Studio Home</span>
                </button>

                <TtsWorkspace
                  project={activeProject}
                  scripts={scripts}
                  voices={voices}
                  customVoices={customVoices}
                  favoriteVoiceIds={favoriteVoiceIds}
                  models={models}
                  activeAudioAsset={activeWorkspaceAudio}
                  projectAudioAssets={projectAudioAssets}
                  enhancedVersions={enhancedVersions}
                  exportsList={exportsList}
                  lowDataMode={settings.lowDataMode}
                  reducedMotion={effectiveReducedMotion}
                  isOnline={isOnline}
                  onUpdateProject={handleUpdateProject}
                  onSaveAudioAsset={handleSaveAudioAsset}
                  onSelectAudioAsset={(assetId) => {
                    void handleUpdateProject({
                      ...activeProject,
                      audioAssetId: assetId,
                      updatedAt: Date.now(),
                    });
                  }}
                  onSaveScriptToLibrary={handleSaveScript}
                  onToggleFavoriteProject={handleToggleFavoriteProject}
                  onToggleFavoriteVoice={handleToggleFavoriteVoice}
                  onCreateNewProject={() => setShowCreateProjectModal(true)}
                  onOpenVoiceLibrary={() => setActiveTab('voices')}
                  onOpenVoiceLab={() => setActiveTab('voice-lab')}
                  onEnhanceAudioAsset={handleEnhanceAudioAsset}
                  onExportAudio={handleCreateExport}
                  onDownloadExport={handleDownloadExport}
                  onCustomVoiceUsed={(id) => void handleCustomVoiceUsed(id)}
                />
              </div>
            )}

            {activeTab === 'projects' && (
              <ProjectsView
                projects={projects}
                audioAssets={audioAssets}
                enhancedVersions={enhancedVersions}
                activeProjectId={activeProject.id}
                onOpenCreateModal={() => setShowCreateProjectModal(true)}
                onOpenProject={handleOpenProject}
                onUpdateProject={handleUpdateProject}
                onDuplicateProject={handleDuplicateProject}
                onDeleteProject={handleDeleteProject}
                onPlayAudioAsset={handlePlayAudioInLibrary}
                onEnhanceAudioAsset={handleEnhanceAudioAsset}
              />
            )}

            {activeTab === 'scripts' && (
              <ScriptLibraryView
                scripts={scripts}
                projects={projects}
                activeScriptId={activeScriptId}
                onSelectScript={setActiveScriptId}
                onSaveScript={handleSaveScript}
                onDeleteScript={handleDeleteScript}
                onSendScriptToProject={handleSendScriptToProject}
                onCreateProjectFromScript={handleCreateProjectFromScript}
              />
            )}

            {activeTab === 'voice-lab' && (
              <VoiceLabView
                presetVoices={voices}
                customVoices={customVoices}
                projects={projects}
                favoriteVoiceIds={favoriteVoiceIds}
                lowDataMode={settings.lowDataMode}
                reducedMotion={effectiveReducedMotion}
                isOnline={isOnline}
                onVoiceCreated={handleVoiceCreated}
                onUpdateCustomVoice={handleUpdateCustomVoice}
                onDeleteCustomVoice={handleDeleteCustomVoice}
                onSyncProviderVoices={handleSyncProviderVoices}
                onUseVoiceInStudio={(id) => void handleUseCustomVoiceInStudio(id)}
                onToggleFavoriteVoice={handleToggleFavoriteVoice}
                onOpenProject={handleOpenProject}
                onOpenPresetVoices={() => setActiveTab('voices')}
              />
            )}

            {activeTab === 'audio-lab' && (
              <AudioLabView
                projects={projects}
                audioAssets={audioAssets}
                enhancedVersions={enhancedVersions}
                initialImportAssetId={audioLabImportAssetId}
                lowDataMode={settings.lowDataMode}
                reducedMotion={effectiveReducedMotion}
                isOnline={isOnline}
                onSaveEnhancedVersion={handleSaveEnhancedVersion}
                onDeleteEnhancedVersion={handleDeleteEnhancedVersion}
                onRegisterExport={handleRegisterExport}
                onBackToProject={(projId) => {
                  const found = projects.find((p) => p.id === projId);
                  if (found) handleOpenProject(found);
                }}
                onClearInitialImport={() => setAudioLabImportAssetId(null)}
              />
            )}

            {activeTab === 'voices' && (
              <VoiceLibraryView
                voices={voices}
                customVoices={customVoices}
                projects={projects}
                favoriteVoiceIds={favoriteVoiceIds}
                selectedVoiceId={activeProject.voiceId}
                activeDirection={activeProject.voiceDirection}
                preferredModel={settings.preferredModel}
                lowDataMode={settings.lowDataMode}
                isOnline={isOnline}
                onSelectVoice={(id) => {
                  const isCustom = customVoices.some((cv) => cv.providerVoiceId === id);
                  void handleSelectVoiceFromLibrary(id, isCustom);
                }}
                onToggleFavoriteVoice={handleToggleFavoriteVoice}
                onUpdateCustomVoice={handleUpdateCustomVoice}
                onUpdateDirection={(dir) => void handleUpdateDirectionFromLibrary(dir)}
                onUseInStudio={() => {
                  setStudioMode('workspace');
                  setActiveTab('studio');
                }}
                onOpenProject={handleOpenProject}
                onOpenVoiceLab={() => setActiveTab('voice-lab')}
              />
            )}

            {activeTab === 'library' && (
              <AudioLibraryView
                projects={projects}
                scripts={scripts}
                presetVoices={voices}
                customVoices={customVoices}
                favoriteVoiceIds={favoriteVoiceIds}
                assets={audioAssets}
                enhancedVersions={enhancedVersions}
                exportsList={exportsList}
                activeAssetId={selectedLibraryAudioId}
                subTab={librarySubTab}
                onChangeSubTab={setLibrarySubTab}
                lowDataMode={settings.lowDataMode}
                reducedMotion={effectiveReducedMotion}
                isOnline={isOnline}
                onSelectAsset={(asset) => setSelectedLibraryAudioId(asset.id)}
                onUpdateAsset={handleUpdateAudioAsset}
                onDeleteAsset={handleDeleteAudioAsset}
                onEnhanceAudioAsset={handleEnhanceAudioAsset}
                onRegenerateFromAsset={handleRegenerateFromAudioAsset}
                onUpdateEnhancedVersion={handleSaveEnhancedVersion}
                onDeleteEnhancedVersion={handleDeleteEnhancedVersion}
                onCreateExport={handleCreateExport}
                onUpdateExport={handleUpdateExport}
                onDeleteExport={handleDeleteExport}
                onDownloadExport={handleDownloadExport}
                onShareExport={handleShareExport}
                onResolveExportPlayerAsset={handleResolveExportPlayerAsset}
                onOpenProject={handleOpenProject}
                onOpenScript={(scr) => {
                  setActiveScriptId(scr.id);
                  setActiveTab('scripts');
                }}
                onToggleFavoriteProject={handleToggleFavoriteProject}
                onSaveScript={handleSaveScript}
                onToggleFavoriteVoice={handleToggleFavoriteVoice}
                onSelectVoice={(id, isCustom) => {
                  void handleSelectVoiceFromLibrary(id, isCustom);
                  setActiveTab('voices');
                }}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                models={models}
                projects={projects}
                scripts={scripts}
                audioAssets={audioAssets}
                enhancedVersions={enhancedVersions}
                exportsList={exportsList}
                customVoices={customVoices}
                isOnline={isOnline}
                onUpdateSettings={handleUpdateSettings}
                onReplayOnboarding={() => setShowOnboarding(true)}
                onOpenHelp={() => setActiveTab('help')}
              />
            )}

            {activeTab === 'help' && (
              <HelpAboutView
                isInstalled={isInstalled}
                isInstallable={isInstallable}
                isIOS={isIOS}
                isOnline={isOnline}
                onInstallApp={install}
                onOpenSettings={() => setActiveTab('settings')}
                onBackToStudio={() => setActiveTab('studio')}
              />
            )}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </ErrorBoundary>
      </NavigationShell>
    </>
  );
}
