import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Camera,
  Check,
  Copy,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Trash2,
  Maximize2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { FloeLogo } from './FloeLogo';

interface FloeCameraPodProps {
  onClose: () => void;
  isGalleryOpen?: boolean;
  onToggleGallery?: (open: boolean) => void;
  label?: string;
}

interface PhotoRecord {
  id: string;
  dataUrl: string;
  filePath?: string;
  timestamp: number;
}

export const FloeCameraPod: React.FC<FloeCameraPodProps> = ({
  onClose,
  isGalleryOpen: controlledGalleryOpen,
  onToggleGallery,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recognizerRef = useRef<GestureRecognizer | null>(null);
  const thumbnailStripRef = useRef<HTMLDivElement | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [flash, setFlash] = useState(false);

  // Photos history & Gallery state
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [galleryViewMode, setGalleryViewMode] = useState<'single' | 'grid'>('single');
  const [isDeleting, setIsDeleting] = useState(false);
  const [internalGalleryOpen, setInternalGalleryOpen] = useState(false);
  const isGalleryOpen =
    controlledGalleryOpen !== undefined ? controlledGalleryOpen : internalGalleryOpen;
  const setGalleryOpen = useCallback(
    (open: boolean) => {
      setInternalGalleryOpen(open);
      onToggleGallery?.(open);
    },
    [onToggleGallery]
  );

  const [flyingPhoto, setFlyingPhoto] = useState<string | null>(null);
  const [thumbnailBounce, setThumbnailBounce] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);
  const [folderNotification, setFolderNotification] = useState(false);

  // Gesture detection flags (runs silently in the background)
  const isGestureEnabled = true;
  const [isModelLoading, setIsModelLoading] = useState(true);
  const [cooldown, setCooldown] = useState(false);

  // Synchronous refs for requestAnimationFrame detection loop
  const countdownRef = useRef<number | null>(null);
  const cooldownRef = useRef(false);

  // Timer duration selector (default 3s, options: 3s, 5s, 10s)
  const [timerDuration, setTimerDuration] = useState<3 | 5 | 10>(3);
  const [isTimerPickerOpen, setIsTimerPickerOpen] = useState(false);

  // Countdown state (displays inside the top-left circular badge)
  const [countdown, setCountdown] = useState<number | null>(null);
  const [gestureDetected, setGestureDetected] = useState(false);

  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  useEffect(() => {
    cooldownRef.current = cooldown;
  }, [cooldown]);

  // Auto-detect previously taken photos from local disk (Documents/Floe/Gallery) on mount and in real-time
  const reloadGalleryPhotos = useCallback(async () => {
    try {
      const loaded = await invoke<Array<{ id: string; data_url: string; file_path: string; timestamp: number }>>(
        'get_camera_photos'
      );
      if (loaded) {
        const records: PhotoRecord[] = loaded.map((p) => ({
          id: p.id,
          dataUrl: p.data_url,
          filePath: p.file_path,
          timestamp: p.timestamp,
        }));
        setPhotos(records);

        // Clamp or adjust selected index if photo was deleted from Explorer
        setSelectedPhotoIndex((prev) => (records.length > 0 ? Math.min(prev, records.length - 1) : 0));

        // If all photos were deleted from Explorer, close gallery view gracefully
        if (records.length === 0) {
          setGalleryOpen(false);
          setGalleryViewMode('single');
        }
      }
    } catch (err) {
      console.warn('Failed to load local photos:', err);
    }
  }, []);

  useEffect(() => {
    reloadGalleryPhotos();
  }, [reloadGalleryPhotos]);

  // Real-time directory sync: auto-updates gallery view immediately when photos are added or deleted in Windows Explorer!
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen('gallery://changed', () => {
      reloadGalleryPhotos();
    })
      .then((unsub) => {
        unlisten = unsub;
      })
      .catch((err) => console.warn('Failed to listen to gallery://changed:', err));

    return () => {
      if (unlisten) unlisten();
    };
  }, [reloadGalleryPhotos]);

  // Start webcam stream on mount
  useEffect(() => {
    let isMounted = true;

    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 640 },
            facingMode: 'user',
          },
          audio: false,
        });

        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            if (isMounted) setIsReady(true);
          };
        }
      } catch (err) {
        console.warn('Webcam permission denied or unavailable:', err);
      }
    }

    initCamera();

    // Cleanup: Stop all tracks to turn off camera LED immediately
    return () => {
      isMounted = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Initialize MediaPipe GestureRecognizer
  useEffect(() => {
    let isMounted = true;

    async function initMediaPipe() {
      try {
        setIsModelLoading(true);
        let vision;
        try {
          vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        } catch {
          vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
          );
        }

        if (!isMounted) return;

        let recognizer: GestureRecognizer;
        const localModel = '/mediapipe/gesture_recognizer.task';
        const cdnModel =
          'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

        try {
          recognizer = await GestureRecognizer.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: localModel,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
          });
        } catch (gpuErr) {
          console.warn('GPU delegate failed, attempting CPU delegate:', gpuErr);
          try {
            recognizer = await GestureRecognizer.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: localModel,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 1,
            });
          } catch {
            recognizer = await GestureRecognizer.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: cdnModel,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 1,
            });
          }
        }

        if (!isMounted) {
          recognizer.close();
          return;
        }

        recognizerRef.current = recognizer;
        setIsModelLoading(false);
      } catch (err) {
        console.warn('Failed to initialize MediaPipe GestureRecognizer:', err);
        if (isMounted) {
          setIsModelLoading(false);
        }
      }
    }

    initMediaPipe();

    return () => {
      isMounted = false;
      if (recognizerRef.current) {
        try {
          recognizerRef.current.close();
        } catch {}
        recognizerRef.current = null;
      }
    };
  }, []);

  // Take photo shutter action & auto-save to Pictures/Floe
  const handleTakePhoto = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 640;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Flip horizontally to match mirror preview
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/png');
    const photoId = Date.now().toString();

    // Trigger shutter flash
    setFlash(true);
    setTimeout(() => setFlash(false), 160);

    // Trigger flying snapshot animation from center to bottom-left
    setFlyingPhoto(dataUrl);

    // Cooldown to prevent immediately re-triggering gesture loop
    setCooldown(true);
    setTimeout(() => setCooldown(false), 2200);

    // Auto-save to Pictures/Floe via Tauri command
    let savedFilePath: string | undefined;
    try {
      savedFilePath = await invoke<string>('save_camera_photo', { dataBase64: dataUrl });
    } catch (err) {
      console.warn('Auto-save to Pictures/Floe failed:', err);
    }

    const newRecord: PhotoRecord = {
      id: photoId,
      dataUrl,
      filePath: savedFilePath,
      timestamp: Date.now(),
    };

    setPhotos((prev) => [newRecord, ...prev]);
    setSelectedPhotoIndex(0);

    // Also copy to clipboard for convenience
    try {
      canvas.toBlob((blob) => {
        if (blob && navigator.clipboard && window.ClipboardItem) {
          navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
        }
      });
    } catch {}
  }, []);

  // Start countdown trigger
  const startCountdown = useCallback(() => {
    if (countdown !== null) return;
    setIsTimerPickerOpen(false);
    setCountdown(timerDuration);
  }, [countdown, timerDuration]);

  // Handle countdown progression
  useEffect(() => {
    if (countdown === null) return;

    if (countdown === 0) {
      handleTakePhoto();
      setCountdown(null);
      return;
    }

    const timer = setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => clearTimeout(timer);
  }, [countdown, handleTakePhoto]);

  // Real-time AI Gesture Recognition via MediaPipe: 2 Fingers (Index & Middle finger / Victory ✌️)
  useEffect(() => {
    if (!isReady || !isGestureEnabled || countdown !== null || cooldown || isModelLoading || isGalleryOpen) {
      setGestureDetected(false);
      return;
    }

    let consecutiveHits = 0;
    let lastVideoTime = -1;
    let lastProcessTime = 0;
    let animationFrameId: number;

    const detectLoop = (time: number) => {
      if (time - lastProcessTime >= 72) {
        lastProcessTime = time;

        const video = videoRef.current;
        const recognizer = recognizerRef.current;

        if (
          video &&
          recognizer &&
          video.readyState >= 2 &&
          !video.paused &&
          video.currentTime !== lastVideoTime &&
          countdownRef.current === null &&
          !cooldownRef.current
        ) {
          lastVideoTime = video.currentTime;
          try {
            const results = recognizer.recognizeForVideo(video, performance.now());
            let isTwoFingers = false;

            // 1. Check MediaPipe gesture category: 'Victory' (✌️ Peace / 2 fingers up)
            if (results && results.gestures && results.gestures.length > 0) {
              const gesturesForHand = results.gestures[0];
              const victoryGesture = gesturesForHand.find(
                (g) => g.categoryName === 'Victory' && g.score >= 0.5
              );
              if (victoryGesture) {
                isTwoFingers = true;
              }
            }

            // 2. Geometric landmark verification for 2 fingers (Index + Middle extended up, Ring + Pinky curled)
            if (!isTwoFingers && results && results.landmarks && results.landmarks.length > 0) {
              const lm = results.landmarks[0];
              // MediaPipe hand landmarks:
              // lm[8] = Index finger tip, lm[6] = Index finger PIP, lm[5] = Index finger MCP
              // lm[12] = Middle finger tip, lm[10] = Middle finger PIP, lm[9] = Middle finger MCP
              // lm[16] = Ring finger tip, lm[14] = Ring finger PIP
              // lm[20] = Pinky finger tip, lm[18] = Pinky finger PIP
              // y coordinate is 0 at top, 1 at bottom.
              const indexExtended = lm[8].y < lm[6].y && lm[8].y < lm[5].y;
              const middleExtended = lm[12].y < lm[10].y && lm[12].y < lm[9].y;
              const ringFolded = lm[16].y > lm[14].y;
              const pinkyFolded = lm[20].y > lm[18].y;

              if (indexExtended && middleExtended && ringFolded && pinkyFolded) {
                isTwoFingers = true;
              }
            }

            if (isTwoFingers) {
              consecutiveHits++;
              if (consecutiveHits >= 3) {
                setGestureDetected(true);
                startCountdown();
                consecutiveHits = 0;
              }
            } else {
              consecutiveHits = Math.max(0, consecutiveHits - 1);
              setGestureDetected(false);
            }
          } catch {}
        }
      }

      animationFrameId = requestAnimationFrame(detectLoop);
    };

    animationFrameId = requestAnimationFrame(detectLoop);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isReady, isGestureEnabled, countdown, cooldown, isModelLoading, isGalleryOpen, startCountdown]);

  // Keyboard navigation & trigger fallback
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isGalleryOpen) {
        if (e.key === 'Escape') {
          if (galleryViewMode === 'grid') {
            setGalleryViewMode('single');
          } else {
            setGalleryOpen(false);
          }
        } else if (e.key === 'ArrowLeft') {
          setSelectedPhotoIndex((prev) => (prev > 0 ? prev - 1 : prev));
        } else if (e.key === 'ArrowRight') {
          setSelectedPhotoIndex((prev) => (prev < photos.length - 1 ? prev + 1 : prev));
        }
        return;
      }

      if (e.code === 'Space' || e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        startCountdown();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGalleryOpen, galleryViewMode, photos.length, setGalleryOpen, startCountdown]);

  const latestPhoto = photos[0];
  const currentPhoto = photos[selectedPhotoIndex] || latestPhoto;

  const handleScrollStrip = (direction: 'left' | 'right') => {
    if (thumbnailStripRef.current) {
      thumbnailStripRef.current.scrollBy({
        left: direction === 'left' ? -130 : 130,
        behavior: 'smooth',
      });
    }
  };

  const copyCurrentPhoto = async () => {
    if (!currentPhoto) return;
    try {
      const res = await fetch(currentPhoto.dataUrl);
      const blob = await res.blob();
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedNotification(true);
        setTimeout(() => setCopiedNotification(false), 2000);
      }
    } catch (err) {
      console.warn('Copy photo failed:', err);
    }
  };

  const deleteCurrentPhoto = async () => {
    if (!currentPhoto || photos.length === 0) return;
    setIsDeleting(true);
    try {
      if (currentPhoto.filePath) {
        await invoke('delete_camera_photo', { filePath: currentPhoto.filePath });
      }
      const newPhotos = photos.filter((_, idx) => idx !== selectedPhotoIndex);
      setPhotos(newPhotos);

      if (newPhotos.length === 0) {
        setGalleryOpen(false);
        setSelectedPhotoIndex(0);
        setGalleryViewMode('single');
      } else {
        setSelectedPhotoIndex((prev) => Math.min(prev, newPhotos.length - 1));
      }
    } catch (err) {
      console.warn('Failed to delete photo:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const openFolderCurrentPhoto = () => {
    if (!currentPhoto?.filePath) return;
    invoke('open_photo_folder', { filePath: currentPhoto.filePath }).catch(() => {});
    setFolderNotification(true);
    setTimeout(() => setFolderNotification(false), 2000);
  };

  return (
    <div className="relative w-full h-full rounded-b-2xl overflow-hidden bg-[#0c0c0e] select-none flex flex-col justify-between">
      {/* Hidden canvas for taking photos */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Shutter Flash Animation */}
      <AnimatePresence>
        {flash && (
          <motion.div
            initial={{ opacity: 0.95 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 z-30 bg-white pointer-events-none"
          />
        )}
      </AnimatePresence>

      {/* Live Video Feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover scale-x-[-1] rounded-b-2xl cursor-pointer"
        onClick={startCountdown}
        title="Click to take photo"
      />

      {/* Loading state indicator */}
      {!isReady && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-2 z-10 text-zinc-400">
          <Camera className="w-6 h-6 animate-pulse text-white" />
          <span className="text-xs">Starting camera...</span>
        </div>
      )}

      {/* Flying Snapshot Animation (Center -> Bottom-Left Thumbnail) */}
      <AnimatePresence>
        {flyingPhoto && (
          <motion.div
            key="flying-snapshot"
            initial={{
              scale: 0.9,
              x: 0,
              y: -8,
              opacity: 1,
              borderRadius: 14,
            }}
            animate={{
              scale: 0.14,
              x: -102,
              y: 92,
              opacity: 0.5,
              borderRadius: 8,
            }}
            transition={{
              duration: 0.58,
              ease: [0.18, 0.89, 0.32, 1],
            }}
            onAnimationComplete={() => {
              setFlyingPhoto(null);
              setThumbnailBounce(true);
              setTimeout(() => setThumbnailBounce(false), 300);
            }}
            className="absolute z-40 w-60 h-45 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none overflow-hidden shadow-2xl border-2 border-white/80"
          >
            <img
              src={flyingPhoto}
              alt="Flying Snapshot"
              className="w-full h-full object-cover"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header Overlay: Circular Floe Logo (Pill Expander / Countdown) & Close Button */}
      <div className="relative z-20 flex items-center justify-between p-2.5 bg-linear-to-b from-black/75 to-transparent">
        {/* Top-Left: Circular Floe Logo / Expandable Pill / Countdown Indicator */}
        <div className="relative">
          <AnimatePresence mode="wait">
            {countdown !== null ? (
              /* 1. COUNTDOWN STATE: Pulsing circular badge */
              <motion.div
                key="countdown-circle"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="w-8 h-8 rounded-full bg-black/80 backdrop-blur-md border border-white/50 flex items-center justify-center shadow-lg relative overflow-hidden"
              >
                <motion.div
                  animate={{ scale: [1, 1.3, 1], opacity: [0.7, 0.15, 0.7] }}
                  transition={{ repeat: Infinity, duration: 1, ease: 'easeInOut' }}
                  className="absolute inset-0 rounded-full border-2 border-white/80 pointer-events-none"
                />
                <motion.span
                  key={countdown}
                  initial={{ scale: 1.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                  className="text-xs font-black text-white font-mono"
                >
                  {countdown}
                </motion.span>
              </motion.div>
            ) : isTimerPickerOpen ? (
              /* 2. EXPANDED PILL STATE: 3s, 5s, 10s options */
              <motion.div
                key="timer-pill"
                initial={{ width: 32, opacity: 0.8 }}
                animate={{ width: 'auto', opacity: 1 }}
                exit={{ width: 32, opacity: 0.8 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                className="h-8 pl-2 pr-1.5 rounded-full bg-black/85 backdrop-blur-xl border border-white/25 flex items-center gap-1 shadow-lg overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setIsTimerPickerOpen(false)}
                  className="p-0.5 rounded-full hover:bg-white/10 text-white/80 transition-colors mr-0.5 cursor-pointer"
                  title="Close timer options"
                >
                  <FloeLogo className="w-3.5 h-3.5 text-white" />
                </button>

                {([3, 5, 10] as const).map((secs) => (
                  <button
                    key={secs}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTimerDuration(secs);
                      setIsTimerPickerOpen(false);
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer ${
                      timerDuration === secs
                        ? 'bg-white text-black shadow-sm font-bold'
                        : 'text-zinc-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {secs}s
                  </button>
                ))}
              </motion.div>
            ) : (
              /* 3. DEFAULT CIRCULAR FLOE BADGE */
              <motion.button
                key="floe-circle"
                type="button"
                onClick={() => setIsTimerPickerOpen(true)}
                title={`Timer: ${timerDuration}s (Click to change)`}
                className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 hover:border-white/40 flex items-center justify-center text-white transition-all active:scale-95 cursor-pointer shadow-md group relative"
              >
                <FloeLogo className="w-4 h-4 text-white group-hover:scale-110 transition-transform" />
                <span className="absolute -bottom-0.5 -right-0.5 text-[8px] font-mono font-bold bg-white/25 text-white px-1 py-0.2 rounded-full backdrop-blur-sm border border-white/20 leading-none">
                  {timerDuration}s
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Right: Close Button */}
        <button
          onClick={onClose}
          title="Close Camera"
          className="p-1.5 rounded-full bg-black/50 hover:bg-black/80 text-white/90 hover:text-white backdrop-blur-md border border-white/10 transition-all active:scale-95 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Bar: Thumbnail (Left), Clean Shutter Trigger (Center), Count Badge (Right) */}
      <div className="relative z-20 flex items-center justify-between px-3.5 pb-3 pt-2 bg-linear-to-t from-black/85 via-black/30 to-transparent">
        {/* Left: Thumbnail Preview Button (Click to open Gallery) */}
        <div className="w-9 h-9 flex items-center justify-center">
          {latestPhoto ? (
            <motion.button
              type="button"
              animate={thumbnailBounce ? { scale: [0.75, 1.25, 0.92, 1] } : { scale: 1 }}
              transition={{ duration: 0.32 }}
              onClick={() => {
                setSelectedPhotoIndex(0);
                setGalleryOpen(true);
              }}
              title="Click to open gallery"
              className="relative w-9 h-9 rounded-lg overflow-hidden border border-white/40 hover:border-white shadow-md active:scale-95 transition-all cursor-pointer group"
            >
              <img
                src={latestPhoto.dataUrl}
                alt="Captured photo"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-white/10 transition-colors" />
            </motion.button>
          ) : (
            <div className="w-9 h-9 rounded-lg border border-white/10 bg-white/4 flex items-center justify-center text-white/25">
              <Camera className="w-4 h-4" />
            </div>
          )}
        </div>

        {/* Center: Tactile Circular Shutter Button (Hidden during countdown/capture) */}
        <div className="flex-1 flex items-center justify-center h-11">
          <AnimatePresence>
            {countdown === null && (
              <motion.button
                key="camera-shutter-btn"
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.7, opacity: 0 }}
                transition={{ duration: 0.16 }}
                type="button"
                onClick={startCountdown}
                title="Take photo"
                className="relative group p-1 rounded-full cursor-pointer active:scale-95 transition-transform"
              >
                <div
                  className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all ${
                    gestureDetected
                      ? 'border-emerald-400 scale-105 shadow-[0_0_12px_rgba(52,211,153,0.5)]'
                      : 'border-white/80 group-hover:border-white'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full transition-all ${
                      gestureDetected
                        ? 'bg-emerald-400 scale-95'
                        : 'bg-white group-hover:scale-105 group-active:scale-90'
                    }`}
                  />
                </div>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Right: Balanced spacer to keep shutter centered (Count badge removed per user request) */}
        <div className="w-9 h-9" />
      </div>

      {/* Gallery View Overlay Modal (Expands within the notch) */}
      <AnimatePresence>
        {isGalleryOpen && currentPhoto && (
          <motion.div
            key="gallery-modal"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 z-50 bg-black flex flex-col justify-between overflow-hidden select-none rounded-b-2xl"
          >
            {/* Top Header: Floats over top in single mode, pinned in grid mode */}
            <div
              className={`z-30 flex items-center justify-between px-3 py-2.5 shrink-0 ${
                galleryViewMode === 'single'
                  ? 'absolute top-0 inset-x-0 bg-linear-to-b from-black/85 via-black/45 to-transparent'
                  : 'relative bg-black/95 border-b border-white/10'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white tracking-wide drop-shadow-md">
                  {galleryViewMode === 'grid' ? 'All Photos' : 'Gallery'}
                </span>
                {photos.length > 0 && (
                  <span className="text-[10px] text-zinc-300 font-mono bg-black/50 backdrop-blur-md px-1.5 py-0.5 rounded-full border border-white/15 drop-shadow-sm">
                    {galleryViewMode === 'grid'
                      ? `${photos.length} photos`
                      : `${selectedPhotoIndex + 1} / ${photos.length}`}
                  </span>
                )}
              </div>

              {/* Action Buttons: Return to Single (in grid mode) / Folder, Copy, Delete, Close */}
              <div className="flex items-center gap-1.5">
                {galleryViewMode === 'grid' && (
                  <button
                    type="button"
                    onClick={() => setGalleryViewMode('single')}
                    className="w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 active:bg-black/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white/90 hover:text-white transition-all cursor-pointer shadow-md"
                    title="Return to single photo view"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Open in Folder Icon Button */}
                <button
                  type="button"
                  onClick={openFolderCurrentPhoto}
                  className="w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 active:bg-black/90 border border-white/20 backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shadow-md"
                  title={folderNotification ? 'Opened in Documents/Floe/Gallery!' : 'Open in Documents/Floe/Gallery folder'}
                >
                  {folderNotification ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                  )}
                </button>

                {/* Copy Image Icon Button (Single view) */}
                {galleryViewMode === 'single' && (
                  <button
                    type="button"
                    onClick={copyCurrentPhoto}
                    className="w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 active:bg-black/90 border border-white/20 backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shadow-md"
                    title={copiedNotification ? 'Copied to clipboard!' : 'Copy image'}
                  >
                    {copiedNotification ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-white/90 hover:text-white" />
                    )}
                  </button>
                )}

                {/* Delete Selected Photo Button (Next to Copy Button) */}
                {galleryViewMode === 'single' && (
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={deleteCurrentPhoto}
                    className="w-7 h-7 rounded-full bg-black/50 hover:bg-red-500/30 active:bg-red-500/40 border border-white/20 hover:border-red-500/40 backdrop-blur-md flex items-center justify-center text-white/90 hover:text-red-400 transition-all cursor-pointer shadow-md disabled:opacity-40"
                    title="Delete selected photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Close Gallery Button (Returns to Camera) */}
                <button
                  type="button"
                  onClick={() => {
                    setGalleryOpen(false);
                    setGalleryViewMode('single');
                  }}
                  className="w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 active:bg-black/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white/90 hover:text-white transition-all cursor-pointer ml-0.5 shadow-md"
                  title="Close gallery (Return to camera)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Gallery Body: Single View vs Full Grid View */}
            {galleryViewMode === 'single' ? (
              <div className="relative w-full h-full flex-1 overflow-hidden">
                {/* 100% Full-Bleed 1:1 Square Photo with ZERO Black Borders */}
                <img
                  src={currentPhoto.dataUrl}
                  alt="Selected result"
                  onDoubleClick={() => {
                    if (currentPhoto.filePath) {
                      invoke('open_photo', { filePath: currentPhoto.filePath }).catch(() => {});
                    }
                  }}
                  title="Double-click to open in Windows Photos"
                  className="absolute inset-0 w-full h-full object-cover select-none cursor-pointer"
                />

                {/* Left & Right Floating Navigation Chevrons directly over image */}
                {photos.length > 1 && (
                  <>
                    {selectedPhotoIndex > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPhotoIndex((prev) => Math.max(0, prev - 1));
                        }}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-black/45 hover:bg-black/75 active:bg-black/90 text-white/90 hover:text-white border border-white/20 backdrop-blur-md cursor-pointer transition-all active:scale-95 shadow-xl"
                        title="Previous photo (Arrow Left)"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    )}
                    {selectedPhotoIndex < photos.length - 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPhotoIndex((prev) => Math.min(photos.length - 1, prev + 1));
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-black/45 hover:bg-black/75 active:bg-black/90 text-white/90 hover:text-white border border-white/20 backdrop-blur-md cursor-pointer transition-all active:scale-95 shadow-xl"
                        title="Next photo (Arrow Right)"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}

                {/* Bottom: Floating Available Images Filmstrip with Scroll Chevrons & Far-Right Grid Button */}
                <div className="absolute bottom-0 inset-x-0 z-30 flex items-center px-2.5 pb-2.5 pt-6 bg-linear-to-t from-black/90 via-black/55 to-transparent">
                  {photos.length > 5 && (
                    <button
                      type="button"
                      onClick={() => handleScrollStrip('left')}
                      className="p-1 rounded-full bg-black/45 hover:bg-black/70 border border-white/20 backdrop-blur-md text-white/80 hover:text-white mr-1.5 cursor-pointer transition-colors shrink-0 active:scale-95 shadow-md"
                      title="Scroll thumbnails left"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <div
                    ref={thumbnailStripRef}
                    className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-0.5 px-0.5 flex-1"
                  >
                    {photos.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setSelectedPhotoIndex(idx)}
                        className={`relative w-11 h-11 rounded-lg shrink-0 overflow-hidden cursor-pointer transition-all ${
                          idx === selectedPhotoIndex
                            ? 'ring-2 ring-white scale-105 shadow-xl border-2 border-white'
                            : 'border border-white/25 opacity-60 hover:opacity-100 hover:scale-102 backdrop-blur-xs'
                        }`}
                        title={`Photo ${idx + 1}`}
                      >
                        <img
                          src={photo.dataUrl}
                          alt={`Thumb ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>

                  {photos.length > 5 && (
                    <button
                      type="button"
                      onClick={() => handleScrollStrip('right')}
                      className="p-1 rounded-full bg-black/45 hover:bg-black/70 border border-white/20 backdrop-blur-md text-white/80 hover:text-white mx-1 cursor-pointer transition-colors shrink-0 active:scale-95 shadow-md"
                      title="Scroll thumbnails right"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Far-Right: Grid Mode Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setGalleryViewMode('grid')}
                    className="w-11 h-11 rounded-lg shrink-0 border border-white/25 bg-black/50 hover:bg-black/75 backdrop-blur-md active:bg-white/20 text-white/80 hover:text-white flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ml-1.5 shadow-md group"
                    title="Open Full Grid View"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-zinc-300 group-hover:text-white group-hover:scale-110 transition-transform" />
                    <span className="text-[8px] font-medium tracking-tight text-zinc-400 group-hover:text-zinc-200">
                      Grid
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* Full Grid List View Mode (Kotak-Kotak Grid) */
              <div className="flex-1 w-full overflow-y-auto no-scrollbar p-3 min-h-0 bg-black/95">
                <div className="grid grid-cols-3 gap-2.5">
                  {photos.map((photo, idx) => (
                    <motion.div
                      key={photo.id}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.15, delay: idx * 0.02 }}
                      onClick={() => {
                        setSelectedPhotoIndex(idx);
                        setGalleryViewMode('single');
                      }}
                      className={`relative aspect-square rounded-xl overflow-hidden cursor-pointer border transition-all group shadow-md ${
                        idx === selectedPhotoIndex
                          ? 'ring-2 ring-white border-white scale-[1.02]'
                          : 'border-white/15 hover:border-white/50 hover:scale-[1.03]'
                      }`}
                      title={`Photo ${idx + 1} - Click to view large`}
                    >
                      <img
                        src={photo.dataUrl}
                        alt={`Photo ${idx + 1}`}
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                        <Maximize2 className="w-5 h-5 text-white/90 drop-shadow-md" />
                      </div>
                      <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-[9px] font-mono text-white/90">
                        {idx + 1}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};


