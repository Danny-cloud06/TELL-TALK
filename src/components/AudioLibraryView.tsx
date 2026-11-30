import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Edit3,
  FileAudio,
  FileText,
  FolderKanban,
  Loader2,
  Mic2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import { buildDownloadFilename, formatBytes } from '../lib/audioEngine';
import { formatDuration } from '../lib/textSegmentation';
import type {
  AudioAssetRecord,
  CustomVoiceProfile,
  EnhancedAudioRecord,
  ExportFormatOption,
  ExportRecord,
  ProjectRecord,
  ScriptRecord,
  VoiceProfile,
} from '../types/studio';
import { AudioPlayer } from './AudioPlayer';

export type LibrarySubTab = 'history' | 'enhanced' | 'exports' | 'favorites';

interface AudioLibraryViewProps {
  projects: ProjectRecord[];
  scripts: ScriptRecord[];
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  favoriteVoiceIds: string[];
  assets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  exportsList: ExportRecord[];
  activeAssetId: string | null;
  subTab: LibrarySubTab;
  onChangeSubTab: (tab: LibrarySubTab) => void;
  lowDataMode?: boolean;
  reducedMotion: boolean;
  isOnline: boolean;
  onSelectAsset: (asset: AudioAssetRecord) => void;
  onUpdateAsset: (asset: AudioAssetRecord) => Promise<void>;
  onDeleteAsset: (assetId: string) => Promise<void>;
  onEnhanceAudioAsset: (assetId: string) => void;
  onRegenerateFromAsset: (asset: AudioAssetRecord) => Promise<void>;
  onUpdateEnhancedVersion: (record: EnhancedAudioRecord) => Promise<void>;
  onDeleteEnhancedVersion: (id: string) => Promise<void>;
  onCreateExport: (params: {
    sourceType: 'original' | 'enhanced';
    assetId: string;
    format: ExportFormatOption | 'wav-original';
    title: string;
    projectId?: string;
  }) => Promise<ExportRecord>;
  onUpdateExport: (record: ExportRecord) => Promise<void>;
  onDeleteExport: (id: string) => Promise<void>;
  onDownloadExport: (exp: ExportRecord) => Promise<void>;
  onShareExport: (exp: ExportRecord) => Promise<string | null>;
  onResolveExportPlayerAsset: (exp: ExportRecord) => Promise<AudioAssetRecord | null>;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenScript: (script: ScriptRecord) => void;
  onToggleFavoriteProject: (project: ProjectRecord) => Promise<void>;
  onSaveScript: (script: ScriptRecord) => Promise<void>;
  onToggleFavoriteVoice: (voiceId: string) => Promise<void>;
  onSelectVoice: (voiceId: string, isCustom: boolean) => void;
}

const EXPORT_FORMAT_CHOICES: Array<{ id: ExportFormatOption | 'wav-original'; label: string }> = [
  { id: 'wav-original', label: 'WAV · Original PCM' },
  { id: 'wav-48k', label: 'WAV · 48 kHz Studio Master' },
  { id: 'mp3-192', label: 'MP3 · 192 kbps Balanced' },
  { id: 'mp3-320', label: 'MP3 · 320 kbps High Quality' },
  { id: 'mp3-128', label: 'MP3 · 128 kbps Low-Data' },
  { id: 'm4a-192', label: 'M4A · 192 kbps AAC' },
];

type DeleteModalTarget =
  | { kind: 'asset'; item: AudioAssetRecord }
  | { kind: 'enhanced'; item: EnhancedAudioRecord }
  | { kind: 'export'; item: ExportRecord };

export const AudioLibraryView: React.FC<AudioLibraryViewProps> = ({
  projects,
  scripts,
  presetVoices,
  customVoices,
  favoriteVoiceIds,
  assets,
  enhancedVersions,
  exportsList,
  activeAssetId,
  subTab,
  onChangeSubTab,
  lowDataMode = false,
  reducedMotion,
  isOnline,
  onSelectAsset,
  onUpdateAsset,
  onDeleteAsset,
  onEnhanceAudioAsset,
  onRegenerateFromAsset,
  onUpdateEnhancedVersion,
  onDeleteEnhancedVersion,
  onCreateExport,
  onUpdateExport,
  onDeleteExport,
  onDownloadExport,
  onShareExport,
  onResolveExportPlayerAsset,
  onOpenProject,
  onOpenScript,
  onToggleFavoriteProject,
  onSaveScript,
  onToggleFavoriteVoice,
  onSelectVoice,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [playerOverride, setPlayerOverride] = useState<AudioAssetRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DeleteModalTarget | null>(null);

  // Inline rename states
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Export creator state
  const [exportSourceKey, setExportSourceKey] = useState('');
  const [exportFormat, setExportFormat] = useState<ExportFormatOption | 'wav-original'>('mp3-192');
  const [creatingExport, setCreatingExport] = useState(false);
  const [busyRowActionKey, setBusyRowActionKey] = useState<string | null>(null);
  const [lowDataExportPrompt, setLowDataExportPrompt] = useState<{
    label: string;
    estimatedBytes: number;
    run: () => Promise<void>;
  } | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const activeAsset = assets.find((a) => a.id === activeAssetId) ?? assets[0] ?? null;
  const activePlayerAsset = playerOverride ?? activeAsset;

  const q = searchQuery.trim().toLowerCase();

  const filteredAssets = useMemo(() => {
    if (!q) return assets;
    return assets.filter((a) => {
      const proj = projects.find((p) => p.id === a.projectId);
      return `${a.title} ${a.voiceName || a.voiceId} ${proj?.title || ''} ${a.scriptSnapshot || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [assets, projects, q]);

  const filteredEnhanced = useMemo(() => {
    if (!q) return enhancedVersions;
    return enhancedVersions.filter((ev) =>
      `${ev.title} ${ev.sourceLabel} ${ev.appliedStages.join(' ')}`.toLowerCase().includes(q)
    );
  }, [enhancedVersions, q]);

  const filteredExports = useMemo(() => {
    if (!q) return exportsList;
    return exportsList.filter((exp) => {
      const proj = projects.find((p) => p.id === exp.projectId);
      return `${exp.fileName} ${exp.title} ${exp.format} ${proj?.title || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [exportsList, projects, q]);

  const favoriteProjects = useMemo(() => projects.filter((p) => p.isFavorite), [projects]);
  const favoriteScripts = useMemo(() => scripts.filter((s) => s.isFavorite), [scripts]);
  const favoriteAssets = useMemo(() => assets.filter((a) => a.isFavorite), [assets]);
  const favoriteEnhanced = useMemo(
    () => enhancedVersions.filter((e) => e.isFavorite),
    [enhancedVersions]
  );
  const favoriteExports = useMemo(() => exportsList.filter((e) => e.isFavorite), [exportsList]);
  const favoritePresetVoices = useMemo(
    () => presetVoices.filter((v) => favoriteVoiceIds.includes(v.id)),
    [presetVoices, favoriteVoiceIds]
  );
  const favoriteCustomVoices = useMemo(
    () => customVoices.filter((cv) => favoriteVoiceIds.includes(cv.providerVoiceId)),
    [customVoices, favoriteVoiceIds]
  );

  const totalFavorites =
    favoriteProjects.length +
    favoriteScripts.length +
    favoriteAssets.length +
    favoriteEnhanced.length +
    favoriteExports.length +
    favoritePresetVoices.length +
    favoriteCustomVoices.length;

  const selectableExportSources = useMemo(() => {
    const items: Array<{
      key: string;
      label: string;
      sourceType: 'original' | 'enhanced';
      id: string;
      title: string;
      projectId?: string;
      byteSize: number;
      durationSec: number;
    }> = [];
    for (const ev of enhancedVersions) {
      items.push({
        key: `enhanced:${ev.id}`,
        label: `Enhanced · ${ev.title} (${formatDuration(ev.durationSec)} · ${formatBytes(ev.byteSize)})`,
        sourceType: 'enhanced',
        id: ev.id,
        title: ev.title,
        projectId: ev.sourceProjectId,
        byteSize: ev.byteSize,
        durationSec: ev.durationSec,
      });
    }
    for (const a of assets) {
      items.push({
        key: `original:${a.id}`,
        label: `Original · ${a.title} (${formatDuration(a.durationSec)} · ${formatBytes(a.byteSize)})`,
        sourceType: 'original',
        id: a.id,
        title: a.title,
        projectId: a.projectId,
        byteSize: a.byteSize,
        durationSec: a.durationSec,
      });
    }
    return items;
  }, [enhancedVersions, assets]);

  const resolvedExportSourceKey =
    exportSourceKey && selectableExportSources.some((s) => s.key === exportSourceKey)
      ? exportSourceKey
      : selectableExportSources[0]?.key ?? '';

  const loadEnhancedIntoPlayer = (ev: EnhancedAudioRecord) => {
    setPlayerOverride({
      id: ev.id,
      projectId: ev.sourceProjectId || '',
      title: ev.title,
      voiceId: `Enhanced · ${ev.appliedStages.slice(0, 2).join(', ') || 'Mastered'}`,
      modelId: 'gemini-3.8-flash-tts',
      durationSec: ev.durationSec,
      format: 'WAV',
      mimeType: 'audio/wav',
      sampleRateHz: ev.sampleRateHz,
      byteSize: ev.byteSize,
      blob: ev.blob,
      peaks: ev.peaks,
      createdAt: ev.createdAt,
    });
  };

  const resolvedExportSource = selectableExportSources.find(
    (s) => s.key === resolvedExportSourceKey
  );

  const estimateExportBytes = (
    durationSec: number,
    sourceBytes: number,
    fmt: ExportFormatOption | 'wav-original'
  ): number => {
    const secs = Math.max(durationSec, 1);
    switch (fmt) {
      case 'wav-48k':
        return Math.round(secs * 48000 * 2);
      case 'wav-24k':
        return Math.round(secs * 24000 * 2);
      case 'mp3-128':
        return Math.round((secs * 128_000) / 8);
      case 'mp3-192':
      case 'm4a-192':
        return Math.round((secs * 192_000) / 8);
      case 'mp3-320':
        return Math.round((secs * 320_000) / 8);
      case 'wav-original':
      default:
        return sourceBytes;
    }
  };

  const runWithLowDataCheck = async (
    label: string,
    estimatedBytes: number,
    requiresServerRoundtrip: boolean,
    run: () => Promise<void>
  ) => {
    if (lowDataMode && (estimatedBytes >= 2 * 1024 * 1024 || requiresServerRoundtrip)) {
      setLowDataExportPrompt({ label, estimatedBytes, run });
      return;
    }
    await run();
  };

  const executeQuickCreateExport = async () => {
    const src = resolvedExportSource;
    if (!src || creatingExport) return;
    setErrorBanner(null);
    setExportNotice(null);
    setCreatingExport(true);
    try {
      const created = await onCreateExport({
        sourceType: src.sourceType,
        assetId: src.id,
        format: exportFormat,
        title: src.title,
        projectId: src.projectId,
      });
      await onDownloadExport(created);
      setExportNotice(`Exported ${created.fileName} (${formatBytes(created.byteSize)})`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create export.');
    } finally {
      setCreatingExport(false);
    }
  };

  const handleQuickCreateExport = async () => {
    const src = resolvedExportSource;
    if (!src || creatingExport) return;
    const estBytes = estimateExportBytes(src.durationSec, src.byteSize, exportFormat);
    const usesServer =
      exportFormat !== 'wav-original' &&
      !(exportFormat === 'wav-24k' && src.sourceType === 'enhanced');
    await runWithLowDataCheck(
      `${src.title} (${exportFormat.toUpperCase()})`,
      estBytes,
      usesServer,
      executeQuickCreateExport
    );
  };

  const handleDirectAssetDownload = async (asset: AudioAssetRecord) => {
    const rowKey = `asset-dl:${asset.id}`;
    if (busyRowActionKey === rowKey) return;
    await runWithLowDataCheck(
      `${asset.title} (WAV)`,
      asset.byteSize,
      false,
      async () => {
        setErrorBanner(null);
        setBusyRowActionKey(rowKey);
        try {
          const created = await onCreateExport({
            sourceType: 'original',
            assetId: asset.id,
            format: 'wav-original',
            title: asset.title,
            projectId: asset.projectId,
          });
          await onDownloadExport(created);
        } catch (err: unknown) {
          setErrorBanner(err instanceof Error ? err.message : 'Download failed.');
        } finally {
          setBusyRowActionKey(null);
        }
      }
    );
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            Library &amp; Exports
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Replay generation history, manage enhanced masters, export WAV/MP3/M4A files, and browse starred favorites.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9292A6]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter library..."
            className="w-full min-h-[42px] rounded-xl bg-[#11111B] border border-white/[0.08] pl-9 pr-3 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
          />
        </div>
      </div>

      {/* Segmented Navigation */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#11111B] border border-white/[0.08] p-1 sm:inline-grid sm:grid-cols-4">
        {(
          [
            { id: 'history', label: `History (${assets.length})` },
            { id: 'enhanced', label: `Enhanced (${enhancedVersions.length})` },
            { id: 'exports', label: `Exports (${exportsList.length})` },
            { id: 'favorites', label: `Favorites (${totalFavorites})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeSubTab(tab.id)}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-medium transition-colors ${
              subTab === tab.id
                ? 'bg-[#191925] text-[#F5F3FF]'
                : 'text-[#9292A6] hover:text-[#F5F3FF]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3.5 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      {exportNotice && (
        <div className="rounded-xl bg-[#191925] border border-[#67E8F9]/30 px-4 py-3 text-xs text-[#67E8F9]">
          {exportNotice}
        </div>
      )}

      {activePlayerAsset && subTab !== 'favorites' && (
        <AudioPlayer asset={activePlayerAsset} reducedMotion={reducedMotion} />
      )}

      {/* TAB 1: GENERATION HISTORY */}
      {subTab === 'history' && (
        <>
          {filteredAssets.length === 0 ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
              <p className="font-display text-lg font-semibold text-[#F5F3FF]">
                {assets.length === 0 ? 'No generated audio yet' : 'No matching audio takes'}
              </p>
              <p className="mt-1.5 text-sm text-[#9292A6]">
                {assets.length === 0
                  ? 'Synthesize a script in the Studio to save generation history and playable WAV audio here.'
                  : 'Try another keyword or clear your search filter.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
              {filteredAssets.map((asset) => {
                const isSelected = activePlayerAsset?.id === asset.id;
                const isRenaming = renamingKey === `asset:${asset.id}`;
                const linkedProject = projects.find((p) => p.id === asset.projectId);
                const enhancedCount = enhancedVersions.filter(
                  (ev) => ev.sourceAssetId === asset.id
                ).length;

                return (
                  <div
                    key={asset.id}
                    className={`flex flex-col gap-3 p-4 sm:p-5 ${
                      isSelected ? 'bg-[#191925]/60 first:rounded-t-2xl last:rounded-b-2xl' : ''
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void onUpdateAsset({
                                    ...asset,
                                    title: renameDraft.trim() || asset.title,
                                  });
                                  setRenamingKey(null);
                                }
                                if (e.key === 'Escape') setRenamingKey(null);
                              }}
                              autoFocus
                              maxLength={80}
                              className="w-full max-w-xs rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-xs font-semibold text-[#F5F3FF]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                void onUpdateAsset({
                                  ...asset,
                                  title: renameDraft.trim() || asset.title,
                                });
                                setRenamingKey(null);
                              }}
                              className="min-h-[36px] rounded-lg bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F]"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <h2 className="font-display text-base font-semibold text-[#F5F3FF] truncate">
                              {asset.title}
                            </h2>
                            {isSelected && (
                              <span className="text-xs font-medium text-[#67E8F9] shrink-0">
                                · Loaded
                              </span>
                            )}
                          </div>
                        )}

                        <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular">
                          {asset.voiceName || asset.voiceId} · {formatDuration(asset.durationSec)} ·{' '}
                          {asset.format} · {formatBytes(asset.byteSize)} ·{' '}
                          {new Date(asset.createdAt).toLocaleDateString()}
                          {enhancedCount > 0 && (
                            <span className="text-[#67E8F9]">
                              {' '}
                              · {enhancedCount} enhanced
                            </span>
                          )}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <label className="text-[#9292A6]" htmlFor={`attach-${asset.id}`}>
                            Project:
                          </label>
                          <select
                            id={`attach-${asset.id}`}
                            value={linkedProject ? linkedProject.id : ''}
                            onChange={(e) => {
                              const nextProjId = e.target.value;
                              if (nextProjId) {
                                void onUpdateAsset({ ...asset, projectId: nextProjId });
                              }
                            }}
                            className="min-h-[34px] rounded-lg bg-[#09090F] border border-white/[0.08] px-2.5 text-xs text-[#E9D5FF]"
                          >
                            {!linkedProject && <option value="">Unlinked Take</option>}
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateAsset({ ...asset, isFavorite: !asset.isFavorite })
                          }
                          aria-label={asset.isFavorite ? 'Unfavorite audio' : 'Favorite audio'}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              asset.isFavorite ? 'fill-[#A78BFA] text-[#A78BFA]' : ''
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPlayerOverride(null);
                            onSelectAsset(asset);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
                        >
                          <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                          <span>Play</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onEnhanceAudioAsset(asset.id)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#67E8F9] hover:border-[#67E8F9]/50"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>Enhance</span>
                        </button>

                        {asset.scriptSnapshot && (
                          <button
                            type="button"
                            onClick={() => void onRegenerateFromAsset(asset)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF] hover:border-[#A78BFA]/50"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-[#A78BFA]" />
                            <span>Regenerate</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busyRowActionKey === `asset-dl:${asset.id}`}
                          onClick={() => void handleDirectAssetDownload(asset)}
                          aria-label={`Download ${asset.title} WAV (${formatBytes(asset.byteSize)})`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF] hover:border-[#A78BFA]/50 disabled:opacity-50"
                        >
                          {busyRowActionKey === `asset-dl:${asset.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#A78BFA]" />
                          ) : (
                            <Download className="h-3.5 w-3.5 text-[#A78BFA]" />
                          )}
                          <span>WAV · {formatBytes(asset.byteSize)}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setRenamingKey(`asset:${asset.id}`);
                            setRenameDraft(asset.title);
                          }}
                          aria-label={`Rename ${asset.title}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ kind: 'asset', item: asset })}
                          aria-label={`Delete ${asset.title}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 2: ENHANCED MASTERS */}
      {subTab === 'enhanced' && (
        <>
          {filteredEnhanced.length === 0 ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
              <p className="font-display text-lg font-semibold text-[#F5F3FF]">
                No enhanced versions yet
              </p>
              <p className="mt-1.5 text-sm text-[#9292A6]">
                Process generated speech or uploaded recordings in Audio Lab to save mastered WAV versions here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
              {filteredEnhanced.map((ev) => {
                const isRenaming = renamingKey === `enh:${ev.id}`;
                return (
                  <div
                    key={ev.id}
                    className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
                      playerOverride?.id === ev.id
                        ? 'bg-[#191925]/70 first:rounded-t-2xl last:rounded-b-2xl'
                        : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void onUpdateEnhancedVersion({
                                  ...ev,
                                  title: renameDraft.trim() || ev.title,
                                });
                                setRenamingKey(null);
                              }
                              if (e.key === 'Escape') setRenamingKey(null);
                            }}
                            autoFocus
                            maxLength={80}
                            className="w-full max-w-xs rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-xs font-semibold text-[#F5F3FF]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              void onUpdateEnhancedVersion({
                                ...ev,
                                title: renameDraft.trim() || ev.title,
                              });
                              setRenamingKey(null);
                            }}
                            className="min-h-[36px] rounded-lg bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F]"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <h3 className="font-display text-base font-semibold text-[#F5F3FF] truncate">
                          {ev.title}
                        </h3>
                      )}

                      <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular truncate">
                        Source: {ev.sourceLabel} · {formatDuration(ev.durationSec)} ·{' '}
                        {ev.afterMetrics.integratedLufs !== null
                          ? `${ev.afterMetrics.integratedLufs} LUFS`
                          : 'Normalized'}{' '}
                        · {formatBytes(ev.byteSize)} · {new Date(ev.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateEnhancedVersion({ ...ev, isFavorite: !ev.isFavorite })
                        }
                        aria-label={ev.isFavorite ? 'Unfavorite enhanced track' : 'Favorite enhanced track'}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            ev.isFavorite ? 'fill-[#67E8F9] text-[#67E8F9]' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => loadEnhancedIntoPlayer(ev)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-semibold text-[#67E8F9] hover:border-[#67E8F9]/50"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyRowActionKey === `enh-dl:${ev.id}`}
                        onClick={() =>
                          void runWithLowDataCheck(
                            `${ev.title} (Enhanced WAV)`,
                            ev.byteSize,
                            false,
                            async () => {
                              setErrorBanner(null);
                              setBusyRowActionKey(`enh-dl:${ev.id}`);
                              try {
                                const exp = await onCreateExport({
                                  sourceType: 'enhanced',
                                  assetId: ev.id,
                                  format: 'wav-24k',
                                  title: ev.title,
                                  projectId: ev.sourceProjectId,
                                });
                                await onDownloadExport(exp);
                              } catch (err: unknown) {
                                setErrorBanner(
                                  err instanceof Error ? err.message : 'Unable to download enhanced WAV.'
                                );
                              } finally {
                                setBusyRowActionKey(null);
                              }
                            }
                          )
                        }
                        aria-label={`Download ${ev.title} enhanced WAV (${formatBytes(ev.byteSize)})`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#E9D5FF] disabled:opacity-50"
                      >
                        {busyRowActionKey === `enh-dl:${ev.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#A78BFA]" />
                        ) : (
                          <Download className="h-3.5 w-3.5 text-[#A78BFA]" />
                        )}
                        <span>WAV · {formatBytes(ev.byteSize)}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRenamingKey(`enh:${ev.id}`);
                          setRenameDraft(ev.title);
                        }}
                        aria-label={`Rename ${ev.title}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'enhanced', item: ev })}
                        aria-label={`Delete ${ev.title}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 3: EXPORT MANAGER */}
      {subTab === 'exports' && (
        <div className="space-y-5">
          {/* Create Export Panel */}
          <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                Create Audio Export
              </h2>
              <span className="text-xs text-[#9292A6]">
                {selectableExportSources.length} tracks ready
              </span>
            </div>

            {selectableExportSources.length === 0 ? (
              <p className="text-xs text-[#9292A6]">
                Generate speech in Studio or enhance audio in Audio Lab before exporting files.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-5">
                  <label htmlFor="export-source-select" className="block text-xs text-[#9292A6]">
                    Track
                  </label>
                  <select
                    id="export-source-select"
                    value={resolvedExportSourceKey}
                    onChange={(e) => setExportSourceKey(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF]"
                  >
                    {selectableExportSources.map((src) => (
                      <option key={src.key} value={src.key}>
                        {src.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="export-manager-format" className="block text-xs text-[#9292A6]">
                    Format &amp; Quality
                  </label>
                  <select
                    id="export-manager-format"
                    value={exportFormat}
                    onChange={(e) =>
                      setExportFormat(e.target.value as ExportFormatOption | 'wav-original')
                    }
                    className="mt-1 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF]"
                  >
                    {EXPORT_FORMAT_CHOICES.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={
                        creatingExport ||
                        (!isOnline &&
                          exportFormat !== 'wav-original' &&
                          exportFormat !== 'wav-24k')
                      }
                      onClick={() => void handleQuickCreateExport()}
                      className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-45"
                    >
                      {creatingExport ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                      <span>{creatingExport ? 'Exporting...' : 'Export Now'}</span>
                    </button>
                  </div>
                </div>
                {resolvedExportSource && (
                  <p className="text-[11px] text-[#9292A6] font-mono-tabular">
                    Estimated output size:{' '}
                    <span className="text-[#E9D5FF]">
                      ~{formatBytes(
                        estimateExportBytes(
                          resolvedExportSource.durationSec,
                          resolvedExportSource.byteSize,
                          exportFormat
                        )
                      )}
                    </span>
                    {lowDataMode &&
                    exportFormat !== 'wav-original' &&
                    exportFormat !== 'wav-24k' ? (
                      <span className="text-[#67E8F9]">
                        {' '}
                        · Low-Data Mode active: server encoding transfers the audio track; export quality stays full fidelity.
                      </span>
                    ) : null}
                  </p>
                )}
              </>
            )}
          </div>

          {filteredExports.length === 0 ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
              <p className="font-display text-lg font-semibold text-[#F5F3FF]">
                No completed exports yet
              </p>
              <p className="mt-1.5 text-sm text-[#9292A6]">
                Completed WAV, MP3, and M4A exports from Studio, Audio Lab, or Export Manager appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
              {filteredExports.map((exp) => {
                const isRenaming = renamingKey === `exp:${exp.id}`;
                const linkedProject = projects.find((p) => p.id === exp.projectId);

                return (
                  <div
                    key={exp.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const nextName = renameDraft.trim() || exp.fileName;
                                void onUpdateExport({
                                  ...exp,
                                  fileName: nextName,
                                  title: nextName.replace(/\.[^/.]+$/, ''),
                                });
                                setRenamingKey(null);
                              }
                              if (e.key === 'Escape') setRenamingKey(null);
                            }}
                            autoFocus
                            maxLength={90}
                            className="w-full max-w-xs rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-xs font-semibold text-[#F5F3FF]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextName = renameDraft.trim() || exp.fileName;
                              void onUpdateExport({
                                ...exp,
                                fileName: nextName,
                                title: nextName.replace(/\.[^/.]+$/, ''),
                              });
                              setRenamingKey(null);
                            }}
                            className="min-h-[36px] rounded-lg bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F]"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <h3 className="font-display text-base font-semibold text-[#F5F3FF] truncate">
                          {exp.fileName || buildDownloadFilename(exp.title, exp.format.toLowerCase())}
                        </h3>
                      )}

                      <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular truncate">
                        <span className="text-[#67E8F9]">{exp.format}</span> ·{' '}
                        {exp.isEnhanced ? 'Enhanced Master' : 'Original TTS'} ·{' '}
                        {formatBytes(exp.byteSize)} · {formatDuration(exp.durationSec)} ·{' '}
                        {new Date(exp.createdAt).toLocaleDateString()}
                        {linkedProject ? ` · ${linkedProject.title}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateExport({ ...exp, isFavorite: !exp.isFavorite })
                        }
                        aria-label={exp.isFavorite ? 'Unfavorite export' : 'Favorite export'}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            exp.isFavorite ? 'fill-[#A78BFA] text-[#A78BFA]' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const resolved = await onResolveExportPlayerAsset(exp);
                          if (resolved) setPlayerOverride(resolved);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#F5F3FF]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyRowActionKey === `exp-dl:${exp.id}`}
                        onClick={() =>
                          void runWithLowDataCheck(
                            exp.fileName || exp.title,
                            exp.byteSize,
                            !exp.blob && exp.format !== 'WAV',
                            async () => {
                              setErrorBanner(null);
                              setBusyRowActionKey(`exp-dl:${exp.id}`);
                              try {
                                await onDownloadExport(exp);
                              } catch (err: unknown) {
                                setErrorBanner(
                                  err instanceof Error ? err.message : 'Download failed.'
                                );
                              } finally {
                                setBusyRowActionKey(null);
                              }
                            }
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-semibold text-[#67E8F9] hover:border-[#67E8F9]/50 disabled:opacity-50"
                      >
                        {busyRowActionKey === `exp-dl:${exp.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>Download ({formatBytes(exp.byteSize)})</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const msg = await onShareExport(exp);
                          if (msg) setExportNotice(msg);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF]"
                      >
                        <Share2 className="h-3.5 w-3.5 text-[#A78BFA]" />
                        <span>Share</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRenamingKey(`exp:${exp.id}`);
                          setRenameDraft(exp.fileName);
                        }}
                        aria-label={`Rename ${exp.fileName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'export', item: exp })}
                        aria-label={`Delete ${exp.fileName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: UNIFIED FAVORITES */}
      {subTab === 'favorites' && (
        <div className="space-y-6">
          {totalFavorites === 0 ? (
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
              <Star className="mx-auto h-7 w-7 text-[#A78BFA]" />
              <p className="mt-3 font-display text-lg font-semibold text-[#F5F3FF]">
                No favorite items yet
              </p>
              <p className="mt-1.5 text-sm text-[#9292A6]">
                Star your favorite projects, scripts, voices, audio takes, or exports anywhere in TELL TALK to keep them handy here.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {favoriteProjects.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                    Favorite Projects ({favoriteProjects.length})
                  </h2>
                  <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                    {favoriteProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <FolderKanban className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {proj.title}
                            </p>
                            <p className="text-xs text-[#9292A6] truncate">
                              {proj.category || 'General Voiceover'} · {proj.voiceId}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteProject(proj)}
                          aria-label={`Remove ${proj.title} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#A78BFA]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {favoriteScripts.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                    Favorite Scripts ({favoriteScripts.length})
                  </h2>
                  <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                    {favoriteScripts.map((scr) => (
                      <div
                        key={scr.id}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenScript(scr)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <FileText className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {scr.title}
                            </p>
                            <p className="text-xs text-[#9292A6] truncate">{scr.category}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onSaveScript({ ...scr, isFavorite: false })}
                          aria-label={`Remove ${scr.title} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#67E8F9]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(favoriteCustomVoices.length > 0 || favoritePresetVoices.length > 0) && (
                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                    Favorite Voices ({favoriteCustomVoices.length + favoritePresetVoices.length})
                  </h2>
                  <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                    {favoriteCustomVoices.map((cv) => (
                      <div key={cv.id} className="flex items-center justify-between gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => onSelectVoice(cv.providerVoiceId, true)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <Mic2 className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {cv.displayName}
                            </p>
                            <p className="text-xs text-[#9292A6] truncate">
                              {cv.voiceType === 'prompted' ? 'Custom Designed' : 'Personal Replica'}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteVoice(cv.providerVoiceId)}
                          aria-label={`Remove ${cv.displayName} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#67E8F9]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}

                    {favoritePresetVoices.map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => onSelectVoice(v.id, false)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <Mic2 className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {v.name}
                            </p>
                            <p className="text-xs text-[#9292A6] truncate">{v.character}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteVoice(v.id)}
                          aria-label={`Remove ${v.name} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#A78BFA]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(favoriteAssets.length > 0 ||
                favoriteEnhanced.length > 0 ||
                favoriteExports.length > 0) && (
                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                    Favorite Audio &amp; Exports (
                    {favoriteAssets.length + favoriteEnhanced.length + favoriteExports.length})
                  </h2>
                  <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                    {favoriteAssets.map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => {
                            setPlayerOverride(null);
                            onSelectAsset(a);
                            onChangeSubTab('history');
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <FileAudio className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {a.title}
                            </p>
                            <p className="text-xs text-[#9292A6] font-mono-tabular">
                              Generated Take · {formatDuration(a.durationSec)}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateAsset({ ...a, isFavorite: false })}
                          aria-label={`Remove ${a.title} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#A78BFA]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}

                    {favoriteEnhanced.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => {
                            loadEnhancedIntoPlayer(ev);
                            onChangeSubTab('enhanced');
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {ev.title}
                            </p>
                            <p className="text-xs text-[#9292A6] font-mono-tabular">
                              Enhanced Master · {formatDuration(ev.durationSec)}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateEnhancedVersion({ ...ev, isFavorite: false })}
                          aria-label={`Remove ${ev.title} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#67E8F9]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}

                    {favoriteExports.map((exp) => (
                      <div key={exp.id} className="flex items-center justify-between gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => void onDownloadExport(exp)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <Download className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                              {exp.fileName}
                            </p>
                            <p className="text-xs text-[#9292A6] font-mono-tabular">
                              Export · {exp.format} · {formatBytes(exp.byteSize)}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateExport({ ...exp, isFavorite: false })}
                          aria-label={`Remove ${exp.fileName} from favorites`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191925] text-[#A78BFA]"
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              {confirmDelete.kind === 'asset'
                ? 'Delete Audio Take?'
                : confirmDelete.kind === 'enhanced'
                ? 'Delete Enhanced Master?'
                : 'Remove Export Record?'}
            </h2>
            <p className="mt-2 text-sm text-[#9292A6]">
              Remove{' '}
              <strong className="text-[#F5F3FF]">
                {confirmDelete.kind === 'export'
                  ? confirmDelete.item.fileName
                  : confirmDelete.item.title}
              </strong>{' '}
              ({formatBytes(confirmDelete.item.byteSize)}) from device storage?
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
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  if (target.kind === 'asset') {
                    await onDeleteAsset(target.item.id);
                  } else if (target.kind === 'enhanced') {
                    if (playerOverride?.id === target.item.id) setPlayerOverride(null);
                    await onDeleteEnhancedVersion(target.item.id);
                  } else {
                    await onDeleteExport(target.item.id);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Low-Data Export Size Confirmation Modal */}
      {lowDataExportPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Confirm Export in Low-Data Mode
            </h2>
            <p className="text-sm text-[#9292A6] leading-relaxed">
              <strong className="text-[#F5F3FF]">{lowDataExportPrompt.label}</strong> is approximately{' '}
              <span className="font-mono-tabular text-[#67E8F9]">
                {formatBytes(lowDataExportPrompt.estimatedBytes)}
              </span>
              . Low-Data Mode keeps export quality full fidelity and asks before larger downloads or server transcoding.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLowDataExportPrompt(null)}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = lowDataExportPrompt.run;
                  setLowDataExportPrompt(null);
                  void action();
                }}
                className="min-h-[44px] rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
              >
                Continue Export
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
