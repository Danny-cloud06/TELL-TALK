import React, { useCallback, useRef, useState } from 'react';

interface WaveformVisualizerProps {
  peaks: number[];
  progress: number; // 0 to 1
  isPlaying: boolean;
  onSeek: (ratio: number) => void;
  reducedMotion?: boolean;
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  peaks,
  progress,
  isPlaying,
  onSeek,
  reducedMotion = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const safePeaks = peaks.length > 0 ? peaks : Array.from({ length: 64 }, () => 0.18);
  const clampedProgress = Math.max(0, Math.min(1, progress));

  const computeRatioFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    onSeek(computeRatioFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    onSeek(computeRatioFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(1, clampedProgress + 0.05));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, clampedProgress - 0.05));
    }
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={0}
      aria-label="Audio waveform seek bar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clampedProgress * 100)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className="relative flex h-16 w-full cursor-pointer touch-none select-none items-center gap-[2px] rounded-xl bg-[#09090F]/80 px-2.5 py-2 border border-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
    >
      {safePeaks.map((amp, idx) => {
        const barRatio = (idx + 0.5) / safePeaks.length;
        const isPlayed = barRatio <= clampedProgress;
        const isPlayheadBar = Math.abs(barRatio - clampedProgress) < 1.5 / safePeaks.length;
        const heightPct = Math.max(14, Math.min(96, Math.round(amp * 100)));

        return (
          <div
            key={idx}
            className="flex h-full flex-1 items-center justify-center"
          >
            <span
              className={`block w-full rounded-full transition-colors duration-100 ${
                isPlayheadBar
                  ? 'bg-[#E9D5FF]'
                  : isPlayed
                  ? 'bg-[#67E8F9]'
                  : 'bg-[#9292A6]/30'
              } ${isPlaying && isPlayheadBar && !reducedMotion ? 'animate-wave-bar' : ''}`}
              style={{
                height: `${heightPct}%`,
                animationDelay: `${(idx % 5) * 60}ms`,
              }}
            />
          </div>
        );
      })}
    </div>
  );
};
