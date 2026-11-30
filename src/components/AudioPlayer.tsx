import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildDownloadFilename, formatBytes } from '../lib/audioEngine';
import { formatDuration } from '../lib/textSegmentation';
import type { AudioAssetRecord } from '../types/studio';
import { WaveformVisualizer } from './WaveformVisualizer';

interface AudioPlayerProps {
  asset: AudioAssetRecord;
  reducedMotion?: boolean;
  compact?: boolean;
  onPlaybackStart?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  asset,
  reducedMotion = false,
  compact = false,
  onPlaybackStart,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(asset.durationSec || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Create and clean up ObjectURL cleanly whenever asset changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(asset.durationSec || 0);
    setPlaybackError(null);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    const url = URL.createObjectURL(asset.blob);
    objectUrlRef.current = url;

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = url;
      audio.load();
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [asset.id, asset.blob, asset.durationSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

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
      onPlaybackStart?.();
      await audio.play();
      setIsPlaying(true);
    } catch (err) {
      setIsPlaying(false);
      setPlaybackError(
        err instanceof Error ? `Playback failed: ${err.message}` : 'Unable to play WAV audio.'
      );
    }
  };

  const handleRestart = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    try {
      onPlaybackStart?.();
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    const total = duration || asset.durationSec || 0;
    if (!audio || total <= 0) return;
    const targetTime = Math.max(0, Math.min(total, ratio * total));
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  };

  const handleDownload = () => {
    const url = URL.createObjectURL(asset.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildDownloadFilename(asset.title);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const effectiveDuration = duration > 0 ? duration : asset.durationSec;
  const progress = effectiveDuration > 0 ? currentTime / effectiveDuration : 0;

  return (
    <div className="rounded-2xl bg-[#191925] border border-white/[0.08] p-4 sm:p-5">
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(effectiveDuration);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Track Header */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-[#F5F3FF] truncate">
            {asset.title}
          </h3>
          <p className="mt-0.5 text-xs text-[#9292A6] font-mono-tabular">
            {asset.voiceId} · {asset.format} · {(asset.sampleRateHz / 1000).toFixed(0)}kHz · {formatBytes(asset.byteSize)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          aria-label="Download WAV audio"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#11111B] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#F5F3FF] transition-colors hover:border-[#A78BFA]/50 hover:text-[#E9D5FF] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
        >
          <Download className="h-4 w-4 text-[#67E8F9]" />
          <span>WAV</span>
        </button>
      </div>

      {/* Real PCM Waveform Scrubber */}
      <WaveformVisualizer
        peaks={asset.peaks}
        progress={progress}
        isPlaying={isPlaying}
        onSeek={handleSeek}
        reducedMotion={reducedMotion}
      />

      {/* Time Readout + Transport */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#A78BFA] px-4 text-sm font-semibold text-[#09090F] transition-transform hover:bg-[#E9D5FF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
            <span className="ml-1.5">{isPlaying ? 'Pause' : currentTime > 0 && currentTime < effectiveDuration ? 'Resume' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart from beginning"
            title="Restart"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#11111B] border border-white/[0.08] text-[#9292A6] transition-colors hover:text-[#F5F3FF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <span className="ml-1 font-mono-tabular text-xs text-[#F5F3FF]">
            {formatDuration(currentTime)}{' '}
            <span className="text-[#9292A6]">/ {formatDuration(effectiveDuration)}</span>
          </span>
        </div>

        {/* Speed + Volume Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className="inline-flex min-h-[44px] min-w-[48px] items-center justify-center rounded-xl bg-[#11111B] border border-white/[0.08] px-2.5 font-mono-tabular text-xs font-medium text-[#E9D5FF] transition-colors hover:border-[#A78BFA]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
          >
            {playbackRate}x
          </button>

          {!compact && (
            <div className="flex items-center gap-1.5 rounded-xl bg-[#11111B] border border-white/[0.08] px-2.5 min-h-[44px]">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-8 w-8 items-center justify-center text-[#9292A6] hover:text-[#F5F3FF]"
              >
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const nextVol = Number(e.target.value);
                  setVolume(nextVol);
                  if (nextVol > 0 && isMuted) setIsMuted(false);
                }}
                aria-label="Playback volume"
                className="w-16 accent-[#67E8F9] cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>

      {playbackError && (
        <p className="mt-2.5 text-xs text-rose-400" role="alert">
          {playbackError}
        </p>
      )}
    </div>
  );
};
