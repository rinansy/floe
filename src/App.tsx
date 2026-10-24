import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useMotionValue, animate } from 'framer-motion';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { HardDrive, Camera, Settings, FilePlus } from 'lucide-react';
import { FloeLogo } from './components/FloeLogo';
import { FloeMusicPlayer } from './components/FloeMusicPlayer';
import { FloeCalendarAgenda, AgendaItem } from './components/FloeCalendarAgenda';
import { FloeTimer } from './components/FloeTimer';
import { FloeTodoList, DEFAULT_SHEETS, NoteSheet } from './components/FloeTodoList';
import { FloeStickyNote } from './components/FloeStickyNote';
import { TaskStatus } from './components/TriStateCheckbox';
import { FloeSettingsView } from './components/FloeSettingsView';
import { FloeCameraPod } from './components/FloeCameraPod';
import { FileShelf } from './components/FileShelf';
import { MediaTrack, ShelfItem, MonitorInfo, MediaPlatform } from './types';

export default function App() {
  // Screen size detection
  const [screenSize, setScreenSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1920,
    height: typeof window !== 'undefined' ? window.innerHeight : 1080,
  });

  useEffect(() => {
    const handleResize = () => {
      setScreenSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isExpanded, setIsExpanded] = useState(false);
  const [activeMenu, setActiveMenu] = useState<'floe' | 'tray'>('floe');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCameraGalleryOpen, setIsCameraGalleryOpen] = useState(false);
  const [isFullscreenApp, setIsFullscreenApp] = useState(false);
  const [isTaskDragging, setIsTaskDragging] = useState(false);
  const [isTrayItemDragging, setIsTrayItemDragging] = useState(false);
  const [isNativeTrayDragOver, setIsNativeTrayDragOver] = useState(false);
  const [draggingScheduleData, setDraggingScheduleData] = useState<{
    title: string;
    items: AgendaItem[];
  } | null>(null);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [isScheduleDragOver, setIsScheduleDragOver] = useState(false);
  const draggingScheduleDataRef = useRef<{ title: string; items: AgendaItem[] } | null>(null);
  const isScheduleDragOverRef = useRef(false);
  const todoContainerRef = useRef<HTMLDivElement>(null);

  const isAnyDragging = isTaskDragging || isTrayItemDragging || draggingScheduleData !== null;

  // Synchronous refs to prevent race conditions & stale closures with Rust/event listeners
  const isSettingsOpenRef = useRef(false);
  const isCameraOpenRef = useRef(false);
  const isCameraGalleryOpenRef = useRef(false);
  const isTaskDraggingRef = useRef(false);
  const isExpandedRef = useRef(false);
  const activeMenuRef = useRef<'floe' | 'tray'>('floe');
  const isTrayDraggingItemRef = useRef(false);

  useEffect(() => {
    activeMenuRef.current = activeMenu;
  }, [activeMenu]);

  useEffect(() => {
    isSettingsOpenRef.current = isSettingsOpen;
  }, [isSettingsOpen]);

  useEffect(() => {
    isCameraOpenRef.current = isCameraOpen;
  }, [isCameraOpen]);

  useEffect(() => {
    isCameraGalleryOpenRef.current = isCameraGalleryOpen;
  }, [isCameraGalleryOpen]);

  useEffect(() => {
    isTaskDraggingRef.current = isTaskDragging;
  }, [isTaskDragging]);

  useEffect(() => {
    isTrayDraggingItemRef.current = isTrayItemDragging;
  }, [isTrayItemDragging]);

  useEffect(() => {
    isExpandedRef.current = isExpanded;
    if (!isExpanded && !isAnyDragging) {
      setActiveMenu('floe');
    }
  }, [isExpanded, isAnyDragging]);

  // Settings window drag motion values (auto-resets to top center on close)
  const settingX = useMotionValue(0);
  const settingY = useMotionValue(0);

  useEffect(() => {
    isSettingsOpenRef.current = isSettingsOpen;
    // Dead center vertically and horizontally on open
    const centerY = Math.max(40, Math.round((screenSize.height - 370) / 2));
    if (isSettingsOpen) {
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current);
        leaveTimeoutRef.current = null;
      }
      animate(settingY, centerY, { type: 'spring', stiffness: 320, damping: 26 });
      animate(settingX, 0, { type: 'spring', stiffness: 320, damping: 26 });
      invoke('set_floe_state', { stateName: 'settings' }).catch(() => {});
    } else {
      animate(settingX, 0, { type: 'spring', stiffness: 320, damping: 26 });
      animate(settingY, 0, { type: 'spring', stiffness: 320, damping: 26 });
      setIsExpanded(false);
      isExpandedRef.current = false;
      invoke('set_floe_state', { stateName: 'dormant' }).catch(() => {});
    }
  }, [isSettingsOpen, screenSize.height]);

  // Persistent Sheets for Docked Pad & Floating Sticky Notes
  const [sheets, setSheets] = useState<NoteSheet[]>(() => {
    try {
      const saved = localStorage.getItem('floe_paper_sheets');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Clean out legacy mock data
          const hasLegacyMocks = parsed.some((s: NoteSheet) =>
            s.items?.some((i) => i.text === 'Review PRD specs' || i.text === 'Fluid drag animation')
          );
          if (hasLegacyMocks) {
            return DEFAULT_SHEETS;
          }
          // Guarantee at least one sheet remains docked in notch
          if (!parsed.some((s: NoteSheet) => !s.isDetached)) {
            parsed.push({
              id: `sheet-${Date.now()}`,
              title: 'Focus Tasks',
              isDetached: false,
              items: [],
            });
          }
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_SHEETS;
  });

  const sheetsRef = useRef<NoteSheet[]>(sheets);
  useEffect(() => {
    sheetsRef.current = sheets;
  }, [sheets]);

  const saveSheets = useCallback((updated: NoteSheet[]) => {
    setSheets(updated);
    try {
      localStorage.setItem('floe_paper_sheets', JSON.stringify(updated));
    } catch {}
    invoke('db_save_sheets', { sheets: updated }).catch((e) => {
      console.warn('Failed to save sheets to SQLite:', e);
    });
  }, []);

  // Load sheets from local SQLite database on mount
  useEffect(() => {
    invoke<any[]>('db_get_sheets')
      .then((dbSheets) => {
        if (dbSheets && Array.isArray(dbSheets) && dbSheets.length > 0) {
          const normalized: NoteSheet[] = dbSheets.map((s) => ({
            id: s.id,
            title: s.title,
            isDetached: Boolean(s.isDetached),
            position: s.position,
            size: s.size,
            items: (s.items || []).map((i: any) => ({
              id: i.id,
              text: i.text,
              status: (i.status !== undefined ? i.status : i.completed ? 2 : 0) as TaskStatus,
              completed: i.status === 2 || i.completed,
            })),
          }));
          setSheets(normalized);
          try {
            localStorage.setItem('floe_paper_sheets', JSON.stringify(normalized));
          } catch {}
        }
      })
      .catch((e) => {
        console.warn('Failed to load sheets from SQLite:', e);
      });
  }, []);

  const detachedSheets = sheets.filter((s) => s.isDetached);
  const isStickyDetached = detachedSheets.length > 0;

  // Track physical/measured bounding rects of floating sticky notes
  const [stickyRects, setStickyRects] = useState<Record<string, { x: number; y: number; width: number; height: number }>>({});

  const handleStickyRectChange = useCallback((id: string, rect: { x: number; y: number; width: number; height: number } | null) => {
    setStickyRects((prev) => {
      if (!rect) {
        if (!(id in prev)) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: rect };
    });
  }, []);

  // Synchronize interactive bounding boxes of detached sticky notes AND open Settings modal with Rust
  useEffect(() => {
    const rects = detachedSheets.map((s) => {
      if (stickyRects[s.id]) {
        return stickyRects[s.id];
      }
      return {
        x: s.position?.x ?? 220,
        y: s.position?.y ?? 220,
        width: 280,
        height: 310,
      };
    });

    if (isSettingsOpen) {
      const settingsWidth = Math.min(480, screenSize.width - 40);
      const settingsHeight = 370;
      const curX = Math.round((screenSize.width - settingsWidth) / 2) + settingX.get();
      const curY = settingY.get() || Math.max(40, Math.round((screenSize.height - settingsHeight) / 2));
      rects.push({
        x: curX,
        y: curY,
        width: settingsWidth,
        height: settingsHeight,
      });
    }

    invoke('update_interactive_rects', { rects }).catch(() => {});
  }, [detachedSheets, stickyRects, isSettingsOpen, screenSize.width, screenSize.height]);

  const handleDetachSheet = useCallback((sheetId: string, point: { x: number; y: number }) => {
    const dropX = Math.max(20, Math.min(screenSize.width - 290, point.x - 135));
    const dropY = Math.max(30, Math.min(screenSize.height - 310, point.y - 25));
    setSheets((prev) => {
      const updated = prev.map((s) =>
        s.id === sheetId ? { ...s, isDetached: true, position: { x: dropX, y: dropY } } : s
      );
      // If all sheets are detached, automatically add a fresh page to the notch
      if (!updated.some((s) => !s.isDetached)) {
        updated.push({
          id: `sheet-${Date.now()}`,
          title: `Page ${updated.length + 1}`,
          isDetached: false,
          items: [],
        });
      }
      saveSheets(updated);
      return updated;
    });
  }, [screenSize.width, screenSize.height, saveSheets]);

  const handleDockBack = useCallback((sheetId: string) => {
    setSheets((prev) => {
      const updated = prev.map((s) =>
        s.id === sheetId ? { ...s, isDetached: false } : s
      );
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleDeleteSheet = useCallback((sheetId: string) => {
    setSheets((prev) => {
      const updated = prev.filter((s) => s.id !== sheetId);
      if (updated.length === 0) {
        updated.push({
          id: `sheet-${Date.now()}`,
          title: 'Focus Tasks',
          isDetached: false,
          items: [],
        });
      }
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleUpdatePosition = useCallback((sheetId: string, pos: { x: number; y: number }) => {
    setSheets((prev) => {
      const updated = prev.map((s) =>
        s.id === sheetId ? { ...s, position: pos } : s
      );
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleUpdateSize = useCallback((sheetId: string, size: { width: number; height: number }) => {
    setSheets((prev) => {
      const updated = prev.map((s) =>
        s.id === sheetId ? { ...s, size } : s
      );
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleToggleTodo = useCallback((sheetId: string, todoId: string, nextStatus?: TaskStatus) => {
    setSheets((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== sheetId) return s;
        return {
          ...s,
          items: s.items.map((item) => {
            if (item.id !== todoId) return item;
            const currentStatus = item.status !== undefined ? item.status : item.completed ? 2 : 0;
            const status: TaskStatus =
              nextStatus !== undefined ? nextStatus : ((((currentStatus + 1) % 3)) as TaskStatus);
            return {
              ...item,
              status,
              completed: status === 2,
            };
          }),
        };
      });
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleUpdateTodoText = useCallback((sheetId: string, todoId: string, text: string) => {
    setSheets((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== sheetId) return s;
        return {
          ...s,
          items: s.items.map((it) => (it.id === todoId ? { ...it, text } : it)),
        };
      });
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleRemoveTodo = useCallback((sheetId: string, todoId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSheets((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== sheetId) return s;
        return {
          ...s,
          items: s.items.filter((item) => item.id !== todoId),
        };
      });
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleAddTodo = useCallback((sheetId: string, text: string) => {
    const newItem = {
      id: `${Date.now()}`,
      text,
      status: 0 as TaskStatus,
      completed: false,
    };
    setSheets((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== sheetId) return s;
        return {
          ...s,
          items: [...s.items, newItem],
        };
      });
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  const handleUpdateSheetTitle = useCallback((sheetId: string, title: string) => {
    setSheets((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== sheetId) return s;
        return {
          ...s,
          title,
        };
      });
      saveSheets(updated);
      return updated;
    });
  }, [saveSheets]);

  // Startup toggle
  const [isStartupLaunch, setIsStartupLaunch] = useState<boolean>(() => {
    const saved = localStorage.getItem('floe_startup_launch');
    return saved !== null ? saved === 'true' : true;
  });

  const handleToggleStartupLaunch = () => {
    setIsStartupLaunch((prev) => {
      const next = !prev;
      localStorage.setItem('floe_startup_launch', String(next));
      return next;
    });
  };



  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [selectedMonitorId, setSelectedMonitorId] = useState<number>(0);

  const leaveTimeoutRef = useRef<any>(null);

  // Track data initialized to empty / waiting for system media (no dummy song)
  const [track, setTrack] = useState<MediaTrack>({
    title: '',
    artist: '',
    album: '',
    duration: 0,
    position: 0,
    isPlaying: false,
    coverUrl: '',
    originalCoverUrl: '',
    accentColor: '#ffffff',
    platform: 'floe',
    hasMedia: false,
  });

  const lastSeekTimeRef = useRef<number>(0);
  const lastSeekTargetRef = useRef<number>(0);

  // Real-time Windows GSMTC Media Integration (Spotify, Apple Music, YouTube, SoundCloud, TikTok)
  useEffect(() => {
    invoke<any>('get_current_media')
      .then((payload) => {
        if (payload && payload.has_media && payload.title) {
          const pos = payload.position || 0;
          setTrack({
            title: payload.title,
            artist: payload.artist || '',
            album: payload.album || '',
            duration: payload.duration || 180,
            position: pos,
            isPlaying: payload.is_playing,
            coverUrl: payload.cover_url || '',
            originalCoverUrl: payload.cover_url || '',
            accentColor: '#ffffff',
            platform: (payload.platform as MediaPlatform) || 'other',
            hasMedia: true,
          });
        } else {
          setTrack({
            title: '',
            artist: '',
            album: '',
            duration: 0,
            position: 0,
            isPlaying: false,
            coverUrl: '',
            originalCoverUrl: '',
            accentColor: '#ffffff',
            platform: 'floe',
            hasMedia: false,
          });
        }
      })
      .catch(() => {});

    let unlistenChange: (() => void) | undefined;
    listen<any>('media://changed', (event) => {
      const payload = event.payload;
      if (payload && payload.has_media && payload.title) {
        setTrack((prev) => {
          let pos = payload.position || 0;
          if (Date.now() - lastSeekTimeRef.current < 1200) {
            pos = prev.position;
          }
          return {
            title: payload.title,
            artist: payload.artist || '',
            album: payload.album || '',
            duration: payload.duration || 180,
            position: pos,
            isPlaying: payload.is_playing,
            coverUrl: payload.cover_url || '',
            originalCoverUrl: payload.cover_url || '',
            accentColor: '#ffffff',
            platform: (payload.platform as MediaPlatform) || 'other',
            hasMedia: true,
          };
        });
      } else {
        setTrack({
          title: '',
          artist: '',
          album: '',
          duration: 0,
          position: 0,
          isPlaying: false,
          coverUrl: '',
          originalCoverUrl: '',
          accentColor: '#ffffff',
          platform: 'floe',
          hasMedia: false,
        });
      }
    })
      .then((unsub) => {
        unlistenChange = unsub;
      })
      .catch(() => {});

    let unlistenProgress: (() => void) | undefined;
    listen<{ position: number; duration: number }>('media://progress', (event) => {
      setTrack((t) => {
        if (!t.hasMedia) return t;
        const newPos = event.payload.position;
        const dur = event.payload.duration > 0 ? event.payload.duration : t.duration;

        // 1. Within 1200ms of seeking in Floe, guard against stale pre-seek updates
        const now = Date.now();
        if (now - lastSeekTimeRef.current < 1200) {
          if (Math.abs(newPos - lastSeekTargetRef.current) > 2) {
            return t; // Discard stale position from before seek
          }
        }

        // 2. Ignore if position and duration haven't changed
        if (newPos === t.position && dur === t.duration) {
          return t;
        }

        return {
          ...t,
          position: newPos,
          duration: dur,
        };
      });
    })
      .then((unsub) => {
        unlistenProgress = unsub;
      })
      .catch(() => {});

    return () => {
      if (unlistenChange) unlistenChange();
      if (unlistenProgress) unlistenProgress();
    };
  }, []);

  const handleTogglePlay = useCallback(async () => {
    if (track.hasMedia) {
      setTrack((t) => ({ ...t, isPlaying: !t.isPlaying }));
      try {
        await invoke('media_toggle_play');
      } catch (e) {
        console.warn('Failed to toggle media play:', e);
      }
    }
  }, [track.hasMedia]);

  const handleNextTrack = useCallback(async () => {
    if (track.hasMedia) {
      try {
        await invoke('media_next');
      } catch (e) {
        console.warn('Failed to skip media next:', e);
      }
    }
  }, [track.hasMedia]);

  const handlePrevTrack = useCallback(async () => {
    if (track.hasMedia) {
      try {
        await invoke('media_prev');
      } catch (e) {
        console.warn('Failed to skip media prev:', e);
      }
    }
  }, [track.hasMedia]);

  const handleSeekTrack = useCallback(
    async (secs: number) => {
      lastSeekTimeRef.current = Date.now();
      lastSeekTargetRef.current = secs;
      setTrack((t) => ({ ...t, position: secs }));
      if (track.hasMedia) {
        try {
          await invoke('media_seek', { seconds: secs });
        } catch (e) {
          console.warn('Failed to seek media:', e);
        }
      }
    },
    [track.hasMedia]
  );

  // Tray / Shelf items (empty by default, staged on drop & loaded from Documents/Floe/Tray)
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>(() => {
    try {
      const saved = localStorage.getItem('floe_tray_items');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Load physical tray files from Documents/Floe/Tray on launch
  useEffect(() => {
    invoke<any[]>('get_tray_files')
      .then((items) => {
        if (items && Array.isArray(items)) {
          const mapped: ShelfItem[] = items.map((info) => ({
            id: info.id,
            name: info.name,
            size: info.size,
            type: info.file_type as ShelfItem['type'],
            filePath: info.file_path,
            previewUrl: info.preview_url,
            timestamp: info.timestamp,
            isDownloaded: Boolean(info.is_downloaded),
          }));
          setShelfItems(mapped);
          try {
            localStorage.setItem('floe_tray_items', JSON.stringify(mapped));
          } catch {}
        }
      })
      .catch((err) => {
        console.warn('Failed to load initial tray files from disk:', err);
      });
  }, []);

  const handleAddShelfItem = useCallback((item: ShelfItem) => {
    setShelfItems((prev) => {
      if (item.filePath && prev.some((p) => p.filePath?.toLowerCase() === item.filePath?.toLowerCase())) {
        return prev;
      }
      if (prev.some((p) => p.id === item.id)) {
        return prev;
      }
      const next = [item, ...prev];
      try {
        localStorage.setItem('floe_tray_items', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Remove shelf item:
  // - Permanently delete copied/staged file from Documents/Floe/Tray on disk
  const handleRemoveShelfItem = useCallback(async (id: string) => {
    const item = shelfItems.find((i) => i.id === id);
    if (item?.filePath) {
      try {
        await invoke('delete_tray_file', { filePath: item.filePath });
      } catch (err) {
        console.warn('Failed to delete tray file on disk:', err);
      }
    }
    setShelfItems((prev) => {
      const next = prev.filter((i) => i.id !== id);
      try {
        localStorage.setItem('floe_tray_items', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [shelfItems]);

  // Clear shelf: deletes all staged files permanently from Documents/Floe/Tray
  const handleClearShelf = useCallback(async () => {
    try {
      await invoke('clear_tray_files');
    } catch (err) {
      console.warn('Failed to clear tray files on disk:', err);
    }
    setShelfItems([]);
    try {
      localStorage.removeItem('floe_tray_items');
    } catch {}
  }, []);

  // Synchronize state with Rust Win32 click-through engine
  const notifyRustState = useCallback((expanded: boolean) => {
    if (isSettingsOpenRef.current) {
      invoke('set_floe_state', { stateName: 'settings' }).catch(() => {});
      return;
    }
    if (isCameraOpenRef.current) {
      invoke('set_floe_state', {
        stateName: isCameraGalleryOpenRef.current ? 'camera_gallery' : 'camera',
      }).catch(() => {});
      return;
    }
    if (isTaskDraggingRef.current || isTrayDraggingItemRef.current) {
      invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
      return;
    }
    invoke('set_floe_state', { stateName: expanded ? 'expanded' : 'dormant' }).catch(() => {});
  }, []);

  useEffect(() => {
    notifyRustState(isExpandedRef.current);
  }, [isCameraOpen, isCameraGalleryOpen, notifyRustState]);

  const handleMouseEnter = useCallback(() => {
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
    if (
      isSettingsOpenRef.current ||
      isCameraOpenRef.current ||
      isTaskDraggingRef.current ||
      isTrayDraggingItemRef.current
    ) {
      return;
    }
    if (!isExpandedRef.current) {
      setIsExpanded(true);
      isExpandedRef.current = true;
      notifyRustState(true);
    }
  }, [notifyRustState]);

  const handleMouseLeave = useCallback(() => {
    // Don't collapse if settings modal is open, camera is open, or an item is being dragged
    if (
      isSettingsOpenRef.current ||
      isCameraOpenRef.current ||
      isTaskDraggingRef.current ||
      isTrayDraggingItemRef.current
    ) {
      return;
    }
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
    leaveTimeoutRef.current = setTimeout(() => {
      // Re-verify flags when the timer expires to prevent stale collapse
      if (
        isSettingsOpenRef.current ||
        isCameraOpenRef.current ||
        isTaskDraggingRef.current ||
        isTrayDraggingItemRef.current
      ) {
        return;
      }
      setIsExpanded(false);
      isExpandedRef.current = false;
      notifyRustState(false);
    }, 240); // 240ms grace period
  }, [notifyRustState]);

  const handleTrayItemDragChange = useCallback((isDragging: boolean) => {
    isTrayDraggingItemRef.current = isDragging;
    setIsTrayItemDragging(isDragging);
    if (isDragging) {
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current);
        leaveTimeoutRef.current = null;
      }
      setIsExpanded(true);
      isExpandedRef.current = true;
      invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
    } else {
      invoke('set_floe_state', { stateName: isExpandedRef.current ? 'expanded' : 'dormant' }).catch(() => {});
    }
  }, []);

  const handleTaskDragChange = useCallback((isDragging: boolean) => {
    isTaskDraggingRef.current = isDragging;
    setIsTaskDragging(isDragging);
    if (isDragging) {
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current);
        leaveTimeoutRef.current = null;
      }
      setIsExpanded(true);
      isExpandedRef.current = true;
      invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
    } else {
      invoke('set_floe_state', { stateName: isExpandedRef.current ? 'expanded' : 'dormant' }).catch(() => {});
    }
  }, []);

  const handleScheduleDragStart = useCallback((data: { title: string; items: AgendaItem[]; point: { x: number; y: number } }) => {
    draggingScheduleDataRef.current = data;
    setDraggingScheduleData(data);
    setDragPos(data.point);
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
    setIsExpanded(true);
    isExpandedRef.current = true;
    invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
  }, []);

  const handleScheduleDrag = useCallback((point: { x: number; y: number }) => {
    setDragPos(point);
    if (!todoContainerRef.current) return;
    const rect = todoContainerRef.current.getBoundingClientRect();
    const isOver =
      point.x >= rect.left - 40 &&
      point.x <= rect.right + 40 &&
      point.y >= rect.top - 40 &&
      point.y <= rect.bottom + 80;
    isScheduleDragOverRef.current = isOver;
    setIsScheduleDragOver(isOver);
  }, []);

  const handleScheduleDragEnd = useCallback((point: { x: number; y: number; data?: { title: string; items: AgendaItem[] } }) => {
    let isOver = isScheduleDragOverRef.current;
    if (todoContainerRef.current) {
      const rect = todoContainerRef.current.getBoundingClientRect();
      if (
        point.x >= rect.left - 40 &&
        point.x <= rect.right + 40 &&
        point.y >= rect.top - 40 &&
        point.y <= rect.bottom + 80
      ) {
        isOver = true;
      }
    }

    const scheduleData = point.data || draggingScheduleDataRef.current || draggingScheduleData;

    if (isOver && scheduleData && scheduleData.items.length > 0) {
      const currentSheets = sheetsRef.current.length > 0 ? sheetsRef.current : sheets;
      const newSheet: NoteSheet = {
        id: `sheet-${Date.now()}`,
        title: scheduleData.title || 'Schedule Tasks',
        isDetached: false,
        items: scheduleData.items.map((it, idx) => ({
          id: `todo-${Date.now()}-${idx}`,
          text: it.text,
          status: (it.status !== undefined ? it.status : it.completed ? 2 : 0) as TaskStatus,
          completed: it.status === 2 || it.completed,
        })),
      };
      saveSheets([...currentSheets, newSheet]);
    }

    isScheduleDragOverRef.current = false;
    draggingScheduleDataRef.current = null;
    setIsScheduleDragOver(false);
    setDraggingScheduleData(null);
    invoke('set_floe_state', { stateName: isExpandedRef.current ? 'expanded' : 'dormant' }).catch(() => {});
  }, [saveSheets, sheets, draggingScheduleData]);

  const handleStickyDragChange = useCallback((isDragging: boolean) => {
    if (isDragging) {
      invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
    } else {
      if (isSettingsOpenRef.current) {
        invoke('set_floe_state', { stateName: 'settings' }).catch(() => {});
      } else if (isExpandedRef.current) {
        invoke('set_floe_state', { stateName: 'expanded' }).catch(() => {});
      } else {
        invoke('set_floe_state', { stateName: 'dormant' }).catch(() => {});
      }
    }
  }, []);

  // Fetch available monitors and restore saved selection
  useEffect(() => {
    invoke<MonitorInfo[]>('get_available_monitors')
      .then((res) => {
        if (res && res.length > 0) {
          setMonitors(res);
          const savedId = localStorage.getItem('floe_active_monitor');
          if (savedId !== null) {
            const parsed = parseInt(savedId, 10);
            if (res.some((m) => m.id === parsed)) {
              setSelectedMonitorId(parsed);
              invoke('set_active_monitor', { monitorId: parsed }).catch(() => {});
              return;
            }
          }
          const prim = res.find((m) => m.is_primary);
          if (prim) {
            setSelectedMonitorId(prim.id);
            invoke('set_active_monitor', { monitorId: prim.id }).catch(() => {});
          }
        }
      })
      .catch(() => {
        setMonitors([
          { id: 0, name: 'Display 1 (Primary • Built-in)', width: 1920, height: 1080, is_primary: true },
          { id: 1, name: 'Display 2 (External)', width: 2560, height: 1440, is_primary: false },
        ]);
      });
  }, []);

  const handleSelectMonitor = (id: number) => {
    setSelectedMonitorId(id);
    localStorage.setItem('floe_active_monitor', String(id));
    invoke('set_active_monitor', { monitorId: id }).catch(() => {});
  };



  // Listen to Rust cursor hit-testing & fullscreen events
  useEffect(() => {
    let unlistenEnter: (() => void) | undefined;
    let unlistenLeave: (() => void) | undefined;
    let unlistenFullscreen: (() => void) | undefined;

    listen('cursor://enter-pill', () => {
      handleMouseEnter();
    }).then((unsub) => {
      unlistenEnter = unsub;
    }).catch(() => {});

    listen('cursor://leave-pill', () => {
      handleMouseLeave();
    }).then((unsub) => {
      unlistenLeave = unsub;
    }).catch(() => {});

    listen<boolean>('system://fullscreen-changed', (event) => {
      setIsFullscreenApp(event.payload);
    }).then((unsub) => {
      unlistenFullscreen = unsub;
    }).catch(() => {});

    // Native OS Drag & Drop listener via Tauri v2 Webview API
    let unlistenWebviewDrag: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === 'enter' || payload.type === 'over') {
          if (
            !isSettingsOpenRef.current &&
            !isCameraOpenRef.current &&
            !isTaskDraggingRef.current
          ) {
            if (!isExpandedRef.current) {
              setIsExpanded(true);
              isExpandedRef.current = true;
              notifyRustState(true);
            }
            if (activeMenuRef.current !== 'tray') {
              setActiveMenu('tray');
              activeMenuRef.current = 'tray';
            }
            setIsNativeTrayDragOver(true);
          }
        } else if (payload.type === 'drop') {
          setIsNativeTrayDragOver(false);
          const paths = payload.paths;
          if (paths && paths.length > 0) {
            invoke<any[]>('add_files_to_tray', { paths })
              .then((newItems) => {
                if (newItems && newItems.length > 0) {
                  const mapped: ShelfItem[] = newItems.map((info) => ({
                    id: info.id,
                    name: info.name,
                    size: info.size,
                    type: info.file_type as ShelfItem['type'],
                    filePath: info.file_path,
                    previewUrl: info.preview_url,
                    timestamp: info.timestamp,
                    isDownloaded: Boolean(info.is_downloaded),
                  }));
                  setShelfItems((prev) => {
                    const existingPaths = new Set(
                      prev.map((i) => i.filePath?.toLowerCase()).filter(Boolean)
                    );
                    const existingIds = new Set(prev.map((i) => i.id));
                    const uniqueNew = mapped.filter((m) => {
                      if (m.filePath && existingPaths.has(m.filePath.toLowerCase())) {
                        return false;
                      }
                      if (existingIds.has(m.id)) {
                        return false;
                      }
                      return true;
                    });
                    if (uniqueNew.length === 0) return prev;
                    const next = [...uniqueNew, ...prev];
                    try {
                      localStorage.setItem('floe_tray_items', JSON.stringify(next));
                    } catch {}
                    return next;
                  });
                }
              })
              .catch((err) => {
                console.error('Failed to add files to tray:', err);
              });
          }
        } else if (payload.type === 'leave') {
          setIsNativeTrayDragOver(false);
        }
      })
      .then((unsub) => {
        unlistenWebviewDrag = unsub;
      })
      .catch(() => {});

    const handleWindowDragOver = (e: DragEvent) => {
      // Fallback if user drags browser elements or text near top bezel (y <= 265)
      if (
        !isSettingsOpenRef.current &&
        !isCameraOpenRef.current &&
        !isTaskDraggingRef.current &&
        e.clientY <= 265
      ) {
        e.preventDefault();
        if (!isExpandedRef.current) {
          setIsExpanded(true);
          isExpandedRef.current = true;
          notifyRustState(true);
        }
        if (activeMenuRef.current !== 'tray') {
          setActiveMenu('tray');
          activeMenuRef.current = 'tray';
        }
        setIsNativeTrayDragOver(true);
      }
    };

    window.addEventListener('dragover', handleWindowDragOver);

    return () => {
      if (unlistenEnter) unlistenEnter();
      if (unlistenLeave) unlistenLeave();
      if (unlistenFullscreen) unlistenFullscreen();
      if (unlistenWebviewDrag) unlistenWebviewDrag();
      window.removeEventListener('dragover', handleWindowDragOver);
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
    };
  }, [isSettingsOpen, isStickyDetached, isCameraOpen, notifyRustState]);

  // Persistent Timer state
  const [timerTotalSeconds, setTimerTotalSeconds] = useState(300);
  const [timerSeconds, setTimerSeconds] = useState(300);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => {
          if (prev <= 1) {
            setIsTimerRunning(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timerSeconds === 0 && isTimerRunning) {
      setIsTimerRunning(false);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, timerSeconds]);

  const handleToggleTimer = () => {
    if (timerSeconds === 0) {
      const resetVal = timerTotalSeconds > 0 ? timerTotalSeconds : 300;
      setTimerSeconds(resetVal);
      setTimerTotalSeconds(resetVal);
      setIsTimerRunning(true);
    } else {
      setIsTimerRunning((prev) => !prev);
    }
  };

  const handleResetTimer = () => {
    setIsTimerRunning(false);
    setTimerSeconds(0);
    setTimerTotalSeconds(0);
  };

  const handleSetTimeValues = (h: number, m: number, s: number) => {
    const total = h * 3600 + m * 60 + s;
    setTimerSeconds(total);
    setTimerTotalSeconds(total);
  };

  const handleSetPresetSeconds = (secs: number) => {
    setTimerSeconds(secs);
    setTimerTotalSeconds(secs);
  };

  const formatHudTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    if (h > 0) {
      return `${pad(h)}:${pad(m)}:${pad(s)}`;
    }
    return `${pad(m)}:${pad(s)}`;
  };

  // Auto-calculated responsive notch widths based on current active screen resolution
  const responsiveExpandedWidth = Math.min(1180, Math.max(760, Math.round(screenSize.width * 0.78)));
  const responsiveHudWidth = Math.min(380, Math.max(260, Math.round(screenSize.width * 0.25)));

  return (
    <div className="w-full h-full flex flex-col items-center justify-start select-none pt-0 overflow-visible relative">
      {/* THE SINGLE CONTINUOUS SEAMLESS NOTCH / SETTINGS / CAMERA MORPHING SHELL */}
      <motion.div
        drag={isSettingsOpen}
        dragMomentum={false}
        onDragStart={() => {
          if (isSettingsOpen) {
            invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
          }
        }}
        onDragEnd={() => {
          if (isSettingsOpen) {
            invoke('set_floe_state', { stateName: 'settings' }).catch(() => {});
            const settingsWidth = Math.min(480, screenSize.width - 40);
            const settingsHeight = 370;
            const curX = Math.round((screenSize.width - settingsWidth) / 2) + settingX.get();
            const curY = settingY.get() || Math.max(40, Math.round((screenSize.height - settingsHeight) / 2));
            const rects = detachedSheets.map((s) => stickyRects[s.id] || {
              x: s.position?.x ?? 220,
              y: s.position?.y ?? 220,
              width: 280,
              height: 310,
            });
            rects.push({
              x: curX,
              y: curY,
              width: settingsWidth,
              height: settingsHeight,
            });
            invoke('update_interactive_rects', { rects }).catch(() => {});
          }
        }}
        style={{
          x: settingX,
          y: settingY,
          opacity: isFullscreenApp ? 0 : 1,
          pointerEvents: isFullscreenApp ? 'none' : 'auto',
        }}
        animate={{
          width: isSettingsOpen
            ? Math.min(480, screenSize.width - 40)
            : isCameraOpen
            ? isCameraGalleryOpen
              ? Math.min(400, screenSize.width - 40)
              : 270
            : isExpanded || isAnyDragging
            ? responsiveExpandedWidth
            : responsiveHudWidth,
          height: isSettingsOpen
            ? 370
            : isCameraOpen
            ? isCameraGalleryOpen
              ? 400
              : 250
            : isExpanded || isAnyDragging
            ? 250
            : 44,
        }}
        transition={{
          type: 'spring',
          stiffness: 320,
          damping: 26,
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragEnter={(e) => {
          e.preventDefault();
          if (
            !isSettingsOpenRef.current &&
            !isCameraOpenRef.current &&
            !isTaskDraggingRef.current &&
            !isTrayDraggingItemRef.current
          ) {
            if (!isExpandedRef.current) {
              setIsExpanded(true);
              isExpandedRef.current = true;
              notifyRustState(true);
            }
            if (activeMenu !== 'tray') {
              setActiveMenu('tray');
            }
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (
            !isSettingsOpenRef.current &&
            !isCameraOpenRef.current &&
            !isTaskDraggingRef.current &&
            !isTrayDraggingItemRef.current
          ) {
            if (!isExpandedRef.current) {
              setIsExpanded(true);
              isExpandedRef.current = true;
              notifyRustState(true);
            }
            if (activeMenu !== 'tray') {
              setActiveMenu('tray');
            }
          }
        }}
        className={`relative flex flex-col floe-notch text-white select-none shadow-2xl transition-[border-radius] duration-200 overflow-visible ${
          isSettingsOpen
            ? 'rounded-2xl cursor-grab active:cursor-grabbing border border-white/12'
            : 'rounded-b-2xl cursor-default'
        }`}
      >
        {/* Left Inverted Outward Curved Corner (Ear) - smoothly flares outward to the top bezel */}
        {!isSettingsOpen && !isCameraOpen && (
          <motion.svg
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute -left-5 top-0 w-5.25 h-5 pointer-events-none floe-ear-fill z-10"
            viewBox="0 0 21 20"
          >
            <path d="M 0,0 H 21 V 20 H 20 C 20,9 9,0 0,0 Z" />
          </motion.svg>
        )}

        {/* Right Inverted Outward Curved Corner (Ear) - smoothly flares outward to the top bezel */}
        {!isSettingsOpen && !isCameraOpen && (
          <motion.svg
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute -right-5 top-0 w-5.25 h-5 pointer-events-none floe-ear-fill z-10"
            viewBox="0 0 21 20"
          >
            <path d="M 21,0 H 0 V 20 H 1 C 1,9 12,0 21,0 Z" />
          </motion.svg>
        )}

        {/* NOTCH CONTENT: MORPHS BETWEEN COLLAPSED, EXPANDED, SETTINGS, AND CAMERA */}
        {isSettingsOpen ? (
          /* 1. SETTINGS VIEW (NOTCH MORPHED INTO DRAGGABLE SETTINGS WINDOW) */
          <FloeSettingsView
            onClose={() => {
              isSettingsOpenRef.current = false;
              setIsSettingsOpen(false);
              setIsExpanded(false);
              isExpandedRef.current = false;
              notifyRustState(false);
            }}
            monitors={monitors}
            selectedMonitorId={selectedMonitorId}
            onSelectMonitor={handleSelectMonitor}
            isStartupLaunch={isStartupLaunch}
            onToggleStartupLaunch={handleToggleStartupLaunch}
          />
        ) : isCameraOpen ? (
          /* 2. CAMERA POD VIEW (NOTCH MORPHED INTO CAMERA / GALLERY POD) */
          <FloeCameraPod
            onClose={() => {
              setIsCameraOpen(false);
              setIsCameraGalleryOpen(false);
              notifyRustState(isExpandedRef.current);
            }}
            isGalleryOpen={isCameraGalleryOpen}
            onToggleGallery={(open) => setIsCameraGalleryOpen(open)}
            label="Mirror"
          />
        ) : (!isExpanded && !isAnyDragging) ? (
          /* 3. COLLAPSED HUD VIEW (Minimalist Centered Floe / Running Timer) */
          <div className="w-full h-full flex items-center px-6 relative rounded-b-2xl overflow-hidden">
            {isTimerRunning ? (
              <div className="w-full h-full flex items-center justify-between">
                {/* Left: Floe Logo */}
                <motion.div
                  layoutId="floe-hud-brand"
                  transition={{ type: 'spring', stiffness: 350, damping: 28 }}
                  className="w-6 h-6 rounded-full bg-white/8 flex items-center justify-center shrink-0"
                >
                  <FloeLogo className="w-3.5 h-3.5 text-white" />
                </motion.div>

                {/* Center: Running Timer with large prominent font */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="flex-1 flex items-center justify-center"
                >
                  <span className="text-[19px] font-bold font-mono tracking-wider text-white">
                    {formatHudTime(timerSeconds)}
                  </span>
                </motion.div>

                {/* Right: Invisible spacer for mathematical centering */}
                <div className="w-6 h-6 shrink-0" />
              </div>
            ) : (
              /* Idle: Floe Logo dead center */
              <div className="w-full h-full flex items-center justify-center">
                <motion.div
                  layoutId="floe-hud-brand"
                  transition={{ type: 'spring', stiffness: 350, damping: 28 }}
                  className="w-6 h-6 rounded-full bg-white/8 flex items-center justify-center shrink-0"
                >
                  <FloeLogo className="w-3.5 h-3.5 text-white" />
                </motion.div>
              </div>
            )}
          </div>
        ) : (
          /* 4. EXPANDED NOOK VIEW (~1040px x 250px) - Expands smoothly from center outwards to left & right */
          <motion.div
            key="expanded-nook"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`w-full h-full flex flex-col p-3 text-white origin-top ${
              isTaskDragging || isTrayItemDragging ? 'overflow-visible' : 'overflow-hidden'
            }`}
          >
            {/* Top Bar: Minimalist 2-Menu Switcher, Top-Center Camera Icon, Settings */}
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="relative flex items-center justify-between pb-2 mb-2 border-b border-white/6 shrink-0"
            >
              {/* Left: The 2-Menu Switcher */}
              <div className="flex items-center bg-white/5 p-0.5 rounded-full border border-white/6 relative">
                <button
                  type="button"
                  onClick={() => setActiveMenu('floe')}
                  className={`relative flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-colors cursor-pointer select-none ${
                    activeMenu === 'floe'
                      ? 'text-black font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {activeMenu === 'floe' && (
                    <motion.div
                      layoutId="active-switcher-pill"
                      transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                      className="absolute inset-0 bg-white rounded-full shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <FloeLogo className={`w-3.5 h-3.5 ${activeMenu === 'floe' ? 'text-black' : 'text-white'}`} />
                    <span className="font-medium">Floe</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu('tray')}
                  className={`relative flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-colors cursor-pointer select-none ${
                    activeMenu === 'tray'
                      ? 'text-black font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {activeMenu === 'tray' && (
                    <motion.div
                      layoutId="active-switcher-pill"
                      transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                      className="absolute inset-0 bg-white rounded-full shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <HardDrive className={`w-3.5 h-3.5 ${activeMenu === 'tray' ? 'text-black' : 'text-zinc-400'}`} />
                    <span className="font-medium">Tray</span>
                    {shelfItems.length > 0 && (
                      <span
                        className={`text-[10px] px-1.5 rounded-full font-mono transition-colors ${
                          activeMenu === 'tray' ? 'bg-black/10 text-black' : 'bg-white/10 text-zinc-300'
                        }`}
                      >
                        {shelfItems.length}
                      </span>
                    )}
                  </span>
                </button>
              </div>

              {/* Center: Camera Pod Trigger Button (Strict Dead Center of Screen / Notch / Webcam) */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-2 flex items-center pointer-events-none z-20">
                <button
                  type="button"
                  onClick={() => {
                    setIsCameraOpen(true);
                    setIsCameraGalleryOpen(false);
                    invoke('set_floe_state', { stateName: 'camera' }).catch(() => {});
                  }}
                  title="Open Camera View"
                  className="pointer-events-auto flex items-center justify-center p-1.5 rounded-full bg-white/4 hover:bg-white/10 border border-white/8 text-zinc-400 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>

              {/* Right: Settings button */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (leaveTimeoutRef.current) {
                      clearTimeout(leaveTimeoutRef.current);
                      leaveTimeoutRef.current = null;
                    }
                    isSettingsOpenRef.current = true;
                    setIsSettingsOpen(true);
                    invoke('set_floe_state', { stateName: 'settings' }).catch(() => {});
                  }}
                  title="Settings"
                  className="p-1.5 rounded-lg border border-white/6 bg-white/4 hover:bg-white/8 text-zinc-400 hover:text-white transition-all active:scale-95 cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            </motion.div>

            {/* Content Switcher: Floe or Tray */}
            <div className={`flex-1 flex items-center justify-between ${isTaskDragging || isTrayItemDragging ? 'overflow-visible' : 'overflow-hidden'}`}>
              <AnimatePresence mode="wait">
                {activeMenu === 'floe' ? (
                  /* MENU 1: FLOE (Columns unfold outward from center to left and right) */
                  <motion.div
                    key="content-floe"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className={`flex items-center justify-between w-full h-full ${isTaskDragging ? 'overflow-visible' : 'overflow-hidden'}`}
                  >
                    {/* 1. Music Player (Unfolds outward to the left) */}
                    <motion.div
                      initial={{ opacity: 0, x: 28 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="flex-1 min-w-52.5 max-w-65 h-38.75"
                    >
                      <FloeMusicPlayer
                        track={track}
                        onTogglePlay={handleTogglePlay}
                        onNext={handleNextTrack}
                        onPrev={handlePrevTrack}
                        onSeek={handleSeekTrack}
                      />
                    </motion.div>

                    {/* Vertical Divider 1 */}
                    <div className="w-px h-[75%] bg-white/8 shrink-0" />

                    {/* 2. Calendar Wheel & Agenda List (Unfolds outward to the left) */}
                    <motion.div
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="flex-1 min-w-52.5 max-w-65 h-38.75"
                    >
                      <FloeCalendarAgenda
                        agendaTitle="Agenda"
                        addPlaceholder="+ Add agenda..."
                        emptyText="No agenda items"
                        todayText="Today"
                        nothingForTodayText="No schedule for today"
                        nothingForThisDayText="Nothing scheduled"
                        locale="en-US"
                        isScheduleDragging={draggingScheduleData !== null}
                        onScheduleDragStart={handleScheduleDragStart}
                        onScheduleDrag={handleScheduleDrag}
                        onScheduleDragEnd={handleScheduleDragEnd}
                      />
                    </motion.div>

                    {/* Vertical Divider 2 */}
                    <div className="w-px h-[75%] bg-white/8 shrink-0" />

                    {/* 3. Timer with roller wheel capsule and preset buttons (Unfolds outward to the right) */}
                    <motion.div
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="shrink-0 w-43 h-38.75"
                    >
                      <FloeTimer
                        timerSeconds={timerSeconds}
                        isTimerRunning={isTimerRunning}
                        onToggleTimer={handleToggleTimer}
                        onResetTimer={handleResetTimer}
                        onSetTimeValues={handleSetTimeValues}
                        onSetPresetSeconds={handleSetPresetSeconds}
                      />
                    </motion.div>

                    {/* Vertical Divider 3 */}
                    <div className="w-px h-[75%] bg-white/8 shrink-0" />

                    {/* 4. Simple Task List / Detachable Sticky Note (Unfolds outward to the right) */}
                    <motion.div
                      ref={todoContainerRef}
                      initial={{ opacity: 0, x: -28 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className={`flex-1 min-w-55 max-w-67.5 h-38.75 ${isTaskDragging ? 'overflow-visible' : 'overflow-hidden'}`}
                    >
                      <FloeTodoList
                        title="Tasks"
                        addTaskPlaceholder="+ Add task..."
                        noTasksText="No tasks"
                        sheets={sheets}
                        onSaveSheets={saveSheets}
                        onDetachSheet={handleDetachSheet}
                        onDeleteSheet={handleDeleteSheet}
                        isTaskDragging={isTaskDragging}
                        onTaskDragChange={handleTaskDragChange}
                        isScheduleDragging={draggingScheduleData !== null}
                        isScheduleDragOver={isScheduleDragOver}
                      />
                    </motion.div>
                  </motion.div>
                ) : (
                  /* MENU 2: TRAY (File Shelf Drop Zone & Staging Area) */
                  <motion.div
                    key="content-tray"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className={`w-full h-full ${isTrayItemDragging ? 'overflow-visible' : 'overflow-hidden'}`}
                  >
                    <FileShelf
                      items={shelfItems}
                      onAddItem={handleAddShelfItem}
                      onRemoveItem={handleRemoveShelfItem}
                      onClearAll={handleClearShelf}
                      clearText="Clear"
                      isNativeDragOver={isNativeTrayDragOver}
                      onItemDragStateChange={handleTrayItemDragChange}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </motion.div>

      {/* DETACHED STICKY NOTES ON DESKTOP - Always rendered and alive even when notch is collapsed! */}
      <AnimatePresence>
        {detachedSheets.map((sheet) => (
          <FloeStickyNote
            key={sheet.id}
            sheet={sheet}
            onDelete={handleDeleteSheet}
            onDock={handleDockBack}
            onUpdatePosition={handleUpdatePosition}
            onUpdateSize={handleUpdateSize}
            onRectChange={handleStickyRectChange}
            onDragStateChange={handleStickyDragChange}
            onToggleTodo={handleToggleTodo}
            onUpdateTodoText={handleUpdateTodoText}
            onRemoveTodo={handleRemoveTodo}
            onAddTodo={handleAddTodo}
            onUpdateTitle={handleUpdateSheetTitle}
            addTaskPlaceholder="+ Add task..."
          />
        ))}
      </AnimatePresence>

      {/* FLOATING SCHEDULE DRAG PREVIEW (PORTAL/ROOT-LEVEL) */}
      {draggingScheduleData && (
        <div
          className="fixed pointer-events-none z-999999 select-none"
          style={{
            left: `${dragPos.x - 70}px`,
            top: `${dragPos.y - 35}px`,
          }}
        >
          <div className="w-52 bg-[#141522]/95 backdrop-blur-md rounded-xl p-2.5 border border-cyan-400/70 shadow-[0_20px_45px_rgba(0,0,0,0.8),0_0_25px_rgba(34,211,238,0.4)] rotate-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between border-b border-white/8 pb-1">
              <div className="flex items-center gap-1.5 text-cyan-300 font-semibold text-[11px] truncate">
                <FilePlus className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                <span className="truncate">{draggingScheduleData.title}</span>
              </div>
              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-cyan-500/20 text-cyan-300 font-mono shrink-0">
                {draggingScheduleData.items.length} items
              </span>
            </div>
            <div className="flex flex-col gap-1 max-h-24 overflow-hidden opacity-85">
              {draggingScheduleData.items.slice(0, 3).map((item) => (
                <div key={item.id} className="flex items-center gap-1.5 text-[10px] text-zinc-300 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                  <span className="truncate">{item.text}</span>
                </div>
              ))}
              {draggingScheduleData.items.length > 3 && (
                <span className="text-[9px] text-zinc-500 italic pl-3">
                  +{draggingScheduleData.items.length - 3} more items...
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
