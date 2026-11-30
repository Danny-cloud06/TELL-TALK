import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileAudio,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  Sliders,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { base64ToUint8Array, buildWavBuffer, formatBytes, parseAudioPayload } from '../../lib/audioEngine';
import { blobToBase64 } from '../../lib/audioRecorder';
import { formatDuration } from '../../lib/textSegmentation';
import {
  REQUIRED_ENGLISH_CONSENT_STATEMENT,
  type AudioValidationReport,
  type CustomVoiceProfile,
} from '../../types/studio';
import { MicRecorderCard } from './MicRecorderCard';

interface VoiceReplicationWizardProps {
  lowDataMode: boolean;
  reducedMotion: boolean;
  isOnline: boolean;
  onBack: () => void;
  onVoiceCreated: (voice: CustomVoiceProfile) => Promise<void>;
  onUseVoiceInStudio: (voiceId: string) => void;
  onOpenCollection: () => void;
}

const SAMPLE_READING_SCRIPT =
  'Welcome to my personal voice studio inside Tell Talk. Today I am recording a clear, relaxed speaking sample so my voice can be modeled accurately. Every sentence is spoken at a steady, natural pace in a quiet room, allowing warm resonance, clean consonants, and authentic rhythm to come through without rushing.';

const LARGE_FILE_BYTES = 5 * 1024 * 1024;

export const VoiceReplicationWizard: React.FC<VoiceReplicationWizardProps> = ({
  lowDataMode,
  reducedMotion,
  isOnline,
  onBack,
  onVoiceCreated,
  onUseVoiceInStudio,
  onOpenCollection,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);

  // Step 1: Ownership & metadata
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [languageCode, setLanguageCode] = useState('en-US');
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);

  // Step 2 & 3: Source sample capture & validation
  const [captureMode, setCaptureMode] = useState<'mic' | 'upload'>('mic');
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [sourceMime, setSourceMime] = useState<string>('audio/webm');
  const [sourceFileName, setSourceFileName] = useState<string | undefined>(undefined);
  const [sourceConvertedBase64, setSourceConvertedBase64] = useState<string | null>(null);
  const [sourceReport, setSourceReport] = useState<AudioValidationReport | null>(null);
  const [isValidatingSource, setIsValidatingSource] = useState(false);
  const [sourceValidationError, setSourceValidationError] = useState<string | null>(null);

  // Step 4: Spoken consent recording & validation
  const [consentBlob, setConsentBlob] = useState<Blob | null>(null);
  const [consentMime, setConsentMime] = useState<string>('audio/webm');
  const [consentConvertedBase64, setConsentConvertedBase64] = useState<string | null>(null);
  const [consentReport, setConsentReport] = useState<AudioValidationReport | null>(null);
  const [isValidatingConsent, setIsValidatingConsent] = useState(false);
  const [consentValidationError, setConsentValidationError] = useState<string | null>(null);

  // Step 5 & 6: Replication API submission & final saved result
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdVoice, setCreatedVoice] = useState<CustomVoiceProfile | null>(null);

  // Playback helpers (converted sample & created voice preview)
  const [playingTarget, setPlayingTarget] = useState<'converted' | 'created' | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const submitAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      submitAbortRef.current?.abort();
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingTarget(null);
  };

  const playBlobTarget = async (blob: Blob, target: 'converted' | 'created') => {
    if (playingTarget === target) {
      stopAudio();
      return;
    }
    stopAudio();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const url = URL.createObjectURL(blob);
    audioUrlRef.current = url;
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;
    audio.src = url;
    audio.onended = () => setPlayingTarget(null);
    audio.onerror = () => setPlayingTarget(null);
    await audio.play();
    setPlayingTarget(target);
  };

  const validateAudioOnServer = async (
    blob: Blob,
    mimeType: string,
    role: 'source' | 'consent',
    fileName?: string
  ) => {
    if (role === 'source') {
      setIsValidatingSource(true);
      setSourceValidationError(null);
      setSourceReport(null);
      setSourceConvertedBase64(null);
    } else {
      setIsValidatingConsent(true);
      setConsentValidationError(null);
      setConsentReport(null);
      setConsentConvertedBase64(null);
    }

    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/audio/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          fileName,
          role,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        report?: AudioValidationReport;
        convertedWavBase64?: string;
        error?: string;
      };

      if (!res.ok || !payload.report || !payload.convertedWavBase64) {
        throw new Error(payload.error || `Audio validation failed (HTTP ${res.status}).`);
      }

      if (role === 'source') {
        setSourceReport(payload.report);
        setSourceConvertedBase64(payload.convertedWavBase64);
      } else {
        setConsentReport(payload.report);
        setConsentConvertedBase64(payload.convertedWavBase64);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server audio validation failed.';
      if (role === 'source') {
        setSourceValidationError(msg);
      } else {
        setConsentValidationError(msg);
      }
    } finally {
      if (role === 'source') {
        setIsValidatingSource(false);
      } else {
        setIsValidatingConsent(false);
      }
    }
  };

  const handleSourceFileSelected = (file: File | undefined) => {
    if (!file) return;
    setSourceBlob(file);
    setSourceMime(file.type || 'audio/mpeg');
    setSourceFileName(file.name);
    setSourceReport(null);
    setSourceConvertedBase64(null);
    setSourceValidationError(null);
  };

  const handleProceedToValidation = async () => {
    if (!sourceBlob) return;
    setStep(3);
    await validateAudioOnServer(sourceBlob, sourceMime, 'source', sourceFileName);
  };

  const handleSubmitReplication = async () => {
    if (!isOnline) {
      setSubmitError('An active internet connection is required to submit voice replication.');
      return;
    }
    if (!authorizationConfirmed || !sourceConvertedBase64 || !consentConvertedBase64) {
      setSubmitError('Validated source audio, spoken consent audio, and authorization confirmation are required.');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    const controller = new AbortController();
    submitAbortRef.current = controller;

    try {
      const response = await fetch('/api/voices/replicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          displayName: displayName.trim(),
          description: description.trim() || undefined,
          languageCode,
          authorizationConfirmed: true,
          sourceAudioBase64: sourceConvertedBase64,
          sourceMimeType: 'audio/wav',
          sourceFileName: 'source-24khz.wav',
          consentAudioBase64: consentConvertedBase64,
          consentMimeType: 'audio/wav',
          consentFileName: 'consent-24khz.wav',
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        providerVoiceId?: string;
        displayName?: string;
        description?: string;
        provider?: string;
        modelId?: string;
        expireTime?: string;
        sampleAudioBase64?: string;
        error?: string;
        code?: string;
      };

      if (!response.ok || !payload.providerVoiceId) {
        throw new Error(payload.error || `Voice replication failed (HTTP ${response.status}).`);
      }

      let previewBlob: Blob | undefined;
      let previewDurationSec: number | undefined;
      if (payload.sampleAudioBase64) {
        const bytes = base64ToUint8Array(payload.sampleAudioBase64);
        const parsed = parseAudioPayload(bytes);
        const wavBytes = parsed.isWav
          ? bytes
          : buildWavBuffer(parsed.pcmBytes, parsed.sampleRate, parsed.numChannels, parsed.bitsPerSample);
        previewBlob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
        previewDurationSec = parsed.durationSec;
      }

      // Persist metadata & providerVoiceId in IndexedDB without retaining raw consent audio
      const profile: CustomVoiceProfile = {
        id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        displayName: payload.displayName || displayName.trim(),
        voiceType: 'replicated',
        description:
          payload.description ||
          description.trim() ||
          `Authorized replicated voice profile for ${displayName.trim()}`,
        provider: payload.provider || 'google-gemini-voices',
        providerVoiceId: payload.providerVoiceId,
        modelId: payload.modelId || 'gemini-3.8-flash-tts',
        createdAt: Date.now(),
        expireTime: payload.expireTime,
        status: 'active',
        previewBlob,
        previewDurationSec,
      };

      await onVoiceCreated(profile);
      setCreatedVoice(profile);

      // Explicitly release raw recording & consent buffers from memory
      setSourceBlob(null);
      setSourceConvertedBase64(null);
      setConsentBlob(null);
      setConsentConvertedBase64(null);
      setStep(6);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setSubmitError('Voice replication request was cancelled.');
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Unable to complete voice replication.');
      }
    } finally {
      setIsSubmitting(false);
      submitAbortRef.current = null;
    }
  };

  const stepLabels = [
    '1. Authorization',
    '2. Capture',
    '3. Validate',
    '4. Consent',
    '5. Submit',
    '6. Ready',
  ];

  const convertedSourcePreviewBlob = sourceConvertedBase64
    ? (() => {
        const bytes = base64ToUint8Array(sourceConvertedBase64);
        return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
      })()
    : null;

  return (
    <section className="space-y-6">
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
          Replicate My Voice
        </h1>
        <p className="mt-1 text-sm text-[#9292A6]">
          Consent-verified personal voice replication (VOICE_TYPE_REPLICATED). Requires explicit ownership and a spoken English consent statement.
        </p>
      </div>

      {/* Stepper Indicator (unboxed, clean) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono-tabular text-xs border-b border-white/[0.06] pb-3">
        {stepLabels.map((label, idx) => {
          const stepNum = idx + 1;
          const active = step === stepNum;
          const done = step > stepNum;
          return (
            <span
              key={label}
              className={
                active
                  ? 'font-semibold text-[#67E8F9]'
                  : done
                  ? 'text-[#A78BFA]'
                  : 'text-[#9292A6]/60'
              }
            >
              {label}
            </span>
          );
        })}
      </div>

      {/* STEP 1: Intro & Speaker Ownership Acknowledgement */}
      {step === 1 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#67E8F9] mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Speaker Ownership &amp; Recording Guidance
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
                Google Cloud strictly restricts voice replication to authorized speakers. You will record or upload a clean speech sample, validate audio quality on our server, and record a separate spoken consent statement.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rep-name" className="block text-xs font-semibold text-[#E9D5FF]">
                Voice Profile Name
              </label>
              <input
                id="rep-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Daniel Studio Voice"
                maxLength={60}
                className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="rep-lang" className="block text-xs font-semibold text-[#E9D5FF]">
                Primary Spoken Language
              </label>
              <select
                id="rep-lang"
                value={languageCode}
                onChange={(e) => setLanguageCode(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
              >
                <option value="en-US">English (United States · en-US)</option>
                <option value="en-NG">English (Nigeria · en-NG)</option>
                <option value="en-GB">English (United Kingdom · en-GB)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rep-desc" className="block text-xs font-semibold text-[#E9D5FF]">
              Notes / Voice Description (optional)
            </label>
            <input
              id="rep-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
              placeholder="e.g. Warm personal narration tone recorded in home studio"
              className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
            />
          </div>

          <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-4 text-xs text-[#9292A6] space-y-1.5">
            <p className="font-semibold text-[#F5F3FF]">Recording Guidelines for Best Fidelity:</p>
            <p>· Record 30–60 seconds of clear, uninterrupted speaking (minimum 10 seconds enforced).</p>
            <p>· Use a quiet room with no background music, fan noise, or echo.</p>
            <p>· Server automatically normalizes WAV/MP3/M4A/WebM/OGG inputs to 24 kHz mono 16-bit PCM WAV.</p>
          </div>

          <label className="flex items-start gap-3 rounded-xl bg-[#191925] border border-white/[0.08] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={authorizationConfirmed}
              onChange={(e) => setAuthorizationConfirmed(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#A78BFA]"
            />
            <span className="text-xs leading-relaxed text-[#F5F3FF]">
              I confirm that I am the owner of this voice (or hold explicit documented authorization from the speaker) and understand that a separate spoken consent audio recording is required in Step 4.
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!displayName.trim() || !authorizationConfirmed}
              onClick={() => setStep(2)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Continue to Voice Capture</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Record or Upload Reference Voice Sample */}
      {step === 2 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Capture Reference Voice Sample
              </h2>
              <p className="mt-0.5 text-xs text-[#9292A6]">
                Record directly with your microphone or upload a clean recording (WAV, MP3, M4A, WebM, OGG).
              </p>
            </div>

            <div className="flex rounded-xl bg-[#09090F] border border-white/[0.08] p-1">
              <button
                type="button"
                onClick={() => setCaptureMode('mic')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  captureMode === 'mic'
                    ? 'bg-[#191925] text-[#F5F3FF]'
                    : 'text-[#9292A6] hover:text-[#F5F3FF]'
                }`}
              >
                <Mic className="h-3.5 w-3.5 text-[#67E8F9]" />
                <span>Record</span>
              </button>
              <button
                type="button"
                onClick={() => setCaptureMode('upload')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  captureMode === 'upload'
                    ? 'bg-[#191925] text-[#F5F3FF]'
                    : 'text-[#9292A6] hover:text-[#F5F3FF]'
                }`}
              >
                <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
                <span>Upload File</span>
              </button>
            </div>
          </div>

          {/* Suggested Natural Reading Passage */}
          <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-4">
            <p className="text-[11px] font-semibold text-[#67E8F9]">Suggested Reading Passage</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#E9D5FF]">{SAMPLE_READING_SCRIPT}</p>
          </div>

          {captureMode === 'mic' ? (
            <MicRecorderCard
              label="Reference Voice Recording"
              helperText="Speak naturally at a consistent volume for at least 10 seconds (30–60s ideal)."
              targetDurationHint="10s min · 30–60s ideal"
              reducedMotion={reducedMotion}
              savedBlob={sourceBlob}
              onSaveRecording={(blob, mime) => {
                setSourceBlob(blob);
                setSourceMime(mime);
                setSourceFileName('mic-reference.webm');
                setSourceReport(null);
              }}
              onClearRecording={() => {
                setSourceBlob(null);
                setSourceReport(null);
              }}
            />
          ) : (
            <div className="rounded-2xl bg-[#09090F] border border-dashed border-white/[0.14] p-6 text-center space-y-3">
              <FileAudio className="mx-auto h-8 w-8 text-[#A78BFA]" />
              <div>
                <p className="text-sm font-semibold text-[#F5F3FF]">
                  {sourceFileName || 'Choose an audio recording from your device'}
                </p>
                <p className="mt-1 text-xs text-[#9292A6]">
                  Accepted: WAV, MP3, M4A, WebM, OGG, AAC, FLAC
                </p>
              </div>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.1] px-4 text-xs font-semibold text-[#E9D5FF] hover:border-[#A78BFA]/50">
                <Upload className="h-4 w-4 text-[#67E8F9]" />
                <span>Select Audio File</span>
                <input
                  type="file"
                  accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.aac,.flac"
                  onChange={(e) => handleSourceFileSelected(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {sourceBlob && sourceBlob.size > LARGE_FILE_BYTES && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl bg-amber-950/35 border border-amber-500/30 p-3 text-xs text-amber-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>
                This file is {formatBytes(sourceBlob.size)}.{' '}
                {lowDataMode
                  ? 'Low-Data Mode is active — uploading large uncompressed files uses extra mobile data.'
                  : 'Trimming or keeping recordings between 30–60 seconds helps upload faster on mobile data.'}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
            >
              Back
            </button>
            <button
              type="button"
              disabled={!sourceBlob}
              onClick={() => void handleProceedToValidation()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-40"
            >
              <span>Convert &amp; Validate Audio</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Server Conversion & Validation Report */}
      {step === 3 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Audio Conversion &amp; Quality Inspection
          </h2>

          {isValidatingSource && (
            <div className="flex items-center gap-3 rounded-xl bg-[#09090F] border border-white/[0.06] p-4 text-xs text-[#E9D5FF]">
              <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
              <span>Transcoding to 24 kHz mono 16-bit LE PCM WAV and inspecting acoustic levels...</span>
            </div>
          )}

          {sourceValidationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3.5 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{sourceValidationError}</span>
            </div>
          )}

          {sourceReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3">
                  <p className="text-[11px] text-[#9292A6]">Original Format</p>
                  <p className="mt-1 text-xs font-semibold text-[#F5F3FF] truncate">
                    {sourceReport.originalFormat}
                  </p>
                </div>
                <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3">
                  <p className="text-[11px] text-[#9292A6]">Normalized Output</p>
                  <p className="mt-1 font-mono-tabular text-xs font-semibold text-[#67E8F9]">
                    {sourceReport.sampleRateHz / 1000} kHz · {sourceReport.channels}ch · {sourceReport.bitsPerSample}-bit
                  </p>
                </div>
                <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3">
                  <p className="text-[11px] text-[#9292A6]">Duration &amp; Size</p>
                  <p className="mt-1 font-mono-tabular text-xs font-semibold text-[#F5F3FF]">
                    {formatDuration(sourceReport.durationSec)} · {formatBytes(sourceReport.byteSize)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 font-mono-tabular text-xs text-[#9292A6] flex flex-wrap gap-x-4 gap-y-1">
                <span>Peak: {(sourceReport.peakLevel * 100).toFixed(1)}%</span>
                <span>RMS: {(sourceReport.rmsLevel * 100).toFixed(1)}%</span>
                <span>Clipping: {(sourceReport.clippingRatio * 100).toFixed(2)}%</span>
              </div>

              {sourceReport.errors.map((err, i) => (
                <div
                  key={i}
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>{err}</span>
                </div>
              ))}

              {sourceReport.warnings.map((warn, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-xl bg-amber-950/30 border border-amber-500/30 p-3 text-xs text-amber-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>{warn}</span>
                </div>
              ))}

              {sourceReport.valid && (
                <div className="flex items-center gap-2 text-xs font-medium text-[#67E8F9]">
                  <Check className="h-4 w-4" />
                  <span>Normalized 24 kHz mono WAV passed all quality checks.</span>
                </div>
              )}

              {convertedSourcePreviewBlob && (
                <button
                  type="button"
                  onClick={() => void playBlobTarget(convertedSourcePreviewBlob, 'converted')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
                >
                  {playingTarget === 'converted' ? (
                    <Square className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                  )}
                  <span>{playingTarget === 'converted' ? 'Stop Normalized WAV' : 'Play Normalized WAV'}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
            >
              Re-record / Replace Sample
            </button>

            <button
              type="button"
              disabled={!sourceReport?.valid || isValidatingSource}
              onClick={() => setStep(4)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-40"
            >
              <span>Continue to Spoken Consent</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Mandatory Spoken Consent Recording */}
      {step === 4 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Mandatory Spoken Consent Statement
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
              Google requires a separate spoken recording from the speaker reciting this exact English statement aloud:
            </p>
          </div>

          <blockquote className="rounded-xl bg-[#191925] border border-[#A78BFA]/35 p-4 text-sm font-medium leading-relaxed text-[#F5F3FF]">
            &ldquo;{REQUIRED_ENGLISH_CONSENT_STATEMENT}&rdquo;
          </blockquote>

          <MicRecorderCard
            label="Record Spoken Consent"
            helperText="Read the exact statement above clearly in your normal speaking voice."
            targetDurationHint="Read full sentence"
            reducedMotion={reducedMotion}
            savedBlob={consentBlob}
            onSaveRecording={(blob, mime) => {
              setConsentBlob(blob);
              setConsentMime(mime);
              setConsentReport(null);
              void validateAudioOnServer(blob, mime, 'consent', 'consent-recording.webm');
            }}
            onClearRecording={() => {
              setConsentBlob(null);
              setConsentReport(null);
              setConsentConvertedBase64(null);
              setConsentValidationError(null);
            }}
          />

          {isValidatingConsent && (
            <div className="flex items-center gap-2 text-xs text-[#E9D5FF]">
              <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
              <span>Validating spoken consent audio...</span>
            </div>
          )}

          {consentValidationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{consentValidationError}</span>
            </div>
          )}

          {consentReport && !consentReport.valid && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{consentReport.errors[0]}</span>
            </div>
          )}

          {consentReport?.valid && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#67E8F9]">
              <Check className="h-4 w-4" />
              <span>
                Consent audio validated ({formatDuration(consentReport.durationSec)} · 24 kHz mono WAV).
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
            >
              Back
            </button>
            <button
              type="button"
              disabled={!consentReport?.valid || !consentConvertedBase64 || isValidatingConsent}
              onClick={() => setStep(5)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-40"
            >
              <span>Review &amp; Submit</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Final Review & Submission */}
      {step === 5 && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Confirm &amp; Submit Voice Replication
            </h2>
            <p className="mt-1 text-xs text-[#9292A6]">
              TELL TALK will transmit your validated 24 kHz mono reference sample and spoken consent recording to Google&apos;s Voices API. Raw consent audio is never stored permanently on this device.
            </p>
          </div>

          <div className="divide-y divide-white/[0.06] rounded-xl bg-[#09090F] border border-white/[0.06] text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#9292A6]">Voice Name</span>
              <span className="font-semibold text-[#F5F3FF]">{displayName}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#9292A6]">Source Audio</span>
              <span className="font-mono-tabular text-[#67E8F9]">
                {sourceReport ? `${formatDuration(sourceReport.durationSec)} · 24 kHz WAV` : 'Validated'}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#9292A6]">Spoken Consent</span>
              <span className="font-mono-tabular text-[#67E8F9]">
                {consentReport ? `${formatDuration(consentReport.durationSec)} · Verified` : 'Validated'}
              </span>
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3.5 text-xs text-rose-200 leading-relaxed"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setStep(4)}
              className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF] disabled:opacity-40"
            >
              Back
            </button>

            {!isSubmitting ? (
              <button
                type="button"
                onClick={() => void handleSubmitReplication()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
              >
                <Volume2 className="h-4 w-4" />
                <span>Create Replicated Voice</span>
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-2 text-xs text-[#E9D5FF]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
                  <span>Uploading &amp; verifying consent with Google...</span>
                </span>
                <button
                  type="button"
                  onClick={() => submitAbortRef.current?.abort()}
                  className="min-h-[40px] rounded-xl border border-rose-400/40 px-3 text-xs font-semibold text-rose-300"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 6: Ready & Reusable */}
      {step === 6 && createdVoice && (
        <div className="rounded-2xl bg-[#11111B] border border-[#67E8F9]/30 p-5 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-[#67E8F9]">
                Personal Voice Replicated &amp; Saved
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

          <p className="text-xs leading-relaxed text-[#9292A6]">
            Your voice metadata is saved locally in your Voice Collection and ready for narration synthesis. Raw consent audio has been cleared from browser memory.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {createdVoice.previewBlob && (
              <button
                type="button"
                onClick={() => void playBlobTarget(createdVoice.previewBlob!, 'created')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.1] px-4 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
              >
                {playingTarget === 'created' ? (
                  <Square className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
                )}
                <span>{playingTarget === 'created' ? 'Stop Sample' : 'Play Sample'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onUseVoiceInStudio(createdVoice.providerVoiceId)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              <Sliders className="h-4 w-4" />
              <span>Use in TTS Studio</span>
            </button>

            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-medium text-[#E9D5FF]"
            >
              Open My Voice Collection
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
