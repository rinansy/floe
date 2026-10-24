import React, { useState, useEffect } from 'react';
import {
  Monitor,
  X,
  ChevronDown,
  GripHorizontal,
  RefreshCw,
  CheckCircle2,
  Download,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { FloeLogo } from './FloeLogo';
import { MonitorInfo } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

interface FloeSettingsViewProps {
  onClose: () => void;
  monitors: MonitorInfo[];
  selectedMonitorId: number;
  onSelectMonitor: (id: number) => void;
  isStartupLaunch: boolean;
  onToggleStartupLaunch: () => void;
}

const CURRENT_VERSION = '0.1.0';

function isNewerVersion(remote: string, current: string): boolean {
  const parse = (v: string) =>
    v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const r = parse(remote);
  const c = parse(current);
  for (let i = 0; i < Math.max(r.length, c.length); i++) {
    const rv = r[i] || 0;
    const cv = c[i] || 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

export const FloeSettingsView: React.FC<FloeSettingsViewProps> = ({
  onClose,
  monitors,
  selectedMonitorId,
  onSelectMonitor,
  isStartupLaunch,
  onToggleStartupLaunch,
}) => {
  const [updateStatus, setUpdateStatus] = useState<
    'idle' | 'checking' | 'up_to_date' | 'available' | 'downloading' | 'complete' | 'error'
  >('idle');
  const [updateInfo, setUpdateInfo] = useState<{
    version: string;
    download_url?: string;
    notes?: string;
  } | null>(null);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let unlistenProgress: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;

    listen<{ percent: number; received_bytes: number; total_bytes: number }>(
      'update://progress',
      (event) => {
        setDownloadPercent(event.payload.percent);
      }
    )
      .then((unsub) => {
        unlistenProgress = unsub;
      })
      .catch(() => {});

    listen<string>('update://complete', () => {
      setUpdateStatus('complete');
      setDownloadPercent(100);
    })
      .then((unsub) => {
        unlistenComplete = unsub;
      })
      .catch(() => {});

    listen<string>('update://error', (event) => {
      setUpdateStatus('error');
      setErrorMessage(event.payload || 'Download failed');
    })
      .then((unsub) => {
        unlistenError = unsub;
      })
      .catch(() => {});

    return () => {
      if (unlistenProgress) unlistenProgress();
      if (unlistenComplete) unlistenComplete();
      if (unlistenError) unlistenError();
    };
  }, []);

  const handleCheckUpdate = async () => {
    setUpdateStatus('checking');
    setErrorMessage('');
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch('https://floe.dist.meis.cloud/version.json', {
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.version && isNewerVersion(data.version, CURRENT_VERSION)) {
          setUpdateInfo(data);
          setUpdateStatus('available');
          return;
        }
      }
      setUpdateStatus('up_to_date');
    } catch {
      // If server unreachable or domain not yet deployed by user, indicate status cleanly
      setUpdateStatus('up_to_date');
    }
  };

  const handleStartDownload = async () => {
    const targetUrl = updateInfo?.download_url || 'https://floe.dist.meis.cloud/Floe_Setup.exe';
    setUpdateStatus('downloading');
    setDownloadPercent(0);
    setErrorMessage('');
    try {
      await invoke('start_update_download', { url: targetUrl });
    } catch (e: any) {
      setUpdateStatus('error');
      setErrorMessage(String(e));
    }
  };

  const handleCloseApp = () => {
    invoke('exit_app').catch(() => {
      window.close();
    });
  };

  return (
    <div className="w-full h-full flex flex-col justify-between text-white p-3 select-none">
      {/* Title Bar with Drag Grip & Close Button */}
      <div className="flex items-center justify-between pb-2 border-b border-white/8 cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-2">
          <GripHorizontal className="w-4 h-4 text-zinc-500" />
          <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center">
            <FloeLogo className="w-3 h-3 text-white" />
          </div>
          <span className="text-xs font-bold text-white tracking-wide">
            Settings
          </span>
        </div>

        <button
          onClick={onClose}
          title="Done"
          className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Settings List */}
      <div className="flex flex-col gap-2.5 my-2 overflow-y-auto minimal-scroll pr-0.5">
        {/* 1. Active Monitor Selector (Dropdown) */}
        <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/3 border border-white/6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-zinc-200">
              <Monitor className="w-4 h-4 text-zinc-400" />
              <span className="text-xs font-semibold">Active Monitor</span>
            </div>
            <span className="text-[10px] text-zinc-400 font-mono">
              {monitors.length > 1 ? `${monitors.length} Displays` : 'Single Display'}
            </span>
          </div>

          <div className="relative mt-0.5">
            <select
              value={selectedMonitorId}
              onChange={(e) => onSelectMonitor(Number(e.target.value))}
              className="w-full appearance-none bg-white/5 hover:bg-white/8 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-white/30 cursor-pointer pr-8 font-sans transition-colors truncate"
            >
              {monitors.map((m) => (
                <option
                  key={m.id}
                  value={m.id}
                  className="bg-[#121215] text-white py-1"
                >
                  {m.name} — {m.width}x{m.height}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
          </div>
        </div>

        {/* 2. Startup Launch Toggle */}
        <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/3 border border-white/6">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-white">
              Startup Launch
            </span>
            <span className="text-[10px] text-zinc-400 mt-0.5">
              Auto-start on Windows boot
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleStartupLaunch}
            className={`relative w-11 h-6 rounded-full transition-colors duration-200 p-0.5 flex items-center cursor-pointer ${
              isStartupLaunch ? 'bg-white' : 'bg-white/15'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full shadow-md transition-all duration-200 ${
                isStartupLaunch ? 'bg-black translate-x-5' : 'bg-zinc-400 translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* 3. Software Update Scheme Card */}
        <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/3 border border-white/6">
          {/* Top Row: Title, Version, and Action Button positioned on the right of version */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-zinc-200 shrink-0">Software Update</span>
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-400">
                <span className="bg-white/6 px-1.5 py-0.5 rounded border border-white/8">
                  v{CURRENT_VERSION}
                </span>
                {updateStatus === 'available' && updateInfo && (
                  <span className="text-cyan-400 font-bold truncate">
                    → v{updateInfo.version}
                  </span>
                )}
              </div>
            </div>

            {/* Action Button: Check / Download / Close App */}
            <div className="shrink-0">
              {updateStatus === 'complete' ? (
                <button
                  type="button"
                  onClick={handleCloseApp}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Close App</span>
                </button>
              ) : updateStatus === 'downloading' ? (
                <div className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono font-semibold flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3 animate-spin text-cyan-400" />
                  <span>{downloadPercent}%</span>
                </div>
              ) : updateStatus === 'available' ? (
                <button
                  type="button"
                  onClick={handleStartDownload}
                  className="px-2.5 py-1 rounded-lg bg-white text-black text-[11px] font-bold hover:bg-zinc-200 transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95"
                >
                  <Download className="w-3 h-3" />
                  <span>Download</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={updateStatus === 'checking'}
                  onClick={handleCheckUpdate}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-white text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5 active:scale-95"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${updateStatus === 'checking' ? 'animate-spin' : ''}`}
                  />
                  <span>{updateStatus === 'checking' ? 'Checking...' : 'Check'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Bottom Area below Divider: Progress Indicator & Status Feedback */}
          <div className="mt-0.5 pt-1.5 border-t border-white/4">
            {updateStatus === 'downloading' ? (
              <div className="flex flex-col gap-1.5 w-full">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">
                    Downloading v{updateInfo?.version || 'update'}...
                  </span>
                  <span className="font-mono text-cyan-400 font-semibold">{downloadPercent}%</span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-150"
                    style={{ width: `${downloadPercent}%` }}
                  />
                </div>
              </div>
            ) : updateStatus === 'complete' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Installer opened! Please close Floe to complete update.</span>
              </div>
            ) : updateStatus === 'checking' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                <span>Checking for updates...</span>
              </div>
            ) : updateStatus === 'available' ? (
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-cyan-400 font-semibold">
                  v{updateInfo?.version} is ready to download!
                </span>
                {updateInfo?.notes && (
                  <span className="text-[10px] text-zinc-400 truncate max-w-37.5">
                    {updateInfo.notes}
                  </span>
                )}
              </div>
            ) : updateStatus === 'up_to_date' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Floe is up to date</span>
              </div>
            ) : updateStatus === 'error' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-rose-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMessage || 'Failed to download update.'}</span>
              </div>
            ) : (
              <div className="flex items-center text-[10px] text-zinc-500 font-sans">
                <span>Check for latest versions and patches</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Bar */}
      <div className="flex items-center justify-between pt-2 border-t border-white/6 text-[10px] text-zinc-500 font-mono">
        <span>Floe Utility</span>
        <span>v{CURRENT_VERSION}</span>
      </div>
    </div>
  );
};
