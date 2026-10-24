import React, { useState, useRef, useEffect } from 'react';
import { Copy, Check, FileText, Code2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { NoteSheet } from './FloeTodoList';

interface CopyTodoMenuProps {
  sheet: NoteSheet;
  className?: string;
  align?: 'left' | 'right';
}

/**
 * Copies string to system clipboard with fallback for desktop webviews.
 */
export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.warn('navigator.clipboard.writeText failed, using textarea fallback:', err);
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    textArea.style.top = '-9999px';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('execCommand copy fallback failed:', err);
    return false;
  }
};

/**
 * Formats task sheet as plain text with emojis (⬜, ➖, ✅) suitable for WhatsApp / Chat.
 */
export const formatTodoListPlainText = (sheet: NoteSheet): string => {
  const lines: string[] = [];
  if (sheet.title) {
    lines.push(`*${sheet.title}*`);
  }
  for (const item of sheet.items) {
    const status = item.status !== undefined ? item.status : item.completed ? 2 : 0;
    const emoji = status === 2 ? '✅' : status === 1 ? '◔' : '☐';
    lines.push(`${emoji} ${item.text}`);
  }
  return lines.join('\n');
};

/**
 * Formats task sheet as standard GFM / Markdown task list (- [ ], - [-], - [x]).
 */
export const formatTodoListMarkdown = (sheet: NoteSheet): string => {
  const lines: string[] = [];
  if (sheet.title) {
    lines.push(`### ${sheet.title}`);
  }
  for (const item of sheet.items) {
    const status = item.status !== undefined ? item.status : item.completed ? 2 : 0;
    const mark = status === 2 ? '- [x]' : status === 1 ? '- [-]' : '- [ ]';
    lines.push(`${mark} ${item.text}`);
  }
  return lines.join('\n');
};

export const CopyTodoMenu: React.FC<CopyTodoMenuProps> = ({
  sheet,
  className = '',
  align = 'right',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'plain' | 'markdown' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent | PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [isOpen]);

  const handleCopy = async (type: 'plain' | 'markdown') => {
    const content =
      type === 'plain'
        ? formatTodoListPlainText(sheet)
        : formatTodoListMarkdown(sheet);

    const success = await copyToClipboard(content);
    if (success) {
      setCopiedType(type);
      setTimeout(() => {
        setCopiedType(null);
        setIsOpen(false);
      }, 900);
    }
  };

  return (
    <div
      ref={menuRef}
      className={`relative inline-flex items-center ${className}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        title="Copy task list (Plain Text / Markdown)"
        className={`p-1 rounded-md transition-all active:scale-95 cursor-pointer shadow-sm flex items-center justify-center ${
          isOpen
            ? 'bg-white/20 text-white'
            : 'bg-white/8 hover:bg-white/18 text-zinc-300 hover:text-white'
        }`}
      >
        <Copy className="w-3 h-3" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 4 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className={`absolute top-full mt-1.5 z-50 w-44 rounded-xl bg-[#181922]/95 backdrop-blur-xl border border-white/14 shadow-2xl p-1.5 flex flex-col gap-1 text-left select-none ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {/* Header label */}
            <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-500 border-b border-white/6">
              Copy Task List
            </div>

            {/* Option 1: WhatsApp Format */}
            <button
              type="button"
              onClick={() => handleCopy('plain')}
              className="flex items-center justify-between w-full px-2 py-1.5 rounded-lg text-left hover:bg-white/8 active:bg-white/12 transition-colors group cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 rounded-md bg-emerald-500/15 text-emerald-400 group-hover:bg-emerald-500/25 transition-colors">
                  <FileText className="w-3.5 h-3.5" />
                </div>
                <span className="text-[11px] font-medium text-zinc-200 group-hover:text-white truncate">
                  WhatsApp Format
                </span>
              </div>

              {copiedType === 'plain' ? (
                <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-400 shrink-0">
                  <Check className="w-3 h-3" />
                </span>
              ) : null}
            </button>

            {/* Option 2: Markdown Format */}
            <button
              type="button"
              onClick={() => handleCopy('markdown')}
              className="flex items-center justify-between w-full px-2 py-1.5 rounded-lg text-left hover:bg-white/8 active:bg-white/12 transition-colors group cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 rounded-md bg-blue-500/15 text-blue-400 group-hover:bg-blue-500/25 transition-colors">
                  <Code2 className="w-3.5 h-3.5" />
                </div>
                <span className="text-[11px] font-medium text-zinc-200 group-hover:text-white truncate">
                  Markdown Format
                </span>
              </div>

              {copiedType === 'markdown' ? (
                <span className="flex items-center gap-1 text-[10px] font-medium text-blue-400 shrink-0">
                  <Check className="w-3 h-3" />
                </span>
              ) : null}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
