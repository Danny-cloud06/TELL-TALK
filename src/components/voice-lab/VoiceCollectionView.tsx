import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Edit3,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Star,
  Trash2,
} from 'lucide-react';
import { base64ToUint8Array, buildWavBuffer, parseAudioPayload } from '../../lib/audioEngine';
import type { CustomVoiceProfile, ProjectRecord } from '../../types/studio';

interface VoiceCollectionViewProps {
  customVoices: CustomVoiceProfile[];
  projects?: ProjectRecord[];
  favoriteVoiceIds?: string[];
  lowDataMode: boolean;
  isOnline: boolean;
  onBack: () => void;
  onUpdateCustomVoice: (voice: CustomVoiceProfile) => Promise<void>;
  onDeleteCustomVoice: (voiceId: string, deleteFromProvider: boolean) => Promise<void>;
  onSyncProviderVoices: () => Promise<{ syncedCount: number; message: string }>;
  onUseVoiceInStudio: (providerVoiceId: string) => void;
  onToggleFavoriteVoice?: (voiceId: string) => Promise<void>;
  onOpenProject?: (project: ProjectRecord) => void;
  onOpenDesign: () => void;
  onOpenReplicate: () => void;
}

type FilterMode = 'all' | 'prompted' | 'replicated';

export const VoiceCollectionView: React.FC<VoiceCollectionViewProps> = ({
  customVoices,
  projects = [],
  favoriteVoiceIds = [],
  lowDataMode,
  isOnline,
  onBack,
  onUpdateCustomVoice,
  onDeleteCustomVoice,
  onSyncProviderVoices,
  onUseVoiceInStudio,
  onToggleFavoriteVoice,
  onOpenProject,
  onOpenDesign,
  onOpenReplicate,
}) => {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  // Explicit on-demand preview state
  const [previewTextByVoice, setPreviewTextByVoice] = useState<Record<string, string>>({});
  const [unsavedPreviewBlobs, setUnsavedPreviewBlobs] = useState<
    Record<string, { blob: Blob; durationSec: number }>
  >({});
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [pausedVoiceId, setPausedVoiceId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Rename & Delete modal state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CustomVoiceProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const filteredVoices = useMemo(() => {
    if (filter === 'all') return customVoices;
    return customVoices.filter((v) => v.voiceType === filter);
  }, [customVoices, filter]);

  const getAvailablePreviewBlob = (voice: CustomVoiceProfile): Blob | undefined =>
    unsavedPreviewBlobs[voice.id]?.blob ?? voice.previewBlob;

  const playBlob = async (voiceId: string, blob: Blob, restart = false) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;

    if (!restart && pausedVoiceId === voiceId && audio.src) {
      await audio.play();
      setPlayingVoiceId(voiceId);
      setPausedVoiceId(null);
      return;
    }

    audio.pause();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const url = URL.createObjectURL(blob);
    audioUrlRef.current = url;
    audio.src = url;
    audio.currentTime = 0;
    audio.onended = () => {
      setPlayingVoiceId(null);
      setPausedVoiceId(null);
    };
    audio.onerror = () => {
      setPlayingVoiceId(null);
      setPausedVoiceId(null);
      setPreviewError('Audio preview playback failed.');
    };
    await audio.play();
    setPlayingVoiceId(voiceId);
    setPausedVoiceId(null);
  };

  const handlePlayOrPause = async (voice: CustomVoiceProfile) => {
    setPreviewError(null);
    if (playingVoiceId === voice.id && audioRef.current) {
      audioRef.current.pause();
      setPlayingVoiceId(null);
      setPausedVoiceId(voice.id);
      return;
    }

    const existingBlob = getAvailablePreviewBlob(voice);
    if (existingBlob) {
      await playBlob(voice.id, existingBlob);
      return;
    }

    await handleGeneratePreview(voice, false);
  };

  const handleReplay = async (voice: CustomVoiceProfile) => {
    setPreviewError(null);
    const existingBlob = getAvailablePreviewBlob(voice);
    if (existingBlob) {
      await playBlob(voice.id, existingBlob, true);
    } else {
      await handleGeneratePreview(voice, true);
    }
  };

  const handleGeneratePreview = async (voice: CustomVoiceProfile, autoPlay = true) => {
    setPreviewError(null);
    if (!isOnline) {
      setPreviewError('Internet connection required to synthesize a fresh custom voice preview.');
      return;
    }

    setLoadingVoiceId(voice.id);
    try {
      const sampleText =
        previewTextByVoice[voice.id]?.trim() ||
        `Hello, this is ${voice.displayName} speaking inside Tell Talk Studio.`;

      const res = await fetch('/api/voices/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceId: voice.providerVoiceId,
          text: sampleText,
          modelId: voice.modelId || 'gemini-3.8-flash-tts',
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        audioBase64?: string;
        error?: string;
      };

      if (!res.ok || !payload.audioBase64) {
        throw new Error(payload.error || `Preview generation failed (HTTP ${res.status}).`);
      }

      const bytes = base64ToUint8Array(payload.audioBase64);
      const parsed = parseAudioPayload(bytes);
      const wavBytes = parsed.isWav
        ? bytes
        : buildWavBuffer(parsed.pcmBytes, parsed.sampleRate, parsed.numChannels, parsed.bitsPerSample);
      const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });

      setUnsavedPreviewBlobs((prev) => ({
        ...prev,
        [voice.id]: { blob, durationSec: parsed.durationSec },
      }));

      if (autoPlay) {
        await playBlob(voice.id, blob, true);
      }
    } catch (err: unknown) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to preview custom voice.');
    } finally {
      setLoadingVoiceId(null);
    }
  };

  const handleSavePreviewToVoice = async (voice: CustomVoiceProfile) => {
    const draft = unsavedPreviewBlobs[voice.id];
    if (!draft) return;
    await onUpdateCustomVoice({
      ...voice,
      previewBlob: draft.blob,
      previewDurationSec: draft.durationSec,
    });
    setUnsavedPreviewBlobs((prev) => {
      const next = { ...prev };
      delete next[voice.id];
      return next;
    });
  };

  const handleCommitRename = async (voice: CustomVoiceProfile) => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== voice.displayName) {
      await onUpdateCustomVoice({ ...voice, displayName: trimmed });
    }
    setEditingId(null);
  };

  const handleConfirmDelete = async (deleteFromProvider: boolean) => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteCustomVoice(deleteTarget.id, deleteFromProvider);
      setDeleteTarget(null);
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete custom voice.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncBanner(null);
    try {
      const result = await onSyncProviderVoices();
      setSyncBanner(result.message);
    } catch (err: unknown) {
      setSyncBanner(err instanceof Error ? err.message : 'Unable to sync stored voices from Google.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Voice Lab</span>
          </button>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            My Voice Collection
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Manage your designed and replicated custom AI voices. Previews synthesize only when explicitly tapped.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={syncing || !isOnline}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#E9D5FF] hover:border-[#A78BFA]/40 disabled:opacity-40"
        >
          {syncing ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
          ) : (
            <RefreshCw className="h-4 w-4 text-[#67E8F9]" />
          )}
          <span>Sync from Google</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl bg-[#11111B] border border-white/[0.08] p-1">
          {(
            [
              { id: 'all', label: `All (${customVoices.length})` },
              {
                id: 'prompted',
                label: `Designed (${customVoices.filter((v) => v.voiceType === 'prompted').length})`,
              },
              {
                id: 'replicated',
                label: `Replicated (${customVoices.filter((v) => v.voiceType === 'replicated').length})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-medium transition-colors ${
                filter === item.id
                  ? 'bg-[#191925] text-[#F5F3FF]'
                  : 'text-[#9292A6] hover:text-[#F5F3FF]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {lowDataMode && (
          <span className="text-xs text-[#67E8F9]">
            Low-Data Mode · On-demand voice preview only
          </span>
        )}
      </div>

      {syncBanner && (
        <div className="rounded-xl bg-[#11111B] border border-white/[0.08] px-4 py-3 text-xs text-[#E9D5FF]">
          {syncBanner}
        </div>
      )}

      {previewError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3.5 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{previewError}</span>
        </div>
      )}

      {filteredVoices.length === 0 ? (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-7 text-center space-y-4">
          <p className="font-display text-lg font-semibold text-[#F5F3FF]">
            No custom voices in this view yet
          </p>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-[#9292A6]">
            Create an original voice identity from a written prompt or replicate an authorized speaker&apos;s voice with consent verification.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenDesign}
              className="min-h-[44px] rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              Design a New Voice
            </button>
            <button
              type="button"
              onClick={onOpenReplicate}
              className="min-h-[44px] rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#F5F3FF]"
            >
              Replicate My Voice
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredVoices.map((voice) => {
            const isEditing = editingId === voice.id;
            const isLoading = loadingVoiceId === voice.id;
            const isPlaying = playingVoiceId === voice.id;
            const hasPreviewAudio = Boolean(getAvailablePreviewBlob(voice));
            const hasUnsavedPreview = Boolean(unsavedPreviewBlobs[voice.id]);

            return (
              <div
                key={voice.id}
                className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleCommitRename(voice);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          maxLength={60}
                          className="w-full max-w-xs rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-sm font-semibold text-[#F5F3FF] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCommitRename(voice)}
                          className="min-h-[36px] rounded-lg bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <h2 className="font-display text-xl font-bold text-[#F5F3FF] truncate">
                        {voice.displayName}
                      </h2>
                    )}

                    {/* Clean unboxed technical metadata */}
                    <p className="mt-1 font-mono-tabular text-xs text-[#9292A6]">
                      <span className="text-[#67E8F9]">
                        {voice.voiceType === 'prompted' ? 'Designed' : 'Replicated'}
                      </span>{' '}
                      · {voice.providerVoiceId} · Status:{' '}
                      <span
                        className={
                          voice.status === 'active'
                            ? 'text-[#E9D5FF]'
                            : 'text-rose-400'
                        }
                      >
                        {voice.status}
                      </span>{' '}
                      · Created {new Date(voice.createdAt).toLocaleDateString()}
                      {voice.lastUsedAt
                        ? ` · Used ${new Date(voice.lastUsedAt).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onToggleFavoriteVoice && (
                      <button
                        type="button"
                        onClick={() => void onToggleFavoriteVoice(voice.providerVoiceId)}
                        aria-label={
                          favoriteVoiceIds.includes(voice.providerVoiceId)
                            ? `Unfavorite ${voice.displayName}`
                            : `Favorite ${voice.displayName}`
                        }
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            favoriteVoiceIds.includes(voice.providerVoiceId)
                              ? 'fill-[#67E8F9] text-[#67E8F9]'
                              : ''
                          }`}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(voice.id);
                        setDraftName(voice.displayName);
                      }}
                      aria-label={`Rename ${voice.displayName}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(voice);
                      }}
                      aria-label={`Delete ${voice.displayName}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.06] text-[#9292A6] hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#9292A6]">{voice.description}</p>

                {(() => {
                  const usedBy = projects.filter((p) => p.voiceId === voice.providerVoiceId);
                  if (usedBy.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9292A6]">
                      <span>Used in:</span>
                      {usedBy.slice(0, 3).map((proj, idx) => (
                        <React.Fragment key={proj.id}>
                          {idx > 0 && <span>·</span>}
                          {onOpenProject ? (
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj)}
                              className="text-[#E9D5FF] hover:text-[#67E8F9]"
                            >
                              {proj.title}
                            </button>
                          ) : (
                            <span className="text-[#E9D5FF]">{proj.title}</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  );
                })()}

                {/* Explicit On-Demand Voice Preview Engine */}
                <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={previewTextByVoice[voice.id] ?? ''}
                      onChange={(e) =>
                        setPreviewTextByVoice((prev) => ({
                          ...prev,
                          [voice.id]: e.target.value,
                        }))
                      }
                      maxLength={240}
                      placeholder={`Custom preview sentence for ${voice.displayName} (optional)...`}
                      className="flex-1 rounded-lg bg-[#11111B] border border-white/[0.06] px-3 py-2 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/50 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => void handlePlayOrPause(voice)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#191925] border border-white/[0.08] px-3 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50 disabled:opacity-50"
                      >
                        {isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#67E8F9]" />
                        ) : isPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                        )}
                        <span>
                          {isLoading
                            ? 'Synthesizing...'
                            : isPlaying
                            ? 'Pause'
                            : hasPreviewAudio
                            ? 'Play'
                            : 'Generate & Play'}
                        </span>
                      </button>

                      {hasPreviewAudio && (
                        <>
                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => void handleReplay(voice)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#191925] border border-white/[0.06] px-3 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Replay</span>
                          </button>

                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => void handleGeneratePreview(voice, true)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#191925] border border-white/[0.06] px-3 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Regenerate</span>
                          </button>
                        </>
                      )}

                      {hasUnsavedPreview && (
                        <button
                          type="button"
                          onClick={() => void handleSavePreviewToVoice(voice)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#A78BFA]/20 border border-[#A78BFA]/40 px-3 text-xs font-semibold text-[#E9D5FF]"
                        >
                          <Save className="h-3.5 w-3.5 text-[#67E8F9]" />
                          <span>Save preview</span>
                        </button>
                      )}
                      {!hasUnsavedPreview && voice.previewBlob && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#67E8F9]">
                          <Check className="h-3.5 w-3.5" />
                          <span>Preview cached</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onUseVoiceInStudio(voice.providerVoiceId)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      <span>Use in TTS Studio</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Honest Local vs Provider Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#191925] border border-white/[0.1] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Delete &ldquo;{deleteTarget.displayName}&rdquo;?
            </h2>
            <p className="text-xs leading-relaxed text-[#9292A6]">
              Choose whether to remove this voice only from this device&apos;s local collection, or also delete the stored voice (<span className="font-mono-tabular text-[#E9D5FF]">{deleteTarget.providerVoiceId}</span>) from Google&apos;s servers.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete(false)}
                className="min-h-[44px] w-full rounded-xl bg-[#11111B] border border-white/[0.1] px-4 text-xs font-semibold text-[#F5F3FF] hover:border-[#A78BFA]/40 disabled:opacity-50"
              >
                Remove from This Device Only
              </button>

              <button
                type="button"
                disabled={isDeleting || !isOnline}
                onClick={() => void handleConfirmDelete(true)}
                className="min-h-[44px] w-full rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-40"
              >
                {isDeleting ? 'Deleting...' : 'Delete from Local + Google Provider'}
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] w-full rounded-xl text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
