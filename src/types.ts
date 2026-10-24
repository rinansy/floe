export type FloeStateType = 'dormant' | 'compact' | 'expanded' | 'drag_drop';

export type FloeTab = 'media' | 'shelf' | 'quick' | 'telemetry';

export interface ShelfItem {
  id: string;
  name: string;
  size: string;
  type: 'image' | 'code' | 'document' | 'link' | 'archive' | 'file';
  url?: string;
  previewUrl?: string;
  filePath?: string;
  timestamp: number;
  isDownloaded?: boolean;
}

export type MediaPlatform =
  | 'spotify'
  | 'apple_music'
  | 'youtube'
  | 'soundcloud'
  | 'tiktok'
  | 'other'
  | 'floe';

export interface MediaTrack {
  title: string;
  artist: string;
  album: string;
  duration: number; // in seconds
  position: number; // in seconds
  isPlaying: boolean;
  coverUrl?: string;
  originalCoverUrl?: string;
  accentColor: string;
  platform?: MediaPlatform;
  hasMedia?: boolean;
}

export interface TelemetryData {
  cpu_usage: number;
  ram_usage: number;
  battery_percent: number | null;
  is_charging: boolean | null;
}

export interface MonitorInfo {
  id: number;
  name: string;
  width: number;
  height: number;
  is_primary: boolean;
}

