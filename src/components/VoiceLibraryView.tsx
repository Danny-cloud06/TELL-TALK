import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  AudioWaveform,
  Check,
  Edit3,
  Loader2,
  Mic2,
  Play,
  Search,
  ShieldCheck,
  Square,
  Star,
} from 'lucide-react';
import { base64ToUint8Array, buildWavBuffer, parseAudioPayload } from '../lib/audioEngine';
import { getCachedVoicePreview, saveCachedVoicePreview } from '../lib/storage';
import {
  VOICE_DIRECTION_PRESETS,
  type CustomVoiceProfile,
  type ProjectRecord,
  type SpeechModelId,
  type VoiceProfile,
} from '../types/studio';

interface VoiceLibraryViewProps {
  voices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  projects: ProjectRecord[];
  favoriteVoiceIds: string[];
  selectedVoiceId: string;
  activeDirection: string;
  preferredModel: SpeechModelId;
  lowDataMode: boolean;
  isOnline: boolean;
  onSelectVoice: (voiceId: string) => void;
  onToggleFavoriteVoice: (voiceId: string) => Promise<void>;
  onUpdateCustomVoice: (voice: CustomVoiceProfile) => Promise<void>;
  onUpdateDirection: (direction: string) => void;
  onUseInStudio: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenVoiceLab: () => void;
}

type VoiceFilterTab = 'all' | 'favorites' | 'prebuilt' | 'prompted' | 'replicated';

export const VoiceLibraryView: React.FC<VoiceLibraryViewProps> = ({
  voices,
  customVoices,
  projects,
  favoriteVoiceIds,
  selectedVoiceId,
  activeDirection,
  preferredModel,
  lowDataMode,
  isOnline,
  onSelectVoice,
  onToggleFavoriteVoice,
  onUpdateCustomVoice,
  onUpdateDirection,
  onUseInStudio,
  onOpenProject,
  onOpenVoiceLab,
}) => {
  const [filterTab, setFilterTab] = useState<VoiceFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const stopPreviewAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
  };

  const handlePreviewPresetVoice = async (voice: VoiceProfile) => {
    setPreviewError(null);
    if (playingId === voice.id) {
      stopPreviewAudio();
      return;
    }

    stopPreviewAudio();
    setPreviewingId(voice.id);

    try {
      let blob: Blob | undefined;
      const cached = await getCachedVoicePreview(voice.id);
      if (cached) {
        blob = cached.blob;
      } else {
        if (!isOnline) {
          throw new Error('Offline: uncached voice previews require an internet connection.');
        }

        const res = await fetch('/api/tts/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            voiceId: voice.id,
            modelId: preferredModel,
            direction: 'Natural, clear studio showcase delivery.',
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          error?: string;
        };

        if (!res.ok || !payload.audioBase64) {
          throw new Error(payload.error || 'Voice preview synthesis failed.');
        }

        const bytes = base64ToUint8Array(payload.audioBase64);
        const parsed = parseAudioPayload(bytes);
        const wavBytes = parsed.isWav
          ? bytes
          : buildWavBuffer(parsed.pcmBytes, parsed.sampleRate, parsed.numChannels, parsed.bitsPerSample);
        blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
        await saveCachedVoicePreview(voice.id, blob);
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = url;
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => {
        setPlayingId(null);
        setPreviewError('Audio preview playback failed.');
      };

      await audio.play();
      setPlayingId(voice.id);
    } catch (err: unknown) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to preview voice.');
    } finally {
      setPreviewingId(null);
    }
  };

  const handlePreviewCustomVoice = async (cv: CustomVoiceProfile) => {
    setPreviewError(null);
    if (playingId === cv.providerVoiceId) {
      stopPreviewAudio();
      return;
    }

    stopPreviewAudio();
    setPreviewingId(cv.providerVoiceId);

    try {
      let blob = cv.previewBlob;
      if (!blob) {
        const cached = await getCachedVoicePreview(cv.providerVoiceId);
        blob = cached?.blob;
      }

      if (!blob) {
        if (!isOnline) {
          throw new Error('Offline: synthesizing a custom voice preview requires internet.');
        }
        const res = await fetch('/api/voices/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            voiceId: cv.providerVoiceId,
            text: `Hello, this is ${cv.displayName} speaking inside Tell Talk Studio.`,
            modelId: cv.modelId || 'gemini-3.8-flash-tts',
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          error?: string;
        };
        if (!res.ok || !payload.audioBase64) {
          throw new Error(payload.error || 'Custom voice preview synthesis failed.');
        }
        const bytes = base64ToUint8Array(payload.audioBase64);
        const parsed = parseAudioPayload(bytes);
        const wavBytes = parsed.isWav
          ? bytes
          : buildWavBuffer(parsed.pcmBytes, parsed.sampleRate, parsed.numChannels, parsed.bitsPerSample);
        blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
        await saveCachedVoicePreview(cv.providerVoiceId, blob);
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = url;
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => {
        setPlayingId(null);
        setPreviewError('Audio preview playback failed.');
      };
      await audio.play();
      setPlayingId(cv.providerVoiceId);
    } catch (err: unknown) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to preview custom voice.');
    } finally {
      setPreviewingId(null);
    }
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredCustomVoices = useMemo(() => {
    if (filterTab === 'prebuilt') return [];
    return customVoices.filter((cv) => {
      if (filterTab === 'favorites' && !favoriteVoiceIds.includes(cv.providerVoiceId)) return false;
      if (filterTab === 'prompted' && cv.voiceType !== 'prompted') return false;
      if (filterTab === 'replicated' && cv.voiceType !== 'replicated') return false;
      if (!q) return true;
      return (
        cv.displayName.toLowerCase().includes(q) ||
        cv.description.toLowerCase().includes(q) ||
        (cv.accent || '').toLowerCase().includes(q)
      );
    });
  }, [customVoices, filterTab, favoriteVoiceIds, q]);

  const filteredPresetVoices = useMemo(() => {
    if (filterTab === 'prompted' || filterTab === 'replicated') return [];
    return voices.filter((v) => {
      if (filterTab === 'favorites' && !favoriteVoiceIds.includes(v.id)) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.character.toLowerCase().includes(q) ||
        v.tone.toLowerCase().includes(q) ||
        v.bestFor.toLowerCase().includes(q)
      );
    });
  }, [voices, filterTab, favoriteVoiceIds, q]);

  const activeSpeakerLabel =
    customVoices.find((c) => c.providerVoiceId === selectedVoiceId)?.displayName || selectedVoiceId;

  return (
    <section className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            Studio Voice Collection
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Browse prebuilt, designed, and consent-verified replicated voices, star favorites, and track which projects use each voice.
          </p>
        </div>

        <button
          type="button"
          onClick={onUseInStudio}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2 text-sm font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
        >
          <Mic2 className="h-4 w-4" />
          <span className="truncate max-w-[190px]">Use {activeSpeakerLabel} in Studio</span>
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9292A6]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search voices by name, style, or accent..."
            className="w-full min-h-[44px] rounded-xl bg-[#11111B] border border-white/[0.08] pl-10 pr-3.5 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: `All (${voices.length + customVoices.length})` },
              { id: 'favorites', label: `Favorites (${favoriteVoiceIds.length})` },
              { id: 'prebuilt', label: `Prebuilt (${voices.length})` },
              {
                id: 'prompted',
                label: `Designed (${customVoices.filter((c) => c.voiceType === 'prompted').length})`,
              },
              {
                id: 'replicated',
                label: `Replicated (${customVoices.filter((c) => c.voiceType === 'replicated').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                filterTab === tab.id
                  ? 'bg-[#A78BFA] text-[#09090F] font-semibold'
                  : 'bg-[#11111B] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {lowDataMode && (
        <p className="text-xs text-[#67E8F9]">
          Low-Data Mode active · Previews play only when tapped and are cached locally.
        </p>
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

      {/* Custom Designed & Replicated Voices Section */}
      {filteredCustomVoices.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Custom Designed &amp; Replicated Voices
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {filteredCustomVoices.map((cv) => {
              const isSelected = cv.providerVoiceId === selectedVoiceId;
              const isFav = favoriteVoiceIds.includes(cv.providerVoiceId);
              const isLoadingPreview = previewingId === cv.providerVoiceId;
              const isPlaying = playingId === cv.providerVoiceId;
              const usedByProjects = projects.filter((p) => p.voiceId === cv.providerVoiceId);
              const isEditing = editingCustomId === cv.id;

              return (
                <div
                  key={cv.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                    isSelected
                      ? 'bg-[#191925] border-[#A78BFA]/60'
                      : 'bg-[#11111B] border-white/[0.08]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const clean = draftName.trim() || cv.displayName;
                                  void onUpdateCustomVoice({ ...cv, displayName: clean });
                                  setEditingCustomId(null);
                                }
                                if (e.key === 'Escape') setEditingCustomId(null);
                              }}
                              autoFocus
                              maxLength={60}
                              className="w-full rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-2.5 py-1 text-sm font-semibold text-[#F5F3FF]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const clean = draftName.trim() || cv.displayName;
                                void onUpdateCustomVoice({ ...cv, displayName: clean });
                                setEditingCustomId(null);
                              }}
                              className="min-h-[34px] rounded-lg bg-[#A78BFA] px-2.5 text-xs font-semibold text-[#09090F]"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <h3 className="font-display text-xl font-semibold text-[#F5F3FF] truncate">
                            {cv.displayName}
                          </h3>
                        )}
                        <p className="mt-0.5 text-xs font-medium text-[#67E8F9]">
                          {cv.voiceType === 'prompted' ? 'Designed Voice' : 'Authorized Personal Replica'}{' '}
                          · {cv.status}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomId(cv.id);
                            setDraftName(cv.displayName);
                          }}
                          aria-label={`Rename ${cv.displayName}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#F5F3FF]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteVoice(cv.providerVoiceId)}
                          aria-label={isFav ? `Unfavorite ${cv.displayName}` : `Favorite ${cv.displayName}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#67E8F9]"
                        >
                          <Star className={`h-4 w-4 ${isFav ? 'fill-[#67E8F9] text-[#67E8F9]' : ''}`} />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[#9292A6] line-clamp-2">
                      {cv.description}
                    </p>

                    {usedByProjects.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9292A6]">
                        <span>Used in:</span>
                        {usedByProjects.slice(0, 3).map((proj) => (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => onOpenProject(proj)}
                            className="text-[#E9D5FF] underline decoration-[#A78BFA]/40 hover:text-[#67E8F9]"
                          >
                            {proj.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePreviewCustomVoice(cv)}
                      disabled={isLoadingPreview}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#F5F3FF] hover:border-[#67E8F9]/50 disabled:opacity-60"
                    >
                      {isLoadingPreview ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#67E8F9]" />
                      ) : isPlaying ? (
                        <Square className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                      )}
                      <span>{isLoadingPreview ? 'Loading...' : isPlaying ? 'Stop' : 'Preview'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectVoice(cv.providerVoiceId)}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-[#A78BFA]/20 text-[#E9D5FF] border border-[#A78BFA]/50'
                          : 'bg-[#A78BFA] text-[#09090F] hover:bg-[#E9D5FF]'
                      }`}
                    >
                      {isSelected ? 'Active Speaker' : 'Select for Project'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Prebuilt Google Speakers Grid */}
      {filteredPresetVoices.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Prebuilt Studio Voices
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {filteredPresetVoices.map((voice) => {
              const isSelected = voice.id === selectedVoiceId;
              const isFav = favoriteVoiceIds.includes(voice.id);
              const isLoadingPreview = previewingId === voice.id;
              const isPlaying = playingId === voice.id;
              const usedByProjects = projects.filter((p) => p.voiceId === voice.id);

              return (
                <div
                  key={voice.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                    isSelected
                      ? 'bg-[#191925] border-[#A78BFA]/60'
                      : 'bg-[#11111B] border-white/[0.08]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-xl font-semibold text-[#F5F3FF]">
                          {voice.name}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-[#E9D5FF]">
                          Prebuilt · {voice.character}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#67E8F9]">
                            <Check className="h-4 w-4" />
                            <span>Selected</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteVoice(voice.id)}
                          aria-label={isFav ? `Unfavorite ${voice.name}` : `Favorite ${voice.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9292A6] hover:text-[#67E8F9]"
                        >
                          <Star className={`h-4 w-4 ${isFav ? 'fill-[#67E8F9] text-[#67E8F9]' : ''}`} />
                        </button>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#9292A6]">{voice.tone}</p>
                    <p className="mt-1.5 text-xs text-[#9292A6]">
                      Best for: <span className="text-[#F5F3FF]/90">{voice.bestFor}</span>
                    </p>

                    {usedByProjects.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9292A6]">
                        <span>Used in:</span>
                        {usedByProjects.slice(0, 3).map((proj) => (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => onOpenProject(proj)}
                            className="text-[#E9D5FF] underline decoration-[#A78BFA]/40 hover:text-[#67E8F9]"
                          >
                            {proj.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePreviewPresetVoice(voice)}
                      disabled={isLoadingPreview}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#F5F3FF] hover:border-[#67E8F9]/50 disabled:opacity-60"
                    >
                      {isLoadingPreview ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#67E8F9]" />
                      ) : isPlaying ? (
                        <Square className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                      )}
                      <span>{isLoadingPreview ? 'Loading...' : isPlaying ? 'Stop' : 'Preview'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectVoice(voice.id)}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-[#A78BFA]/20 text-[#E9D5FF] border border-[#A78BFA]/50'
                          : 'bg-[#A78BFA] text-[#09090F] hover:bg-[#E9D5FF]'
                      }`}
                    >
                      {isSelected ? 'Active Speaker' : 'Select Voice'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filteredCustomVoices.length === 0 && filteredPresetVoices.length === 0 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-8 text-center">
          <p className="font-display text-lg font-semibold text-[#F5F3FF]">
            No voices match this filter
          </p>
          <p className="mt-1 text-xs text-[#9292A6]">
            {filterTab === 'favorites'
              ? 'Tap the star icon on any prebuilt or custom voice to save it to Favorites.'
              : 'Create a custom designed or replicated voice in Voice Lab.'}
          </p>
        </div>
      )}

      {/* Voice Direction Studio Area */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Default Voice Direction
          </h2>
          <p className="mt-1 text-xs text-[#9292A6]">
            Guide delivery style in natural language for the active project.
          </p>
        </div>

        <textarea
          value={activeDirection}
          onChange={(e) => onUpdateDirection(e.target.value)}
          rows={3}
          maxLength={400}
          placeholder="Speak naturally with a warm, confident, conversational tone. Sound like an engaging young African YouTube creator."
          className="w-full rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
        />

        <div className="flex flex-wrap gap-2">
          {VOICE_DIRECTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onUpdateDirection(preset.instruction)}
              className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                activeDirection.trim() === preset.instruction
                  ? 'bg-[#A78BFA]/20 text-[#E9D5FF] border border-[#A78BFA]/50'
                  : 'bg-[#191925] text-[#9292A6] border border-white/[0.06] hover:text-[#F5F3FF]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* M2 Voice Lab Entry Card */}
      <div className="rounded-2xl bg-[#11111B] border border-[#A78BFA]/30 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#67E8F9]">
              Voice Intelligence · Voice Design &amp; Authorized Replication
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-[#F5F3FF]">
              Custom Voice Lab &amp; Consent-Based Replication
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenVoiceLab}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
          >
            <AudioWaveform className="h-4 w-4" />
            <span>Open Voice Lab</span>
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-[#9292A6]">
          Design new custom voices from descriptions or record consent-verified personal voice replicas.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs text-[#9292A6]">
          <div className="rounded-xl bg-[#09090F] border border-white/[0.05] p-3.5">
            <p className="font-semibold text-[#F5F3FF]">Custom Voice Design</p>
            <p className="mt-1">Prompt original vocal personas and save reusable provider voice IDs.</p>
          </div>
          <div className="rounded-xl bg-[#09090F] border border-white/[0.05] p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#67E8F9] mt-0.5" />
            <div>
              <p className="font-semibold text-[#F5F3FF]">Authorized Voice Replication</p>
              <p className="mt-1">
                6-step guided workflow with 24 kHz WAV normalization and spoken English consent.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
