import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Video, VideoOff, Copy, Check, Clock, StickyNote, Camera } from 'lucide-react';

export const QuickHub: React.FC = () => {
  // Scratchpad state with persistent storage
  const [scratchText, setScratchText] = useState(() => {
    return localStorage.getItem('floe_scratchpad') || '';
  });
  const [copiedMemo, setCopiedMemo] = useState(false);

  const handleScratchChange = (val: string) => {
    setScratchText(val);
    localStorage.setItem('floe_scratchpad', val);
  };

  const copyScratch = () => {
    navigator.clipboard.writeText(scratchText);
    setCopiedMemo(true);
    setTimeout(() => setCopiedMemo(false), 1500);
  };

  // Pomodoro Focus Timer state
  const [timerDuration, setTimerDuration] = useState(25 * 60);
  const [timeLeft, setTimeLeft] = useState(25 * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0 && isTimerRunning) {
      setIsTimerRunning(false);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, timeLeft]);

  const toggleTimer = () => setIsTimerRunning(!isTimerRunning);
  const resetTimer = (secs: number = timerDuration) => {
    setIsTimerRunning(false);
    setTimerDuration(secs);
    setTimeLeft(secs);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Quick Camera / Mirror Check state (WebRTC)
  const [isCameraActive, setIsCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const toggleCamera = async () => {
    if (isCameraActive) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setIsCameraActive(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 320 },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setIsCameraActive(true);
      } catch (err) {
        console.warn('Webcam permission not granted or device unavailable:', err);
      }
    }
  };

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return (
    <div className="grid grid-cols-3 gap-3 w-full h-full">
      {/* 1. Quick Scratchpad */}
      <div className="flex flex-col gap-1.5 p-2 rounded-xl bg-white/3 border border-white/10 hover:border-white/15 transition-all">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
            <StickyNote className="w-3.5 h-3.5 text-amber-400" />
            <span>Scratchpad</span>
          </div>
          {scratchText && (
            <button
              onClick={copyScratch}
              title="Copy snippet"
              className="p-1 rounded text-white/50 hover:text-white transition-colors"
            >
              {copiedMemo ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
        </div>
        <textarea
          value={scratchText}
          onChange={(e) => handleScratchChange(e.target.value)}
          placeholder="Jot temporary snippet, hex code, or shell command..."
          className="w-full flex-1 bg-transparent text-[11px] text-white/90 placeholder-white/30 resize-none outline-none leading-relaxed font-mono"
        />
      </div>

      {/* 2. Pomodoro Focus Timer */}
      <div className="flex flex-col justify-between p-2 rounded-xl bg-white/3 border border-white/10 hover:border-white/15 transition-all">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
            <span>Focus Timer</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] text-white/50">
            <button
              onClick={() => resetTimer(25 * 60)}
              className={`px-1.5 py-0.5 rounded ${timerDuration === 25 * 60 ? 'bg-indigo-500/30 text-indigo-300' : 'hover:bg-white/10'}`}
            >
              25m
            </button>
            <button
              onClick={() => resetTimer(50 * 60)}
              className={`px-1.5 py-0.5 rounded ${timerDuration === 50 * 60 ? 'bg-indigo-500/30 text-indigo-300' : 'hover:bg-white/10'}`}
            >
              50m
            </button>
          </div>
        </div>

        {/* Timer display */}
        <div className="flex flex-col items-center justify-center my-1">
          <span className="text-2xl font-bold font-mono tracking-wider text-white">
            {formatTimer(timeLeft)}
          </span>
          <div className="w-full bg-white/10 h-1 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-indigo-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${(timeLeft / timerDuration) * 100}%` }}
            />
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={toggleTimer}
            className="flex items-center gap-1 text-xs px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white font-medium transition-colors"
          >
            {isTimerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-0.5" />}
            <span>{isTimerRunning ? 'Pause' : 'Start'}</span>
          </button>
          <button
            onClick={() => resetTimer()}
            title="Reset"
            className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 3. Mirror / Quick Camera Check */}
      <div className="flex flex-col items-center justify-between p-2 rounded-xl bg-white/3 border border-white/10 hover:border-white/15 transition-all overflow-hidden relative">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
            <Camera className="w-3.5 h-3.5 text-cyan-400" />
            <span>Mirror Check</span>
          </div>
          <span className="text-[10px] text-white/40">Pre-call</span>
        </div>

        {/* Video preview / placeholder */}
        <div className="relative w-20 h-20 rounded-full overflow-hidden border border-white/20 bg-black/40 flex items-center justify-center my-1 shadow-inner">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover scale-x-[-1] ${isCameraActive ? 'block' : 'hidden'}`}
          />
          {!isCameraActive && (
            <VideoOff className="w-6 h-6 text-white/20" />
          )}
        </div>

        <button
          onClick={toggleCamera}
          className={`flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-medium transition-all ${
            isCameraActive
              ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
              : 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30'
          }`}
        >
          {isCameraActive ? <VideoOff className="w-3 h-3" /> : <Video className="w-3 h-3" />}
          <span>{isCameraActive ? 'Turn Off' : 'Check Look'}</span>
        </button>
      </div>
    </div>
  );
};
