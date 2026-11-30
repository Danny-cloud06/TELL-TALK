import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { formatBytes } from '../../lib/audioEngine';
import { formatDuration } from '../../lib/textSegmentation';
import type { AudioAnalysisMetrics } from '../../types/studio';
import { WaveformVisualizer } from '../WaveformVisualizer';

interface AudioTrackSource {
  label: string;
  blob: Blob;
  peaks: number[];
  metrics: AudioAnalysisMetrics | null;
}

interface ABComparisonPlayerProps {
  original: AudioTrackSource | null;
  enhanced: AudioTrackSource | null;
  activeSlot: 'A' | 'B';
  onChangeSlot: (slot: 'A' | 'B') => void;
  reducedMotion?: boolean;
  previewNotice?: string | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];

export const ABComparisonPlayer: React.FC<ABComparisonPlayerProps> = ({
  original,
  enhanced,
  activeSlot,
  onChangeSlot,
  reducedMotion = false,
  previewNotice,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlARef = useRef<string | null>(null);
  const urlBRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const urlAState = useRef<string | null>(null);
  const urlBState = useRef<string | null>(null);

  // Manage Blob ObjectURLs cleanly
  useEffect(() => {
    if (urlARef.current) {
      URL.revokeObjectURL(urlARef.current);
      urlARef.current = null;
    }
    if (original?.blob) {
      const next = URL.createObjectURL(original.blob);
      urlARef.current = next;
      urlAState.current = next;
    } else {
      urlAState.current = null;
    }
    return () => {
      if (urlARef.current) {
        URL.revokeObjectURL(urlARef.current);
        urlARef.current = null;
      }
    };
  }, [original?.blob]);

  useEffect(() => {
    if (urlBRef.current) {
      URL.revokeObjectURL(urlBRef.current);
      urlBRef.current = null;
    }
    if (enhanced?.blob) {
      const next = URL.createObjectURL(enhanced.blob);
      urlBRef.current = next;
      urlBState.current = next;
    } else {
      urlBState.current = null;
    }
    return () => {
      if (urlBRef.current) {
        URL.revokeObjectURL(urlBRef.current);
        urlBRef.current = null;
      }
    };
  }, [enhanced?.blob]);

  const activeTrack = activeSlot === 'B' && enhanced ? enhanced : original;

  // Sync <audio> src cleanly while preserving proportional timestamp on A/B switch
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const nextUrl = activeSlot === 'B' && enhanced ? urlBState.current : urlAState.current;
    if (!nextUrl) return;

    const wasPlaying = !audio.paused && Boolean(audio.src);
    const prevDuration = audio.duration || duration || activeTrack.metrics?.durationSec || 0;
    const ratio = prevDuration > 0 ? Math.min(0.99, Math.max(0, audio.currentTime / prevDuration)) : 0;

    audio.src = nextUrl;
    audio.playbackRate = playbackRate;
    audio.load();

    const onLoaded = () => {
      const nextDur = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : activeTrack.metrics?.durationSec || 0;
      setDuration(nextDur);
      if (ratio > 0 && nextDur > 0) {
        const target = Math.min(nextDur - 0.05, ratio * nextDur);
        audio.currentTime = Math.max(0, target);
        setCurrentTime(Math.max(0, target));
      } else {
        setCurrentTime(0);
      }
      if (wasPlaying) {
        void audio.play().catch(() => setIsPlaying(false));
      }
    };

    audio.addEventListener('loadedmetadata', onLoaded, { once: true });
    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
    };
  }, [activeSlot, original?.blob, enhanced?.blob]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  if (!original) {
    return null;
  }

  const effectiveDuration =
    duration > 0 ? duration : activeTrack?.metrics?.durationSec || 0;
  const progress = effectiveDuration > 0 ? currentTime / effectiveDuration : 0;

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaybackError(null);
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    try {
      await audio.play();
      setIsPlaying(true);
    } catch (err: unknown) {
      setIsPlaying(false);
      setPlaybackError(
        err instanceof Error ? `Playback error: ${err.message}` : 'Unable to play audio.'
      );
    }
  };

  const handleRestart = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || effectiveDuration <= 0) return;
    const t = Math.max(0, Math.min(effectiveDuration, ratio * effectiveDuration));
    audio.currentTime = t;
    setCurrentTime(t);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const mOrig = original.metrics;
  const mEnh = enhanced?.metrics;

  return (
    <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-6 space-y-4">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(effectiveDuration);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* A/B Monitor Selector + Track Info */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#9292A6]">
            Active Monitor ·{' '}
            <span className={activeSlot === 'B' && enhanced ? 'text-[#67E8F9]' : 'text-[#E9D5FF]'}>
              {activeSlot === 'B' && enhanced ? 'B: Enhanced Output' : 'A: Original Recording'}
            </span>
          </p>
          <h2 className="mt-0.5 font-display text-lg font-bold text-[#F5F3FF] truncate">
            {activeTrack?.label}
          </h2>
          {previewNotice && activeSlot === 'B' && enhanced && (
            <p className="mt-0.5 text-xs text-[#67E8F9]">{previewNotice}</p>
          )}
        </div>

        {/* Instant A/B Comparison Toggle */}
        <div
          role="group"
          aria-label="Before and after audio comparison"
          className="inline-flex rounded-xl bg-[#09090F] border border-white/[0.08] p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => onChangeSlot('A')}
            className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeSlot === 'A' || !enhanced
                ? 'bg-[#191925] text-[#E9D5FF] border border-[#A78BFA]/40'
                : 'text-[#9292A6] hover:text-[#F5F3FF]'
            }`}
          >
            A · Original
          </button>
          <button
            type="button"
            disabled={!enhanced}
            onClick={() => onChangeSlot('B')}
            className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
              activeSlot === 'B' && enhanced
                ? 'bg-[#191925] text-[#67E8F9] border border-[#67E8F9]/50'
                : 'text-[#9292A6] hover:text-[#F5F3FF]'
            }`}
          >
            B · Enhanced
          </button>
        </div>
      </div>

      {/* Real Signal Waveform Scrubber */}
      <WaveformVisualizer
        peaks={activeTrack?.peaks ?? original.peaks}
        progress={progress}
        isPlaying={isPlaying}
        onSeek={handleSeek}
        reducedMotion={reducedMotion}
      />

      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A78BFA] px-4 text-sm font-semibold text-[#09090F] hover:bg-[#E9D5FF] active:scale-[0.98]"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>{isPlaying ? 'Pause' : currentTime > 0 && currentTime < effectiveDuration ? 'Resume' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRestart()}
            aria-label="Restart playback"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <span className="ml-1 font-mono-tabular text-xs text-[#F5F3FF]">
            {formatDuration(currentTime)}{' '}
            <span className="text-[#9292A6]">/ {formatDuration(effectiveDuration)}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={cycleSpeed}
          aria-label={`Playback speed ${playbackRate}x`}
          className="inline-flex min-h-[44px] min-w-[52px] items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] px-3 font-mono-tabular text-xs font-medium text-[#E9D5FF]"
        >
          {playbackRate}x
        </button>
      </div>

      {/* Measured Before / After Technical Telemetry (Clean Unboxed Metadata) */}
      {mOrig && (
        <div className="pt-3 border-t border-white/[0.06] space-y-1.5 font-mono-tabular text-xs text-[#9292A6]">
          <p className="truncate">
            <span className="text-[#E9D5FF]">Original:</span> {mOrig.formatLabel} ·{' '}
            {(mOrig.sampleRateHz / 1000).toFixed(1)} kHz · {mOrig.channels}ch ·{' '}
            {formatDuration(mOrig.durationSec)} ·{' '}
            {mOrig.integratedLufs !== null ? `${mOrig.integratedLufs} LUFS` : 'LUFS n/a'} ·{' '}
            {mOrig.truePeakDbTp !== null ? `${mOrig.truePeakDbTp} dBTP` : ''} ·{' '}
            {formatBytes(mOrig.byteSize)}
          </p>
          {mEnh && (
            <p className="truncate">
              <span className="text-[#67E8F9]">Enhanced:</span> {mEnh.formatLabel} ·{' '}
              {(mEnh.sampleRateHz / 1000).toFixed(1)} kHz · {mEnh.channels}ch ·{' '}
              {formatDuration(mEnh.durationSec)} ·{' '}
              {mEnh.integratedLufs !== null ? `${mEnh.integratedLufs} LUFS` : 'LUFS n/a'} ·{' '}
              {mEnh.truePeakDbTp !== null ? `${mEnh.truePeakDbTp} dBTP` : ''} · Clipping{' '}
              {(mEnh.clippingRatio * 100).toFixed(2)}%
            </p>
          )}
        </div>
      )}

      {playbackError && (
        <p className="text-xs text-rose-400" role="alert">
          {playbackError}
        </p>
      )}
    </div>
  );
};
