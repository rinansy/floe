import React, { useState, useRef, useCallback } from 'react';
import { Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { MediaTrack } from '../types';

interface MediaControllerProps {
  track: MediaTrack;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
}

export const MediaController: React.FC<MediaControllerProps> = ({
  track,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
}) => {
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragSeconds, setDragSeconds] = useState<number | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const formatTime = (secs: number) => {
    const safeSecs = Math.max(0, Math.floor(secs));
    const m = Math.floor(safeSecs / 60);
    const s = Math.floor(safeSecs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const currentPosition = isDragging && dragSeconds !== null ? dragSeconds : track.position;
  const progressPercent = Math.min(100, Math.max(0, (currentPosition / (track.duration || 1)) * 100));

  const calculateSecondsFromEvent = useCallback(
    (clientX: number) => {
      if (!progressBarRef.current) return 0;
      const rect = progressBarRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Math.round(ratio * (track.duration || 1));
    },
    [track.duration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const secs = calculateSecondsFromEvent(e.clientX);
    setDragSeconds(secs);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const secs = calculateSecondsFromEvent(e.clientX);
    setDragSeconds(secs);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      const secs = dragSeconds !== null ? dragSeconds : calculateSecondsFromEvent(e.clientX);
      onSeek(secs);
      setDragSeconds(null);
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handlePointerCancel = () => {
    if (isDragging) {
      setDragSeconds(null);
      setIsDragging(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5 w-full">
      {/* Top row: Artwork + Track details + Ambient Glow */}
      <div className="flex items-center gap-4">
        {/* Cover Art with subtle glow */}
        <div className="relative group/art shrink-0">
          <div
            className="absolute -inset-1 rounded-2xl opacity-40 blur-md transition-opacity duration-300 group-hover/art:opacity-75"
            style={{ backgroundColor: track.accentColor }}
          />
          {track.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              className="relative w-16 h-16 rounded-xl object-cover shadow-xl border border-white/15"
            />
          ) : (
            <div
              className="relative w-16 h-16 rounded-xl flex items-center justify-center font-bold text-lg text-white/70 shadow-xl border border-white/15"
              style={{
                background: `linear-gradient(135deg, ${track.accentColor} 0%, rgba(15,15,18,0.9) 100%)`,
              }}
            >
              ♪
            </div>
          )}

          {/* Mini active equalizer overlay */}
          {track.isPlaying && (
            <div className="absolute bottom-1 right-1 bg-black/60 backdrop-blur-sm px-1 py-0.5 rounded flex items-end gap-0.5 border border-white/20">
              <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '0ms' }} />
              <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '200ms' }} />
              <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '400ms' }} />
            </div>
          )}
        </div>

        {/* Track Title, Artist, Album */}
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-white/10 text-white/70">
              Now Playing
            </span>
            <span className="text-[10px] text-white/40 truncate">
              {track.album || 'Windows SMTC'}
            </span>
          </div>

          <h3 className="text-sm font-bold text-white tracking-tight truncate mt-0.5">
            {track.title}
          </h3>
          <p className="text-xs text-white/60 truncate">
            {track.artist}
          </p>
        </div>

        {/* Transport controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={onPrev}
            title="Previous Track"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-all active:scale-95"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            onClick={onTogglePlay}
            title={track.isPlaying ? 'Pause' : 'Play'}
            className="w-10 h-10 rounded-full flex items-center justify-center bg-white text-black hover:bg-white/90 shadow-lg shadow-white/20 transition-all active:scale-90"
          >
            {track.isPlaying ? (
              <Pause className="w-4 h-4 fill-current text-black" />
            ) : (
              <Play className="w-4 h-4 fill-current text-black ml-0.5" />
            )}
          </button>

          <button
            onClick={onNext}
            title="Next Track"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-all active:scale-95"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>

      {/* Timeline Scrub Bar with Real-Time Dragging */}
      <div className="flex flex-col gap-1 w-full pt-1">
        <div
          ref={progressBarRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="relative h-4 w-full flex items-center cursor-pointer group/bar touch-none select-none"
        >
          {/* Floating Time Tooltip */}
          <AnimatePresence>
            {(isDragging || isHovered) && (
              <motion.div
                initial={{ opacity: 0, y: 4, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.9 }}
                transition={{ duration: 0.12 }}
                className="absolute -top-5 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-black/90 border border-white/20 backdrop-blur-md shadow-xl text-[9px] font-mono font-bold text-white pointer-events-none z-30 whitespace-nowrap"
                style={{ left: `${progressPercent}%` }}
              >
                {formatTime(currentPosition)}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Groove Track */}
          <div className="w-full h-1.5 group-hover/bar:h-2 bg-white/10 rounded-full overflow-hidden transition-all duration-150">
            {/* Progress fill */}
            <div
              className="h-full rounded-full"
              style={{
                width: `${progressPercent}%`,
                background: `linear-gradient(90deg, ${track.accentColor || '#38bdf8'}, #60a5fa)`,
                transition: isDragging ? 'none' : 'width 100ms linear',
              }}
            />
          </div>

          {/* Thumb marker with spring scale */}
          <motion.div
            animate={{
              scale: isDragging ? 1.3 : isHovered ? 1.15 : 1,
            }}
            transition={{ type: 'spring', stiffness: 450, damping: 25 }}
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-md pointer-events-none transition-colors ${
              isDragging ? 'w-4 h-2.5 ring-4 ring-white/30' : 'w-3.5 h-2 shadow-md'
            }`}
            style={{ left: `${progressPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[10px] text-white/50 px-0.5 font-mono">
          <span className={isDragging ? 'text-white font-bold transition-colors' : 'transition-colors'}>
            {formatTime(currentPosition)}
          </span>
          <span>{formatTime(track.duration)}</span>
        </div>
      </div>
    </div>
  );
};
