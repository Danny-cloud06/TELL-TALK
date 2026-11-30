import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Mic, Pause, Play, RotateCcw, Square } from 'lucide-react';
import {
  queryMicPermission,
  selectPreferredRecorderMimeType,
  type MicPermissionState,
} from '../../lib/audioRecorder';
import { formatDuration } from '../../lib/textSegmentation';

interface MicRecorderCardProps {
  label: string;
  helperText?: string;
  targetDurationHint?: string;
  reducedMotion?: boolean;
  savedBlob: Blob | null;
  onSaveRecording: (blob: Blob, mimeType: string) => void;
  onClearRecording: () => void;
}

const BAR_COUNT = 24;

export const MicRecorderCard: React.FC<MicRecorderCardProps> = ({
  label,
  helperText,
  targetDurationHint,
  reducedMotion = false,
  savedBlob,
  onSaveRecording,
  onClearRecording,
}) => {
  const [permission, setPermission] = useState<MicPermissionState>('prompt');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [draftBlob, setDraftBlob] = useState<Blob | null>(savedBlob);
  const [draftMime, setDraftMime] = useState<string>(savedBlob?.type || 'audio/webm');
  const [isPlayingDraft, setIsPlayingDraft] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: BAR_COUNT }, () => 0.14));
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    void queryMicPermission().then(setPermission);
    return () => {
      stopMediaResources();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setDraftBlob(savedBlob);
  }, [savedBlob]);

  const stopMediaResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  const startRecording = async () => {
    setMicError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setPermission('unsupported');
      setMicError('Browser microphone recording is unavailable here. Upload an audio file instead.');
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlayingDraft(false);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      setPermission('granted');
      streamRef.current = stream;

      const mimeType = selectPreferredRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      setDraftMime(actualMime);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const recordedBlob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];
        stopMediaResources();
        setIsRecording(false);
        setLevels(Array.from({ length: BAR_COUNT }, () => 0.14));
        setDraftBlob(recordedBlob);
        onSaveRecording(recordedBlob, actualMime);
      };

      // Lightweight AnalyserNode meter
      if (!reducedMotion && typeof AudioContext !== 'undefined') {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        let lastFrame = 0;
        const sampleMeter = (ts: number) => {
          if (ts - lastFrame > 70) {
            lastFrame = ts;
            analyser.getByteFrequencyData(freqData);
            const nextBars: number[] = [];
            for (let i = 0; i < BAR_COUNT; i++) {
              const bin = freqData[i % freqData.length] ?? 0;
              nextBars.push(Math.max(0.14, Math.min(1, bin / 220)));
            }
            setLevels(nextBars);
          }
          rafRef.current = window.requestAnimationFrame(sampleMeter);
        };
        rafRef.current = window.requestAnimationFrame(sampleMeter);
      }

      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
      }, 300);
    } catch (err: unknown) {
      stopMediaResources();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
        setPermission('denied');
        setMicError(
          'Microphone permission was denied. In Android Chrome, tap the lock/tune icon in the address bar -> Permissions -> Allow Microphone.'
        );
      } else {
        setMicError(`Could not access microphone: ${msg}`);
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const togglePlayDraft = async () => {
    if (!draftBlob) return;
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;

    if (isPlayingDraft) {
      audio.pause();
      setIsPlayingDraft(false);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const url = URL.createObjectURL(draftBlob);
    previewUrlRef.current = url;
    audio.src = url;
    audio.onended = () => setIsPlayingDraft(false);
    await audio.play();
    setIsPlayingDraft(true);
  };

  const handleRedo = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlayingDraft(false);
    }
    setDraftBlob(null);
    setElapsedSec(0);
    onClearRecording();
  };

  return (
    <div className="rounded-2xl bg-[#09090F] border border-white/[0.08] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#F5F3FF]">{label}</p>
          {helperText && <p className="mt-0.5 text-xs text-[#9292A6]">{helperText}</p>}
        </div>
        <span className="font-mono-tabular text-xs text-[#9292A6]">
          Mic: <strong className="text-[#E9D5FF]">{permission}</strong>
        </span>
      </div>

      {/* Recording Waveform & Timer */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-[#11111B] border border-white/[0.06] px-3.5 py-3">
        <div className="flex h-10 flex-1 items-center gap-1" aria-hidden="true">
          {levels.map((val, i) => (
            <span
              key={i}
              className={`block flex-1 rounded-full transition-[height] duration-75 ${
                isRecording ? 'bg-[#67E8F9]' : draftBlob ? 'bg-[#A78BFA]/75' : 'bg-[#9292A6]/25'
              }`}
              style={{ height: `${Math.round(val * 100)}%` }}
            />
          ))}
        </div>
        <div className="shrink-0 text-right">
          <span className="block font-mono-tabular text-sm font-semibold text-[#F5F3FF]">
            {formatDuration(elapsedSec)}
          </span>
          {targetDurationHint && (
            <span className="block font-mono-tabular text-[10px] text-[#9292A6]">
              {targetDurationHint}
            </span>
          )}
        </div>
      </div>

      {micError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{micError}</span>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!isRecording && !draftBlob && (
          <button
            type="button"
            onClick={() => void startRecording()}
            disabled={permission === 'unsupported'}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-40"
          >
            <Mic className="h-4 w-4" />
            <span>Start Recording</span>
          </button>
        )}

        {isRecording && (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>Stop Recording</span>
          </button>
        )}

        {!isRecording && draftBlob && (
          <>
            <button
              type="button"
              onClick={() => void togglePlayDraft()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-semibold text-[#F5F3FF] hover:border-[#67E8F9]/50"
            >
              {isPlayingDraft ? (
                <Pause className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current text-[#67E8F9]" />
              )}
              <span>{isPlayingDraft ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={handleRedo}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Redo</span>
            </button>

            <button
              type="button"
              onClick={() => onSaveRecording(draftBlob, draftMime)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A78BFA]/20 border border-[#A78BFA]/40 px-3.5 py-2 text-xs font-semibold text-[#E9D5FF]"
            >
              <Check className="h-3.5 w-3.5 text-[#67E8F9]" />
              <span>Recording Ready</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
