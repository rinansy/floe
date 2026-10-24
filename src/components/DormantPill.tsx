import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { MediaTrack } from '../types';

interface DormantPillProps {
  track: MediaTrack;
  onClick: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

export const DormantPill: React.FC<DormantPillProps> = ({
  track,
  onClick,
  onHoverStart,
  onHoverEnd,
}) => {
  return (
    <motion.div
      layoutId="floe-shell"
      onClick={onClick}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      initial={{ opacity: 0, y: -20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 340, damping: 28 }}
      className="group relative cursor-pointer flex items-center justify-between px-3.5 h-7 rounded-b-xl floe-glass text-xs text-white/90 shadow-2xl transition-all duration-200 hover:border-white/30"
      style={{
        width: 230,
        boxShadow: `0 4px 20px -2px ${track.isPlaying && track.hasMedia ? track.accentColor + '40' : 'rgba(0,0,0,0.5)'}`,
      }}
    >
      {/* Background ambient glow if media playing */}
      {track.isPlaying && track.hasMedia && (
        <div
          className="absolute inset-0 rounded-b-xl pointer-events-none opacity-25 blur-sm"
          style={{ background: `linear-gradient(to bottom, transparent, ${track.accentColor})` }}
        />
      )}

      {/* Left icon / status */}
      <div className="flex items-center gap-2 z-10 overflow-hidden">
        {track.isPlaying && track.hasMedia && track.title ? (
          <div className="flex items-end gap-0.5 h-3 w-3.5">
            <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '0ms' }} />
            <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '250ms' }} />
            <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '500ms' }} />
            <span className="w-0.5 bg-emerald-400 rounded-full visualizer-bar" style={{ animationDelay: '150ms' }} />
          </div>
        ) : (
          <div className="w-2 h-2 rounded-full bg-cyan-400/80 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
        )}

        <span className="truncate max-w-35 text-[11px] font-medium tracking-tight text-white/80 group-hover:text-white">
          {track.isPlaying && track.hasMedia && track.title ? `${track.title} • ${track.artist}` : 'Floe'}
        </span>
      </div>

      {/* Right pill hint / sparkle */}
      <div className="flex items-center gap-1.5 z-10 text-white/40 group-hover:text-white/80 transition-colors">
        <Sparkles className="w-3 h-3 group-hover:rotate-12 transition-transform duration-300" />
      </div>
    </motion.div>
  );
};
