import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { invoke } from '@tauri-apps/api/core';
import { 
  FileText, Image as ImageIcon, Code, Link2, Archive, 
  Trash2, Copy, Check, Download 
} from 'lucide-react';
import { ShelfItem } from '../types';

interface FileShelfProps {
  items: ShelfItem[];
  onAddItem: (item: ShelfItem) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  clearText?: string;
  isNativeDragOver?: boolean;
  onItemDragStateChange?: (isDragging: boolean) => void;
}

// Clean origin names and tags (remove 'Floe_Web_', 'Web_', etc.)
const getDisplayName = (name: string) => {
  return name
    .replace(/^Floe_Web_/i, 'Floe_')
    .replace(/^Web_/i, '')
    .replace(/^Web\s+/i, '');
};

const getCleanSize = (item: ShelfItem) => {
  if (!item.size) return item.type === 'link' ? 'Link' : '';
  const cleaned = item.size.replace(/Web\s*/gi, '').trim();
  return cleaned || (item.type === 'link' ? 'Link' : '');
};

const getExtensionTag = (item: ShelfItem) => {
  if (item.type === 'link' || item.url) return 'LINK';
  const nameToUse = item.filePath || item.name;
  if (nameToUse.includes('.')) {
    const ext = nameToUse.split('.').pop()?.trim().toUpperCase();
    if (ext && ext.length >= 1 && ext.length <= 5 && !ext.includes('/') && !ext.includes('\\')) {
      return ext;
    }
  }
  return item.type.toUpperCase();
};

export const FileShelf: React.FC<FileShelfProps> = ({
  items,
  onAddItem,
  onRemoveItem,
  onClearAll,
  clearText = 'Clear',
  isNativeDragOver = false,
  onItemDragStateChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [isOutsideTray, setIsOutsideTray] = useState(false);

  // Combine native OS file drag state with browser HTML5 drag state
  const activeDragOver = isDragOver || isNativeDragOver;

  const handleCopy = (item: ShelfItem) => {
    if (item.filePath) {
      navigator.clipboard.writeText(item.filePath);
    } else if (item.url) {
      navigator.clipboard.writeText(item.url);
    } else {
      navigator.clipboard.writeText(item.name);
    }
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    // If native OS files are dropped from Windows Explorer,
    // Tauri's webview `onDragDropEvent` in App.tsx handles them exclusively with native OS paths.
    // Return immediately so HTML5 does not duplicate the item!
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      return;
    }

    // 2. Check for dragged URLs or HTML img tags (e.g. dragged web image from Chrome/Firefox/Edge)
    let url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (!url) {
      const html = e.dataTransfer.getData('text/html');
      const imgMatch = html?.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (imgMatch && imgMatch[1]) {
        url = imgMatch[1];
      }
    }

    if (url) {
      const isHttp = url.startsWith('http://') || url.startsWith('https://');
      const isDataImg = url.startsWith('data:image/');
      const hasImageExt = Boolean(url.match(/\.(png|jpg|jpeg|webp|gif|svg)(\?.*)?$/i));

      // Auto-download image from web directly to Documents/Floe/Tray
      if (isDataImg) {
        try {
          const fileName = `Floe_${Date.now()}.png`;
          const savedInfo = await invoke<any>('save_web_base64_to_tray', {
            fileName,
            dataBase64: url,
          });
          onAddItem({
            id: savedInfo.id,
            name: savedInfo.name,
            size: savedInfo.size,
            type: savedInfo.file_type as ShelfItem['type'],
            filePath: savedInfo.file_path,
            previewUrl: savedInfo.preview_url,
            timestamp: savedInfo.timestamp,
            isDownloaded: true,
          });
          return;
        } catch (err) {
          console.error('Failed to save data URL to tray:', err);
        }
      } else if (isHttp && (hasImageExt || url.includes('/image') || url.includes('img') || url.includes('photo'))) {
        try {
          const downloadedInfo = await invoke<any>('download_url_to_tray', { url });
          onAddItem({
            id: downloadedInfo.id,
            name: downloadedInfo.name,
            size: downloadedInfo.size,
            type: downloadedInfo.file_type as ShelfItem['type'],
            filePath: downloadedInfo.file_path,
            previewUrl: downloadedInfo.preview_url,
            timestamp: downloadedInfo.timestamp,
            isDownloaded: true,
          });
          return;
        } catch (err) {
          console.warn('Auto-download via curl failed, staging as link:', err);
        }
      }

      // Normal link or text snippet fallback
      onAddItem({
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        name: isHttp ? url : `Snippet: "${url.slice(0, 24)}..."`,
        size: isHttp ? 'Link' : `${url.length} chars`,
        type: isHttp ? 'link' : 'document',
        url,
        timestamp: Date.now(),
        isDownloaded: false,
      });
    }
  };

  const handleCardDragStart = (item: ShelfItem) => {
    setDraggingItemId(item.id);
    setIsOutsideTray(false);
    onItemDragStateChange?.(true);
    invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
  };

  const handleCardDrag = (_: any, info: any) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const isOutside =
        info.point.x < rect.left ||
        info.point.x > rect.right ||
        info.point.y < rect.top ||
        info.point.y > rect.bottom;
      setIsOutsideTray(isOutside);
    }
  };

  const handleCardDragEnd = (_: any, info: any, item: ShelfItem) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const isOutside =
        info.point.x < rect.left ||
        info.point.x > rect.right ||
        info.point.y < rect.top ||
        info.point.y > rect.bottom;

      if (isOutside) {
        onRemoveItem(item.id);
      }
    }
    setDraggingItemId(null);
    setIsOutsideTray(false);
    setTimeout(() => {
      onItemDragStateChange?.(false);
    }, 450);
    invoke('set_floe_state', { stateName: 'expanded' }).catch(() => {});
  };

  const getItemIcon = (type: ShelfItem['type']) => {
    switch (type) {
      case 'image':
        return <ImageIcon className="w-5 h-5 text-zinc-300" />;
      case 'code':
        return <Code className="w-5 h-5 text-zinc-300" />;
      case 'link':
        return <Link2 className="w-5 h-5 text-zinc-300" />;
      case 'archive':
        return <Archive className="w-5 h-5 text-zinc-300" />;
      default:
        return <FileText className="w-5 h-5 text-zinc-400" />;
    }
  };

  return (
    <div
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative w-full h-full flex flex-col justify-between select-none ${
        draggingItemId ? 'overflow-visible' : 'overflow-hidden'
      }`}
    >
      {/* 1. EMPTY STATE: Full-height dashed dropzone box */}
      {items.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
          className={`w-full h-full rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 p-4 transition-all duration-200 ${
            activeDragOver
              ? 'border-white/70 bg-white/8 shadow-[0_0_30px_rgba(255,255,255,0.08)]'
              : 'border-white/15 hover:border-white/25 bg-white/2'
          }`}
        >
          <motion.div
            animate={activeDragOver ? { scale: 1.15, y: -2 } : { scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              activeDragOver ? 'bg-white/20 text-white' : 'bg-white/6 text-zinc-400'
            }`}
          >
            <Download className="w-5 h-5 stroke-2" />
          </motion.div>

          <div className="flex flex-col items-center gap-0.5">
            <span
              className={`text-xs font-semibold tracking-wide transition-colors ${
                activeDragOver ? 'text-white' : 'text-zinc-300'
              }`}
            >
              {activeDragOver ? 'Release to drop files here' : 'Drop files or images here'}
            </span>
            <span className="text-[10px] text-zinc-500 font-normal">
              Drop files to stage in Floe Tray
            </span>
          </div>
        </motion.div>
      ) : (
        /* 2. FILLED STATE: 2-Row Grid of Staged Items with subtle Clear All button */
        <div className={`relative w-full h-full flex flex-col justify-between ${draggingItemId ? 'overflow-visible' : 'overflow-hidden'}`}>
          {/* Top subtle bar: Count and Clear all button */}
          <div className="flex items-center justify-between px-1 pb-1 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-500 font-mono">
                {items.length} {items.length === 1 ? 'file' : 'files'} in Tray
              </span>
            </div>
            <button
              type="button"
              onClick={onClearAll}
              title={clearText}
              className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-rose-300 bg-white/4 hover:bg-rose-500/10 border border-white/6 hover:border-rose-500/20 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{clearText}</span>
            </button>
          </div>

          {/* 2-ROW GRID FILE LIST */}
          <div
            className={`grid grid-rows-2 grid-flow-col auto-cols-52.5 gap-2 flex-1 shelf-scroll p-1 pr-2 ${
              draggingItemId ? 'overflow-visible' : 'overflow-x-auto'
            }`}
          >
            <AnimatePresence>
              {items.map((item) => {
                const cleanName = getDisplayName(item.name);
                const cleanSize = getCleanSize(item);
                const extensionTag = getExtensionTag(item);
                const isThisItemDragging = draggingItemId === item.id;

                return (
                  <motion.div
                    key={item.id}
                    drag
                    dragMomentum={false}
                    dragSnapToOrigin={true}
                    onDragStart={() => handleCardDragStart(item)}
                    onDrag={handleCardDrag}
                    onDragEnd={(e: any, info: any) => handleCardDragEnd(e, info, item)}
                    whileDrag={{
                      scale: 1.05,
                      rotate: 2,
                      zIndex: 99999,
                      cursor: 'grabbing',
                    }}
                    className={`group/item relative shrink-0 w-52.5 h-full rounded-xl border p-2.5 flex items-center justify-between gap-2.5 transition-colors duration-150 cursor-grab active:cursor-grabbing select-none ${
                      isThisItemDragging
                        ? isOutsideTray
                          ? 'bg-rose-950/90 border-rose-500 shadow-[0_0_30px_rgba(244,63,94,0.4)]'
                          : 'bg-white/8 border-white/30 shadow-2xl'
                        : 'bg-white/4 hover:bg-white/8 border-white/10 hover:border-white/20 hover:shadow-lg hover:shadow-black/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 h-full">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={cleanName}
                          className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0 shadow-sm"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-white/6 border border-white/8 flex items-center justify-center shrink-0 text-zinc-300">
                          {getItemIcon(item.type)}
                        </div>
                      )}
                      <div className="flex flex-col justify-center min-w-0 flex-1 h-full gap-1">
                        <span className="text-[12px] font-medium text-white/95 truncate leading-snug" title={cleanName}>
                          {cleanName}
                        </span>
                        <div className="flex items-center gap-1.5 leading-none">
                          <span className="text-[10px] text-zinc-400 font-mono">
                            {cleanSize}
                          </span>
                          {extensionTag && (
                            <span className="text-[9px] font-mono font-medium px-1.5 py-0.5 rounded bg-white/6 text-zinc-300 border border-white/8 uppercase leading-none">
                              {extensionTag}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions on hover */}
                    <div className="flex items-center gap-1 opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(item);
                        }}
                        title={item.filePath ? 'Copy File Path' : 'Copy'}
                        className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveItem(item.id);
                        }}
                        title="Remove from tray"
                        className="p-1 rounded-md hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Dragging Out Warning Overlay on the card itself */}
                    <AnimatePresence>
                      {isThisItemDragging && isOutsideTray && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.92 }}
                          transition={{ duration: 0.12 }}
                          className="absolute inset-0 z-50 rounded-xl bg-rose-950/95 border-2 border-rose-500 backdrop-blur-md flex items-center justify-center gap-2 px-2.5 pointer-events-none shadow-2xl"
                        >
                          <div className="w-8 h-8 rounded-full bg-rose-500/30 border border-rose-500/60 flex items-center justify-center shrink-0">
                            <Trash2 className="w-4 h-4 text-rose-300 animate-bounce" />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-[11px] font-bold text-rose-100 leading-tight">Delete File</span>
                            <span className="text-[9px] text-rose-300/90 font-medium leading-tight">Release to remove</span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Active Drag-Over Overlay while files exist */}
          <AnimatePresence>
            {activeDragOver && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-30 rounded-2xl border-2 border-dashed border-white/70 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2 pointer-events-none"
              >
                <Download className="w-6 h-6 text-white animate-bounce" />
                <span className="text-xs font-semibold text-white">
                  Release to drop files here
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
