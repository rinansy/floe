import React from 'react';
import { motion } from 'framer-motion';
import { Volume2, Music, Bell, Play, Pause, ChevronRight } from 'lucide-react';
import { MediaTrack } from '../types';

interface CompactHUDProps {
  track: MediaTrack;
  title?: string;
  subtitle?: string;
  iconType?: 'media' | 'volume' | 'timer' | 'alert';
  onClick: () => void;
}

export const CompactHUD: React.FC<CompactHUDProps> = ({
  track,
  title = track.title,
  subtitle = track.artist,
  iconType = 'media',
  onClick,
}) => {
  return (
    <motion.div
      layoutId="floe-shell"
      onClick={onClick}
      initial={{ opacity: 0, y: -25, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -15, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 350, damping: 28 }}
      className="group relative cursor-pointer flex items-center justify-between px-4 h-12 rounded-b-2xl floe-glass text-white shadow-2xl transition-all duration-200 border-t-0"
      style={{
        width: 350,
        boxShadow: `0 10px 30px -5px ${track.accentColor ? track.accentColor + '50' : 'rgba(0,0,0,0.6)'}`,
      }}
    >
      {/* Dynamic ambient cover art tint */}
      <div
        className="absolute inset-0 rounded-b-2xl pointer-events-none opacity-20 blur-md transition-opacity duration-300"
        style={{ background: `radial-gradient(ellipse at 50% 0%, ${track.accentColor || '#6366f1'} 0%, transparent 80%)` }}
      />

      <div className="flex items-center gap-3 z-10 overflow-hidden">
        {/* Cover Art thumbnail or Icon */}
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={track.title}
            className="w-8 h-8 rounded-lg object-cover shadow-md border border-white/10"
          />
        ) : (
          <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center border border-white/10">
            {iconType === 'volume' ? (
              <Volume2 className="w-4 h-4 text-cyan-400" />
            ) : iconType === 'alert' ? (
              <Bell className="w-4 h-4 text-amber-400" />
            ) : (
              <Music className="w-4 h-4 text-emerald-400" />
            )}
          </div>
        )}

        <div className="flex flex-col overflow-hidden">
          <span className="truncate text-xs font-semibold text-white/95">
            {title}
          </span>
          <span className="truncate text-[10px] text-white/60">
            {subtitle}
          </span>
        </div>
      </div>

      {/* Right mini actions */}
      <div className="flex items-center gap-2 z-10">
        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white/80 group-hover:bg-white/20 group-hover:text-white transition-all">
          {track.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-0.5" />}
        </div>
        <ChevronRight className="w-3.5 h-3.5 text-white/40 group-hover:translate-x-0.5 transition-transform" />
      </div>
    </motion.div>
  );
};
