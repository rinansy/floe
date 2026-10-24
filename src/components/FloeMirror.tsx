import React, { useState, useRef, useEffect } from 'react';
import { Camera } from 'lucide-react';

interface FloeMirrorProps {
  label?: string;
}

export const FloeMirror: React.FC<FloeMirrorProps> = ({ label = 'Mirror' }) => {
  const [isActive, setIsActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const toggleCamera = async () => {
    if (isActive) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setIsActive(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 240, height: 240 },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setIsActive(true);
      } catch (err) {
        console.warn('Webcam permission not granted or device unavailable:', err);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <div className="flex flex-col items-center justify-center shrink-0 w-17">
      <button
        onClick={toggleCamera}
        title={isActive ? 'Click to turn off camera' : 'Click to check camera mirror'}
        className={`group relative w-16 h-16 rounded-full flex flex-col items-center justify-center transition-all duration-200 overflow-hidden ${
          isActive
            ? 'border-2 border-white/60 shadow-[0_0_16px_rgba(255,255,255,0.2)]'
            : 'bg-white/4 hover:bg-white/8 border border-white/10 hover:border-white/25'
        }`}
      >
        {/* Live video feed */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover scale-x-[-1] rounded-full ${
            isActive ? 'block' : 'hidden'
          }`}
        />

        {/* Inactive state: Webcam icon + Mirror text */}
        {!isActive && (
          <div className="flex flex-col items-center justify-center gap-1 text-zinc-400 group-hover:text-white transition-colors">
            <Camera className="w-5 h-5 stroke-[1.8]" />
            <span className="text-[10px] font-medium tracking-tight">{label}</span>
          </div>
        )}
      </button>
    </div>
  );
};
