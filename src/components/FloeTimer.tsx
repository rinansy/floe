import React, { useState } from 'react';
import { Play, Pause } from 'lucide-react';

export interface FloeTimerProps {
  timerSeconds: number;
  isTimerRunning: boolean;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onSetTimeValues: (h: number, m: number, s: number) => void;
  onSetPresetSeconds: (secs: number) => void;
}

export const FloeTimer: React.FC<FloeTimerProps> = ({
  timerSeconds,
  isTimerRunning,
  onToggleTimer,
  onSetTimeValues,
  onSetPresetSeconds,
}) => {
  const [activeCol, setActiveCol] = useState<'h' | 'm' | 's'>('h');

  const h = Math.floor(timerSeconds / 3600);
  const m = Math.floor((timerSeconds % 3600) / 60);
  const s = timerSeconds % 60;

  const pad = (val: number) => (val < 10 ? `0${val}` : `${val}`);

  const prevH = (h - 1 + 24) % 24;
  const nextH = (h + 1) % 24;

  const prevM = (m - 1 + 60) % 60;
  const nextM = (m + 1) % 60;

  const prevS = (s - 1 + 60) % 60;
  const nextS = (s + 1) % 60;

  const handleWheel = (col: 'h' | 'm' | 's', e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 1 : -1;
    let newH = h;
    let newM = m;
    let newS = s;
    if (col === 'h') {
      newH = (h + delta + 24) % 24;
    } else if (col === 'm') {
      newM = (m + delta + 60) % 60;
    } else if (col === 's') {
      newS = (s + delta + 60) % 60;
    }
    onSetTimeValues(newH, newM, newS);
    setActiveCol(col);
  };

  const adjustCol = (col: 'h' | 'm' | 's', delta: number) => {
    let newH = h;
    let newM = m;
    let newS = s;
    if (col === 'h') {
      newH = (h + delta + 24) % 24;
    } else if (col === 'm') {
      newM = (m + delta + 60) % 60;
    } else if (col === 's') {
      newS = (s + delta + 60) % 60;
    }
    onSetTimeValues(newH, newM, newS);
    setActiveCol(col);
  };

  return (
    <div className="relative flex flex-col items-center justify-between w-full h-full py-2 px-1 select-none">
      {/* Top / Center: Roller / Wheel Picker with Capsule Indicator */}
      <div className="flex-1 flex flex-col items-center justify-center select-none">
        {/* Above Faded Values */}
        <div className="flex items-center gap-3 text-xs font-mono text-zinc-600/70 select-none pb-1">
          <button
            onClick={() => adjustCol('h', -1)}
            onMouseEnter={() => setActiveCol('h')}
            onWheel={(e) => handleWheel('h', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(prevH)}
            <span className="text-[10px] ml-0.5">h</span>
          </button>
          <button
            onClick={() => adjustCol('m', -1)}
            onMouseEnter={() => setActiveCol('m')}
            onWheel={(e) => handleWheel('m', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(prevM)}
            <span className="text-[10px] ml-0.5">m</span>
          </button>
          <span className="opacity-0 w-1">:</span>
          <button
            onClick={() => adjustCol('s', -1)}
            onMouseEnter={() => setActiveCol('s')}
            onWheel={(e) => handleWheel('s', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(prevS)}
            <span className="text-[10px] ml-0.5">s</span>
          </button>
        </div>

        {/* Center Main Capsule Pill */}
        <div className="flex items-center bg-[#15161c] border border-white/7 rounded-full px-1.5 py-0.5 shadow-inner select-none">
          {/* Hours Column */}
          <div
            onClick={() => setActiveCol('h')}
            onMouseEnter={() => setActiveCol('h')}
            onWheel={(e) => handleWheel('h', e)}
            className={`flex items-baseline px-1.5 py-0.5 rounded-full cursor-pointer transition-colors duration-75 ${
              activeCol === 'h'
                ? 'bg-[#22242e] shadow-md border border-white/8'
                : 'border border-transparent hover:bg-white/4'
            }`}
          >
            <span className="text-xl font-bold font-mono tracking-tight text-[#2f80ed]">
              {pad(h)}
            </span>
            <span className="text-xs font-semibold text-[#5b9cf6] ml-0.5">h</span>
          </div>

          {/* Minutes Column */}
          <div
            onClick={() => setActiveCol('m')}
            onMouseEnter={() => setActiveCol('m')}
            onWheel={(e) => handleWheel('m', e)}
            className={`flex items-baseline px-1.5 py-0.5 rounded-full cursor-pointer transition-colors duration-75 ${
              activeCol === 'm'
                ? 'bg-[#22242e] shadow-md border border-white/8'
                : 'border border-transparent hover:bg-white/4'
            }`}
          >
            <span className="text-xl font-bold font-mono tracking-tight text-[#2f80ed]">
              {pad(m)}
            </span>
            <span className="text-xs font-semibold text-[#5b9cf6] ml-0.5">m</span>
          </div>

          {/* Colon Separator */}
          <span className="text-base font-bold text-[#5b9cf6]/70 px-0.5 select-none">:</span>

          {/* Seconds Column */}
          <div
            onClick={() => setActiveCol('s')}
            onMouseEnter={() => setActiveCol('s')}
            onWheel={(e) => handleWheel('s', e)}
            className={`flex items-baseline px-1.5 py-0.5 rounded-full cursor-pointer transition-colors duration-75 ${
              activeCol === 's'
                ? 'bg-[#22242e] shadow-md border border-white/8'
                : 'border border-transparent hover:bg-white/4'
            }`}
          >
            <span className="text-xl font-bold font-mono tracking-tight text-[#2f80ed]">
              {pad(s)}
            </span>
            <span className="text-xs font-semibold text-[#5b9cf6] ml-0.5">s</span>
          </div>
        </div>

        {/* Below Faded Values */}
        <div className="flex items-center gap-3 text-xs font-mono text-zinc-600/70 select-none pt-1">
          <button
            onClick={() => adjustCol('h', 1)}
            onMouseEnter={() => setActiveCol('h')}
            onWheel={(e) => handleWheel('h', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(nextH)}
            <span className="text-[10px] ml-0.5">h</span>
          </button>
          <button
            onClick={() => adjustCol('m', 1)}
            onMouseEnter={() => setActiveCol('m')}
            onWheel={(e) => handleWheel('m', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(nextM)}
            <span className="text-[10px] ml-0.5">m</span>
          </button>
          <span className="opacity-0 w-1">:</span>
          <button
            onClick={() => adjustCol('s', 1)}
            onMouseEnter={() => setActiveCol('s')}
            onWheel={(e) => handleWheel('s', e)}
            className="hover:text-zinc-400 transition-colors duration-75 cursor-pointer py-0.5 px-1 rounded"
          >
            {pad(nextS)}
            <span className="text-[10px] ml-0.5">s</span>
          </button>
        </div>
      </div>

      {/* Bottom Horizontal Row: Template Presets on Left & Play Button on Far Right */}
      <div className="flex items-center justify-between w-full px-1.5 pt-2 border-t border-white/6 shrink-0">
        {/* Template Preset Buttons (1m, 5m, 10m) - 15m removed */}
        <div className="flex items-center gap-1">
          {[
            { label: '1m', secs: 60 },
            { label: '5m', secs: 300 },
            { label: '10m', secs: 600 },
          ].map((preset) => (
            <button
              key={preset.secs}
              onClick={() => onSetPresetSeconds(preset.secs)}
              className={`h-6.5 px-2 rounded-full text-[10.5px] font-semibold flex items-center justify-center transition-colors duration-75 cursor-pointer active:scale-95 ${
                timerSeconds === preset.secs
                  ? 'bg-white text-black font-bold shadow-sm'
                  : 'bg-white/8 hover:bg-white/16 text-zinc-300 hover:text-white border border-white/6'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Circular Blue Play / Pause Action Button (Positioned at Far Right) */}
        <button
          onClick={onToggleTimer}
          title={isTimerRunning ? 'Pause' : 'Play'}
          className="w-7.5 h-7.5 rounded-full flex items-center justify-center transition-colors duration-75 cursor-pointer active:scale-95 bg-[#2f80ed] hover:bg-[#256fd1] text-white border border-blue-400/40 shadow-lg shadow-blue-500/25 shrink-0"
        >
          {isTimerRunning ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          )}
        </button>
      </div>
    </div>
  );
};
