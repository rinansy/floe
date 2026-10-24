import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Play, Pause, SkipBack, SkipForward, Music } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { MediaTrack, MediaPlatform } from '../types';
import { smartCropToSquare } from '../utils/smartCrop';

interface FloeMusicPlayerProps {
  track: MediaTrack;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
}

// Brand SVG Icons for supported platforms
export const PlatformIcon: React.FC<{ platform?: MediaPlatform; className?: string }> = ({
  platform = 'floe',
  className = 'w-3.5 h-3.5',
}) => {
  switch (platform) {
    case 'spotify':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <circle cx="12" cy="12" r="12" fill="#1DB954" />
          <path
            d="M17.5 16.2c-.2.3-.6.4-.9.2-2.5-1.5-5.6-1.9-9.3-1-.4.1-.7-.1-.8-.5-.1-.4.1-.7.5-.8 4.1-1 7.6-.5 10.3 1.2.4.2.4.6.2.9zm1.3-2.8c-.3.4-.8.5-1.2.3-2.8-1.7-7.1-2.2-10.4-1.2-.5.1-.9-.2-1.1-.6-.1-.5.2-.9.6-1.1 3.8-1.2 8.5-.6 11.8 1.4.4.2.5.8.3 1.2zm.1-3C15.5 8.4 9.8 8.2 6.5 9.2c-.6.2-1.2-.2-1.3-.7-.2-.6.2-1.2.7-1.3 3.9-1.2 10.2-1 14.1 1.3.5.3.7 1 .4 1.5-.3.6-1 .7-1.5.4z"
            fill="#000000"
          />
        </svg>
      );
    case 'apple_music':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect width="24" height="24" rx="6" fill="url(#apple-grad)" />
          <defs>
            <linearGradient id="apple-grad" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FA586A" />
              <stop offset="1" stopColor="#FA233B" />
            </linearGradient>
          </defs>
          <path
            d="M17.2 6.5c-.3 0-.6.1-.8.3l-6.2 3.8c-.4.2-.6.7-.6 1.1v5.1c-.5-.3-1.1-.4-1.8-.4-1.5 0-2.8 1-2.8 2.3 0 1.3 1.3 2.3 2.8 2.3s2.8-1 2.8-2.3v-5.9l5.3-3.2v3.6c-.5-.3-1.1-.4-1.8-.4-1.5 0-2.8 1-2.8 2.3 0 1.3 1.3 2.3 2.8 2.3s2.8-1 2.8-2.3V7.3c0-.5-.4-.8-.9-.8z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect width="24" height="24" rx="6" fill="#FF0000" />
          <path d="M10 8.5l5.5 3.5-5.5 3.5v-7z" fill="#FFFFFF" />
        </svg>
      );
    case 'soundcloud':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect width="24" height="24" rx="6" fill="url(#sc-grad)" />
          <defs>
            <linearGradient id="sc-grad" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FF7700" />
              <stop offset="1" stopColor="#FF3300" />
            </linearGradient>
          </defs>
          <path
            d="M18.8 13.8c-.1-1.7-1.5-3-3.2-3-.3 0-.7.1-1 .2C14.2 9.2 12.5 8 10.5 8c-.4 0-.8.1-1.2.2v8.3h9.4c1.1 0 2-.9 2-2 0-.9-.7-1.6-1.6-1.7h-.3zM8 11.2c-.3-.2-.6-.4-1-.4s-.7.2-1 .4v5.3c.3.2.6.4 1 .4s.7-.2 1-.4v-5.3z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect width="24" height="24" rx="6" fill="#000000" />
          <path
            d="M16.5 8.2c-1.1-.7-1.8-1.9-1.9-3.2h-2.3v10.3c0 1.5-1.2 2.7-2.7 2.7s-2.7-1.2-2.7-2.7 1.2-2.7 2.7-2.7c.3 0 .6.1.9.2v-2.4c-.3 0-.6-.1-.9-.1-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5V10c1.1.8 2.5 1.2 3.9 1.2V8.9c-1 0-1.8-.3-2.5-.7z"
            fill="#25F4EE"
          />
          <path
            d="M16.1 8.6c-1-.7-1.7-1.8-1.8-3.1h-2v10c0 1.5-1.2 2.7-2.7 2.7-.4 0-.8-.1-1.1-.3 1.2 1.3 3.1 1.6 4.7.7.9-.5 1.5-1.5 1.5-2.6V10c1.1.8 2.5 1.2 3.9 1.2V8.9c-.9 0-1.8-.3-2.5-.7z"
            fill="#FE2C55"
            style={{ mixBlendMode: 'screen' }}
          />
        </svg>
      );
    default:
      return (
        <div className="w-full h-full rounded-full bg-white/20 flex items-center justify-center">
          <span className="text-[8px] font-bold text-white">♪</span>
        </div>
      );
  }
};

export const FloeMusicPlayer: React.FC<FloeMusicPlayerProps> = ({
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
  const [smartCroppedCover, setSmartCroppedCover] = useState<string>(track.coverUrl || '');

  // Asynchronously compute AI Smart-Cropped 1:1 image on thumbnail change
  useEffect(() => {
    let isCancelled = false;
    const rawCover = track.originalCoverUrl || track.coverUrl;
    if (rawCover) {
      smartCropToSquare(rawCover, 256).then((cropped) => {
        if (!isCancelled && cropped) {
          setSmartCroppedCover(cropped);
        }
      });
    } else {
      setSmartCroppedCover('');
    }
    return () => {
      isCancelled = true;
    };
  }, [track.coverUrl, track.originalCoverUrl]);

  const formatTime = (secs: number) => {
    const safeSecs = Math.max(0, Math.floor(secs));
    const m = Math.floor(safeSecs / 60);
    const s = Math.floor(safeSecs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const currentPosition = isDragging && dragSeconds !== null ? dragSeconds : track.position;
  const progressPercent = Math.min(
    100,
    Math.max(0, (currentPosition / (track.duration || 1)) * 100)
  );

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

  // Check if there is active audio to display
  const hasActiveAudio = Boolean(track.hasMedia && track.title);

  if (!hasActiveAudio) {
    return (
      <div className="flex flex-col justify-between flex-1 min-w-52.5 max-w-65 h-full py-0.5 px-3 select-none">
        {/* Top section: Placeholder Artwork + Status */}
        <div className="flex items-center gap-3.5 flex-1 min-h-0">
          {/* Large Rounded Artwork Placeholder */}
          <div className="relative w-24 h-24 rounded-2xl overflow-hidden shrink-0 bg-white/3 border border-white/8 shadow-inner flex items-center justify-center">
            <Music className="w-8 h-8 text-zinc-500/60 stroke-[1.5]" />
          </div>

          {/* Right Info: 3 stacked rows matching active layout */}
          <div className="flex flex-col justify-between h-24 flex-1 min-w-0 py-0.5">
            {/* Row 1: Status */}
            <span className="text-[13px] font-semibold text-zinc-300 tracking-tight leading-snug">
              No media playing
            </span>

            {/* Row 2: Subtitle */}
            <div className="flex items-center min-w-0 py-0.5">
              <span className="text-[11px] text-zinc-500 font-medium truncate leading-normal pb-0.5">
                Spotify, YouTube, Music...
              </span>
            </div>

            {/* Row 3: Inactive Controller (Visual Balance) */}
            <div className="flex items-center gap-3 opacity-30 select-none pointer-events-none">
              <div className="p-1 text-zinc-500">
                <SkipBack className="w-4 h-4 fill-current" />
              </div>
              <div className="p-1.5 rounded-full bg-white/20 text-zinc-400">
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </div>
              <div className="p-1 text-zinc-500">
                <SkipForward className="w-4 h-4 fill-current" />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom section: Inactive Scrubber Track */}
        <div className="flex flex-col gap-1 w-full pt-1.5 opacity-30 select-none pointer-events-none">
          <div className="w-full h-1.5 bg-white/10 rounded-full" />
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
            <span>0:00</span>
            <span>0:00</span>
          </div>
        </div>
      </div>
    );
  }

  // Platform brand label
  const platformLabel = (track.platform || 'floe').replace('_', ' ').toUpperCase();

  return (
    <div className="flex flex-col justify-between flex-1 min-w-52.5 max-w-65 h-full py-0.5 px-3 select-none">
      {/* Top section: Large Smart-Cropped Artwork + 3 Rows (Title, Platform & Artist, Controls) */}
      <div className="flex items-center gap-3.5 flex-1 min-h-0">
        {/* Large Rounded Artwork with AI Smart-Crop & Floating Platform Badge */}
        <div className="relative w-24 h-24 rounded-2xl overflow-hidden shrink-0 bg-white/10 border border-white/10 shadow-xl group/art">
          {smartCroppedCover || track.coverUrl ? (
            <img
              src={smartCroppedCover || track.coverUrl}
              alt={track.title}
              className="w-full h-full object-cover transition-opacity duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white/50 font-bold text-2xl">
              ♪
            </div>
          )}

          {/* Floating Platform Brand Pill (Top Left of Artwork) */}
          {track.platform && track.platform !== 'floe' && (
            <div
              className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full p-0.5 bg-black/60 backdrop-blur-md border border-white/15 shadow-lg flex items-center justify-center transition-transform group-hover/art:scale-110"
              title={`Playing from ${platformLabel}`}
            >
              <PlatformIcon platform={track.platform} className="w-3.5 h-3.5" />
            </div>
          )}

          {/* Playing Visualizer Equalizer Overlay */}
          {track.isPlaying && (
            <div className="absolute inset-0 bg-black/35 flex items-end justify-center pb-1.5 gap-0.5 pointer-events-none">
              <span className="w-0.5 bg-white rounded-full visualizer-bar" style={{ animationDelay: '0ms' }} />
              <span className="w-0.5 bg-white rounded-full visualizer-bar" style={{ animationDelay: '200ms' }} />
              <span className="w-0.5 bg-white rounded-full visualizer-bar" style={{ animationDelay: '400ms' }} />
            </div>
          )}
        </div>

        {/* Right Info: Exactly 3 stacked rows */}
        <div className="flex flex-col justify-between h-24 flex-1 min-w-0 py-0.5">
          {/* Row 1: Title (max 2 lines with ellipsis) */}
          <span
            className="text-[13px] font-bold text-white tracking-tight leading-snug line-clamp-2 overflow-hidden text-ellipsis"
            title={track.title}
          >
            {track.title}
          </span>

          {/* Row 2: Platform Badge & Artist */}
          <div className="flex items-center gap-1.5 min-w-0 py-0.5">
            {track.platform && track.platform !== 'floe' && (
              <span className="shrink-0 flex items-center">
                <PlatformIcon platform={track.platform} className="w-3.5 h-3.5" />
              </span>
            )}
            <span
              className="text-[11px] text-zinc-400 font-medium truncate leading-normal pb-0.5"
              title={track.artist}
            >
              {track.artist}
            </span>
          </div>

          {/* Row 3: Controller (Previous, Play/Pause, Next) */}
          <div className="flex items-center gap-3">
            <button
              onClick={onPrev}
              title="Previous"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/8 transition-all active:scale-95 cursor-pointer"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              onClick={onTogglePlay}
              title={track.isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 rounded-full bg-white text-black hover:bg-zinc-200 transition-all active:scale-95 cursor-pointer shadow-md"
            >
              {track.isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            <button
              onClick={onNext}
              title="Next"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/8 transition-all active:scale-95 cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom section: Scrubber Track with Real-Time Dragging + Floating Time Pill */}
      <div className="flex flex-col gap-1 w-full pt-1.5">
        {/* Interactive Scrub Track Container */}
        <div
          ref={progressBarRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="relative w-full h-5 flex items-center cursor-pointer group/scrub touch-none select-none"
        >
          {/* Floating Timestamp Tooltip while Hovering or Dragging */}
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

          {/* Background Groove Track */}
          <div className="w-full h-1.5 group-hover/scrub:h-2 bg-white/15 rounded-full overflow-hidden transition-all duration-150">
            {/* Filled Progress Bar */}
            <div
              className={`h-full rounded-full transition-[height] duration-150 ${
                isDragging ? 'bg-white' : 'bg-white/90'
              }`}
              style={{
                width: `${progressPercent}%`,
                transition: isDragging ? 'none' : 'width 100ms linear',
              }}
            />
          </div>

          {/* Pill Thumb Handle with Spring Scale */}
          <motion.div
            animate={{
              scale: isDragging ? 1.3 : isHovered ? 1.15 : 1,
            }}
            transition={{ type: 'spring', stiffness: 450, damping: 25 }}
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-lg pointer-events-none transition-colors ${
              isDragging
                ? 'w-4 h-2.5 ring-4 ring-white/30 shadow-white/30'
                : 'w-3.5 h-2 shadow-md border border-black/10'
            }`}
            style={{ left: `${progressPercent}%` }}
          />
        </div>

        {/* Real-time Timestamps */}
        <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
          <span className={isDragging ? 'text-white font-bold transition-colors' : 'transition-colors'}>
            {formatTime(currentPosition)}
          </span>
          <span>{formatTime(track.duration)}</span>
        </div>
      </div>
    </div>
  );
};
