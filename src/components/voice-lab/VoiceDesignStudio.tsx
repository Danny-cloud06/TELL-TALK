import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Loader2,
  Mic2,
  Play,
  Sliders,
  Square,
  Volume2,
} from 'lucide-react';
import { base64ToUint8Array, buildWavBuffer, parseAudioPayload } from '../../lib/audioEngine';
import {
  ACCENT_OPTIONS,
  VOCAL_CHARACTER_OPTIONS,
  VOCAL_TEXTURE_OPTIONS,
  VOICE_DESIGN_EXAMPLES,
  type CustomVoiceProfile,
  type VoiceProfile,
} from '../../types/studio';

interface VoiceDesignStudioProps {
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  lowDataMode: boolean;
  isOnline: boolean;
  onBack: () => void;
  onVoiceCreated: (voice: CustomVoiceProfile) => Promise<void>;
  onUseVoiceInStudio: (voiceId: string) => void;
  onOpenCollection: () => void;
}

export const VoiceDesignStudio: React.FC<VoiceDesignStudioProps> = ({
  presetVoices,
  customVoices,
  lowDataMode,
  isOnline,
  onBack,
  onVoiceCreated,
  onUseVoiceInStudio,
  onOpenCollection,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [character, setCharacter] = useState<string>('male');
  const [textures, setTextures] = useState<string[]>(['Warm', 'Crisp']);
  const [accent, setAccent] = useState<string>('Nigerian English');
  const [pitch, setPitch] = useState<'low' | 'medium' | 'high'>('medium');
  const [baseVoice, setBaseVoice] = useState<string>('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [previewSentence, setPreviewSentence] = useState('');

  const [showConfirm, setShowConfirm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [stageText, setStageText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdVoice, setCreatedVoice] = useState<CustomVoiceProfile | null>(null);

  const [isPlayingSample, setIsPlayingSample] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, []);

  const selectedAccentObj = ACCENT_OPTIONS.find((a) => a.id === accent) ?? ACCENT_OPTIONS[2];

  const synthesizedPrompt = useMemo(() => {
    if (customPrompt.trim()) return customPrompt.trim();
    const charLabel =
      VOCAL_CHARACTER_OPTIONS.find((c) => c.id === character)?.label.toLowerCase() ?? character;
    const texLabel = textures.length > 0 ? textures.map((t) => t.toLowerCase()).join(', ') : 'natural';
    const accentClause = accent !== 'Other' ? `with ${accent} pronunciation` : '';
    return `Create a ${texLabel} ${charLabel} voice with ${pitch} pitch ${accentClause}, clear articulation, and natural conversational delivery.`.replace(
      /\s+/g,
      ' '
    );
  }, [customPrompt, character, textures, accent, pitch]);

  const toggleTexture = (tex: string) => {
    setTextures((prev) =>
      prev.includes(tex) ? prev.filter((t) => t !== tex) : prev.length < 4 ? [...prev, tex] : prev
    );
  };

  const applyExample = (ex: (typeof VOICE_DESIGN_EXAMPLES)[number]) => {
    setDisplayName(ex.name);
    setCharacter(ex.character);
    setTextures(ex.textures);
    setAccent(ex.accent);
    setPitch(ex.pitch);
    setCustomPrompt(ex.prompt);
  };

  const handleSubmitDesign = async () => {
    if (isCreating) return;
    setShowConfirm(false);
    if (!isOnline) {
      setErrorMsg('Internet connection required to design a custom AI voice.');
      return;
    }
    if (!displayName.trim()) {
      setErrorMsg('Please give your new voice a display name.');
      return;
    }

    setErrorMsg(null);
    setIsCreating(true);
    setStageText('Synthesizing custom voice identity via Google Voices API...');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/voices/design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          displayName: displayName.trim(),
          prompt: synthesizedPrompt,
          description: synthesizedPrompt,
          gender: character === 'character' ? 'neutral' : character,
          accent: accent === 'Other' ? undefined : accent,
          persona: textures.join(', ') || undefined,
          pitch,
          baseVoice: baseVoice || undefined,
          languageCode: selectedAccentObj.languageCode,
          previewText: previewSentence.trim() || undefined,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        providerVoiceId?: string;
        displayName?: string;
        voiceType?: 'prompted';
        description?: string;
        provider?: string;
        modelId?: string;
        expireTime?: string;
        gender?: string;
        accent?: string;
        persona?: string;
        pitch?: 'low' | 'medium' | 'high';
        sampleAudioBase64?: string;
        error?: string;
      };

      if (!response.ok || !data.providerVoiceId) {
        throw new Error(data.error || `Voice design failed (HTTP ${response.status}).`);
      }

      setStageText('Decoding voice sample and saving profile...');

      let previewBlob: Blob | undefined;
      let previewDurationSec: number | undefined;

      if (data.sampleAudioBase64) {
        const bytes = base64ToUint8Array(data.sampleAudioBase64);
        const parsed = parseAudioPayload(bytes);
        const wavBytes = parsed.isWav
          ? bytes
          : buildWavBuffer(parsed.pcmBytes, parsed.sampleRate, parsed.numChannels, parsed.bitsPerSample);
        previewBlob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
        previewDurationSec = parsed.durationSec;
      }

      const profile: CustomVoiceProfile = {
        id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        displayName: data.displayName || displayName.trim(),
        voiceType: 'prompted',
        description: data.description || synthesizedPrompt,
        provider: data.provider || 'google-gemini-voices',
        providerVoiceId: data.providerVoiceId,
        modelId: data.modelId || 'gemini-3.8-flash-tts',
        createdAt: Date.now(),
        expireTime: data.expireTime,
        status: 'active',
        gender: data.gender || character,
        accent: data.accent || accent,
        persona: data.persona || textures.join(', '),
        pitch: data.pitch || pitch,
        baseVoice: baseVoice || undefined,
        previewBlob,
        previewDurationSec,
      };

      await onVoiceCreated(profile);
      setCreatedVoice(profile);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setErrorMsg('Voice creation request was cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to design custom voice.');
      }
    } finally {
      setIsCreating(false);
      setStageText('');
      abortRef.current = null;
    }
  };

  const toggleSamplePlayback = async () => {
    if (!createdVoice?.previewBlob) return;
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;

    if (isPlayingSample) {
      audio.pause();
      setIsPlayingSample(false);
      return;
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const url = URL.createObjectURL(createdVoice.previewBlob);
    audioUrlRef.current = url;
    audio.src = url;
    audio.onended = () => setIsPlayingSample(false);
    await audio.play();
    setIsPlayingSample(true);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            Design a New Voice
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Create an original AI voice identity from vocal characteristics and a written prompt (VOICE_TYPE_PROMPTED).
          </p>
        </div>
      </div>

      {createdVoice ? (
        <div className="rounded-2xl bg-[#11111B] border border-[#67E8F9]/30 p-5 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-[#67E8F9]">
                Designed Voice Created &amp; Saved
              </span>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F3FF]">
                {createdVoice.displayName}
              </h2>
              <p className="mt-1 font-mono-tabular text-xs text-[#9292A6]">
                Provider ID: <span className="text-[#E9D5FF]">{createdVoice.providerVoiceId}</span> ·{' '}
                {createdVoice.modelId}
              </p>
            </div>
            <Check className="h-6 w-6 shrink-0 text-[#67E8F9]" />
          </div>

          <p className="text-sm leading-relaxed text-[#9292A6]">{createdVoice.description}</p>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {createdVoice.previewBlob && (
              <button
                type="button"
                onClick={() => void toggleSamplePlayback()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.1] px-4 py-2 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
              >
                {isPlayingSample ? (
                  <Square className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                )}
                <span>{isPlayingSample ? 'Stop Sample' : 'Play Generated Sample'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onUseVoiceInStudio(createdVoice.providerVoiceId)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              <Sliders className="h-4 w-4" />
              <span>Use in TTS Studio</span>
            </button>

            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 py-2 text-xs font-medium text-[#E9D5FF]"
            >
              <span>Open My Voice Collection</span>
            </button>

            <button
              type="button"
              onClick={() => setCreatedVoice(null)}
              className="inline-flex min-h-[44px] items-center px-3 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
            >
              Design Another
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Configuration Controls */}
          <div className="lg:col-span-7 space-y-5 rounded-2xl bg-[#11111B] border border-white/[0.08] p-5">
            <div>
              <label htmlFor="design-name" className="block text-xs font-semibold text-[#E9D5FF]">
                Voice Display Name
              </label>
              <input
                id="design-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Lagos Creator Host"
                maxLength={60}
                className="mt-2 w-full rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 py-2.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
              />
            </div>

            {/* Vocal Character */}
            <div>
              <span className="block text-xs font-semibold text-[#E9D5FF]">Vocal Character</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {VOCAL_CHARACTER_OPTIONS.map((opt) => {
                  const active = character === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCharacter(opt.id)}
                      className={`min-h-[48px] rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'bg-[#191925] border-[#A78BFA]/60 text-[#F5F3FF]'
                          : 'bg-[#09090F] border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#9292A6] line-clamp-1">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vocal Texture */}
            <div>
              <span className="block text-xs font-semibold text-[#E9D5FF]">
                Vocal Texture (up to 4)
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {VOCAL_TEXTURE_OPTIONS.map((tex) => {
                  const active = textures.includes(tex);
                  return (
                    <button
                      key={tex}
                      type="button"
                      onClick={() => toggleTexture(tex)}
                      className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#A78BFA]/20 text-[#E9D5FF] border border-[#A78BFA]/50'
                          : 'bg-[#09090F] text-[#9292A6] border border-white/[0.06] hover:text-[#F5F3FF]'
                      }`}
                    >
                      {tex}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent & Pitch */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="design-accent" className="block text-xs font-semibold text-[#E9D5FF]">
                  Accent Guidance
                </label>
                <select
                  id="design-accent"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="mt-2 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
                >
                  {ACCENT_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-[#9292A6]">
                  Accent fidelity varies depending on Google model coverage.
                </p>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#E9D5FF]">Pitch Register</span>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPitch(p)}
                      className={`min-h-[44px] rounded-xl border text-xs font-medium capitalize transition-colors ${
                        pitch === p
                          ? 'bg-[#191925] border-[#67E8F9]/50 text-[#67E8F9]'
                          : 'bg-[#09090F] border-white/[0.06] text-[#9292A6]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Base Voice Remix */}
            <div>
              <label htmlFor="base-voice-select" className="block text-xs font-semibold text-[#E9D5FF]">
                Optional Base Voice to Remix
              </label>
              <select
                id="base-voice-select"
                value={baseVoice}
                onChange={(e) => setBaseVoice(e.target.value)}
                className="mt-2 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
              >
                <option value="">Create from scratch (no base voice)</option>
                {presetVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    Preset: {v.name} ({v.character})
                  </option>
                ))}
                {customVoices.map((cv) => (
                  <option key={cv.id} value={cv.providerVoiceId}>
                    Custom: {cv.displayName} ({cv.voiceType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Prompt Editor & Synthesis Trigger */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="voice-prompt-box" className="text-xs font-semibold text-[#E9D5FF]">
                  Voice Identity Description
                </label>
                <span className="font-mono-tabular text-[11px] text-[#9292A6]">
                  {synthesizedPrompt.length}/1500
                </span>
              </div>

              <textarea
                id="voice-prompt-box"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                rows={5}
                maxLength={1500}
                placeholder="Write a completely original description, or leave blank to use the synthesized prompt built from your selections on the left."
                className="w-full rounded-xl bg-[#09090F] border border-white/[0.06] p-3 text-xs leading-relaxed text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:border-[#A78BFA]/60 focus:outline-none"
              />

              {!customPrompt.trim() && (
                <div className="rounded-xl bg-[#09090F] border border-white/[0.05] p-3 text-[11px] text-[#9292A6]">
                  <span className="font-semibold text-[#E9D5FF]">Generated prompt preview: </span>
                  {synthesizedPrompt}
                </div>
              )}

              <div>
                <p className="text-[11px] text-[#9292A6] mb-1.5">Inspiration examples:</p>
                <div className="flex flex-wrap gap-1.5">
                  {VOICE_DESIGN_EXAMPLES.map((ex) => (
                    <button
                      key={ex.name}
                      type="button"
                      onClick={() => applyExample(ex)}
                      className="min-h-[34px] rounded-lg bg-[#191925] border border-white/[0.06] px-2.5 text-[11px] text-[#E9D5FF] hover:border-[#A78BFA]/40"
                    >
                      {ex.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="design-preview-text" className="block text-xs font-semibold text-[#E9D5FF]">
                  Optional Preview Sentence
                </label>
                <input
                  id="design-preview-text"
                  type="text"
                  value={previewSentence}
                  onChange={(e) => setPreviewSentence(e.target.value)}
                  maxLength={240}
                  placeholder="Default studio greeting will be spoken if left blank"
                  className="mt-1.5 w-full rounded-xl bg-[#09090F] border border-white/[0.06] px-3 py-2 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {!isCreating ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!displayName.trim()) {
                      setErrorMsg('Please enter a voice display name first.');
                      return;
                    }
                    setErrorMsg(null);
                    setShowConfirm(true);
                  }}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-5 py-3 text-sm font-semibold text-[#09090F] hover:bg-[#E9D5FF] active:scale-[0.98]"
                >
                  <Mic2 className="h-4 w-4" />
                  <span>Design Voice Identity</span>
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl bg-[#191925] p-3 text-xs text-[#E9D5FF]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
                    <span>{stageText}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-rose-500/40 text-xs font-semibold text-rose-300"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Cancel</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before expensive API creation */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#191925] border border-white/[0.1] p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-5 w-5 text-[#67E8F9]" />
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Create Custom Voice Identity?
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#9292A6]">
              TELL TALK will send your voice prompt for <strong className="text-[#F5F3FF]">{displayName.trim()}</strong> to Google&apos;s Voices API (`gemini-3.8-flash-tts`), generate a permanent voice ID, and retrieve a short audio sample.
              {lowDataMode ? ' Low-Data Mode is active; sample download will consume mobile data.' : ''}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitDesign()}
                className="min-h-[44px] rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F]"
              >
                Confirm &amp; Create
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
