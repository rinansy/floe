import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, Plus, ChevronLeft, ChevronRight, Copy, X, Check, FileText, Code2, FilePlus } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { TriStateCheckbox, TaskStatus } from './TriStateCheckbox';
import {
  copyToClipboard,
  formatTodoListPlainText,
  formatTodoListMarkdown,
} from './CopyTodoMenu';

export interface TodoItem {
  id: string;
  text: string;
  status: TaskStatus;
  completed?: boolean;
}

export interface NoteSheet {
  id: string;
  title: string;
  items: TodoItem[];
  isDetached: boolean;
  position?: { x: number; y: number };
  size?: { width: number; height: number };
}

export const DEFAULT_SHEETS: NoteSheet[] = [
  {
    id: 'sheet-1',
    title: 'Focus Tasks',
    isDetached: false,
    items: [],
  },
];

interface FloeTodoListProps {
  title?: string;
  addTaskPlaceholder?: string;
  noTasksText?: string;
  sheets: NoteSheet[];
  onSaveSheets: (updated: NoteSheet[]) => void;
  onDetachSheet: (sheetId: string, point: { x: number; y: number }) => void;
  onDeleteSheet?: (sheetId: string) => void;
  isTaskDragging?: boolean;
  onTaskDragChange?: (isDragging: boolean) => void;
  isScheduleDragging?: boolean;
  isScheduleDragOver?: boolean;
}

export const FloeTodoList: React.FC<FloeTodoListProps> = ({
  addTaskPlaceholder = '+ Add task...',
  noTasksText = 'No tasks',
  sheets,
  onSaveSheets,
  onDetachSheet,
  onDeleteSheet,
  isTaskDragging = false,
  onTaskDragChange,
  isScheduleDragging = false,
  isScheduleDragOver = false,
}) => {
  const [activeDockedIndex, setActiveDockedIndex] = useState(0);
  const [newText, setNewText] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState('');
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingTodoText, setEditingTodoText] = useState('');
  const [showCopyOverlay, setShowCopyOverlay] = useState(false);
  const [copiedMode, setCopiedMode] = useState<'plain' | 'markdown' | null>(null);

  const handleCopyFromOverlay = async (type: 'plain' | 'markdown') => {
    if (!activeSheet) return;
    const content =
      type === 'plain'
        ? formatTodoListPlainText(activeSheet)
        : formatTodoListMarkdown(activeSheet);

    const ok = await copyToClipboard(content);
    if (ok) {
      setCopiedMode(type);
      setTimeout(() => {
        setCopiedMode(null);
        setShowCopyOverlay(false);
      }, 700);
    }
  };

  const [direction, setDirection] = useState<number>(1);
  const dockedSheets = sheets.filter((s) => !s.isDetached);

  const prevDockedCountRef = useRef(dockedSheets.length);

  // Auto-switch to newly added sheet when sheet count increases (e.g. dropped schedule or + button)
  useEffect(() => {
    const docked = sheets.filter((s) => !s.isDetached);
    if (docked.length > prevDockedCountRef.current) {
      setDirection(1);
      setActiveDockedIndex(docked.length - 1);
    }
    prevDockedCountRef.current = docked.length;
  }, [sheets]);

  // Ensure activeDockedIndex is always valid
  useEffect(() => {
    if (dockedSheets.length > 0 && activeDockedIndex >= dockedSheets.length) {
      setActiveDockedIndex(dockedSheets.length - 1);
    }
  }, [dockedSheets.length, activeDockedIndex]);

  const activeSheet = dockedSheets[activeDockedIndex] || dockedSheets[0] || sheets[0];
  const card0 = activeSheet;
  const card1 = dockedSheets.length >= 2
    ? dockedSheets[(activeDockedIndex + 1) % dockedSheets.length]
    : null;
  const card2 = dockedSheets.length >= 3
    ? dockedSheets[(activeDockedIndex + 2) % dockedSheets.length]
    : null;

  const stackCount = Math.min(dockedSheets.length, 3);
  const topOffset = stackCount === 3 ? 8 : stackCount === 2 ? 5 : 0;
  const rightOffset = stackCount === 3 ? 10 : stackCount === 2 ? 6 : 0;

  // Helper to add a new sheet to the pad
  const addNewSheet = () => {
    const newSheet: NoteSheet = {
      id: `sheet-${Date.now()}`,
      title: `Page ${sheets.length + 1}`,
      isDetached: false,
      items: [],
    };
    const updated = [...sheets, newSheet];
    onSaveSheets(updated);
    const newDocked = updated.filter((s) => !s.isDetached);
    setDirection(1);
    setActiveDockedIndex(newDocked.length - 1);
  };

  // Switch between pages in the docked pad with infinite modulo scroll
  const prevSheet = () => {
    if (dockedSheets.length > 1) {
      setDirection(-1);
      setActiveDockedIndex((prev) => (prev > 0 ? prev - 1 : dockedSheets.length - 1));
    }
  };

  const nextSheet = () => {
    if (dockedSheets.length > 1) {
      setDirection(1);
      setActiveDockedIndex((prev) => (prev < dockedSheets.length - 1 ? prev + 1 : 0));
    }
  };

  // Task operations on active sheet
  const setTodoStatusOnActiveSheet = (todoId: string, nextStatus: TaskStatus) => {
    if (!activeSheet) return;
    const updated = sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      return {
        ...s,
        items: s.items.map((item) =>
          item.id === todoId
            ? { ...item, status: nextStatus, completed: nextStatus === 2 }
            : item
        ),
      };
    });
    onSaveSheets(updated);
  };

  const removeTodoOnActiveSheet = (todoId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeSheet) return;
    const updated = sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      return {
        ...s,
        items: s.items.filter((item) => item.id !== todoId),
      };
    });
    onSaveSheets(updated);
  };

  const saveEditedTodo = (todoId: string) => {
    const trimmed = editingTodoText.trim();
    if (trimmed && activeSheet) {
      const updated = sheets.map((s) => {
        if (s.id !== activeSheet.id) return s;
        return {
          ...s,
          items: s.items.map((it) => (it.id === todoId ? { ...it, text: trimmed } : it)),
        };
      });
      onSaveSheets(updated);
    }
    setEditingTodoId(null);
  };

  const addTodoToActiveSheet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim() || !activeSheet) return;
    const newItem: TodoItem = {
      id: `${Date.now()}`,
      text: newText.trim(),
      status: 0,
      completed: false,
    };
    const updated = sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      return {
        ...s,
        items: [...s.items, newItem],
      };
    });
    onSaveSheets(updated);
    setNewText('');
  };

  if (dockedSheets.length === 0) {
    return (
      <div className="relative flex flex-col items-center justify-center flex-1 min-w-55 max-w-67.5 h-full p-4 text-center rounded-xl bg-white/2 border border-white/6 select-none overflow-hidden">
        <AnimatePresence>
          {isScheduleDragging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className={`absolute inset-0 z-50 rounded-xl flex flex-col items-center justify-center p-2 text-center pointer-events-none select-none overflow-hidden transition-all duration-150 ${
                isScheduleDragOver
                  ? 'bg-[#151722]/95 border-2 border-dashed border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.35)]'
                  : 'bg-[#12131b]/95 border-2 border-dashed border-cyan-400/40 shadow-[0_0_10px_rgba(34,211,238,0.12)]'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center mb-1 transition-colors ${
                  isScheduleDragOver
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-300'
                    : 'bg-cyan-500/15 text-cyan-400 border border-cyan-400/30'
                }`}
              >
                <FilePlus className="w-4 h-4 stroke-[2.2]" />
              </div>
              <span className={`text-[11px] font-bold tracking-tight transition-colors ${
                isScheduleDragOver ? 'text-white' : 'text-zinc-200'
              }`}>
                {isScheduleDragOver ? 'Release to add note' : 'Drop here to add note'}
              </span>
              <span className="text-[9px] text-cyan-300/80 mt-0.5 font-medium">
                New checklist paper
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <FileText className="w-8 h-8 text-zinc-600 mb-2" />
        <span className="text-xs text-zinc-400 font-medium">All notes are on desktop</span>
        <button
          type="button"
          onClick={addNewSheet}
          className="mt-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-xs font-semibold text-white transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Note</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col justify-between flex-1 min-w-55 max-w-67.5 h-38.75 select-none ${
      isTaskDragging ? 'overflow-visible' : 'overflow-hidden'
    }`}>
      {/* CARD 2 (Deepest in 3-stack, peeking top & right) */}
      {card2 && (
        <motion.div
          key={`card-back-${card2.id}`}
          onClick={() => {
            setDirection(1);
            setActiveDockedIndex((activeDockedIndex + 2) % dockedSheets.length);
          }}
          title={`Click to bring "${card2.title}" to top`}
          className="absolute rounded-xl bg-[#0d0e14] border border-white/7 shadow-sm cursor-pointer hover:border-white/20 hover:opacity-90 transition-all overflow-hidden p-2 z-0 opacity-45 group/card2"
          style={{
            top: '0px',
            left: '10px',
            right: '0px',
            height: `${155 - topOffset}px`,
          }}
        >
          <div className="flex items-center justify-between text-[9px] text-zinc-500 font-semibold truncate group-hover/card2:text-zinc-200">
            <span className="truncate max-w-30">{card2.title}</span>
            <span className="text-[8px] font-mono text-zinc-600">{card2.items.length} items</span>
          </div>
        </motion.div>
      )}

      {/* CARD 1 (Middle in 3-stack, peeking top & right) */}
      {card1 && (
        <motion.div
          key={`card-mid-${card1.id}`}
          onClick={() => {
            setDirection(1);
            nextSheet();
          }}
          title={`Click to bring "${card1.title}" to top`}
          className="absolute rounded-xl bg-[#12131b] border border-white/10 shadow-md cursor-pointer hover:border-white/22 hover:opacity-95 transition-all overflow-hidden p-2 z-10 opacity-80 group/card1"
          style={{
            top: stackCount === 3 ? '4px' : '0px',
            left: stackCount === 3 ? '5px' : '6px',
            right: stackCount === 3 ? '5px' : '0px',
            height: `${155 - topOffset}px`,
          }}
        >
          <div className="flex items-center justify-between text-[10px] text-zinc-400 font-semibold border-b border-white/6 pb-1 group-hover/card1:text-zinc-200">
            <span className="truncate max-w-32.5">{card1.title}</span>
            <span className="text-[8px] font-mono text-zinc-500">{card1.items.length} items</span>
          </div>
          <div className="flex flex-col gap-1 py-1 opacity-50">
            {card1.items.slice(0, 3).map((it) => (
              <div key={it.id} className="flex items-center gap-1.5 text-[10px] text-zinc-400 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-600 shrink-0" />
                <span className="truncate">{it.text}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* CARD 0 (Front / Active note - Draggable & Fully Interactive) */}
      <div
        className={`relative z-20 ${isTaskDragging ? 'overflow-visible' : ''}`}
        style={{
          marginTop: `${topOffset}px`,
          width: `calc(100% - ${rightOffset}px)`,
          height: `${155 - topOffset}px`,
        }}
      >
        {/* Dropzone Overlay - EXACT same dimensions and location as Card 0 */}
        <AnimatePresence>
          {isScheduleDragging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className={`absolute inset-0 z-50 rounded-xl flex flex-col items-center justify-center p-2 text-center pointer-events-none select-none overflow-hidden transition-all duration-150 ${
                isScheduleDragOver
                  ? 'bg-[#151722]/95 border-2 border-dashed border-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.3)]'
                  : 'bg-[#12131b]/95 border-2 border-dashed border-cyan-400/40 shadow-[0_0_8px_rgba(34,211,238,0.1)]'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center mb-1 transition-colors ${
                  isScheduleDragOver
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-300'
                    : 'bg-cyan-500/15 text-cyan-400 border border-cyan-400/30'
                }`}
              >
                <FilePlus className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
              <span className={`text-[10.5px] font-bold tracking-tight transition-colors ${
                isScheduleDragOver ? 'text-white' : 'text-zinc-200'
              }`}>
                {isScheduleDragOver ? 'Release to add note' : 'Drop here to add note'}
              </span>
              <span className="text-[8.5px] text-cyan-300/80 mt-0.5 font-medium">
                New checklist paper
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence custom={direction} initial={false}>
          {card0 && (
            <motion.div
              key={card0.id}
              custom={direction}
              variants={{
                enter: (dir: number) => ({
                  x: dir > 0 ? 32 : -32,
                  scale: 0.96,
                  opacity: 0,
                }),
                center: {
                  x: 0,
                  scale: 1,
                  opacity: 1,
                  transition: {
                    type: 'spring',
                    stiffness: 450,
                    damping: 28,
                    mass: 0.8,
                  },
                },
                exit: (dir: number) => ({
                  x: dir > 0 ? -32 : 32,
                  scale: 0.96,
                  opacity: 0,
                  transition: {
                    duration: 0.14,
                    ease: 'easeInOut',
                  },
                }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              className={`w-full h-full ${isTaskDragging ? 'overflow-visible' : ''}`}
            >
              {/* Inner Pure Draggable Card - No variants or animate prop to conflict with drag */}
              <motion.div
                drag
                dragSnapToOrigin={true}
                dragMomentum={false}
                onDragStart={() => {
                  onTaskDragChange?.(true);
                  invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
                }}
                onDragEnd={(_, info) => {
                  onTaskDragChange?.(false);
                  const dist = Math.hypot(info.offset.x, info.offset.y);
                  const droppedOutside =
                    dist > 40 ||
                    Math.abs(info.offset.y) > 30 ||
                    Math.abs(info.offset.x) > 30 ||
                    info.point.y > 180;

                  if (droppedOutside) {
                    onDetachSheet(card0.id, info.point);
                  }
                }}
                whileDrag={{
                  scale: 1.05,
                  rotate: 2.5,
                  boxShadow: '0 24px 60px rgba(0, 0, 0, 0.95), 0 0 30px rgba(34, 211, 238, 0.35)',
                  zIndex: 99999,
                  cursor: 'grabbing',
                }}
                className="w-full h-full flex flex-col justify-between p-2 rounded-xl bg-[#16171e] border border-white/14 shadow-xl cursor-grab active:cursor-grabbing overflow-hidden group/paper"
              >
              {/* Header: Reorder Buttons (< 1/3 >), Sheet Title, Count Badge, Copy, + New Page */}
              <div className="flex items-center justify-between pb-1 border-b border-white/8 shrink-0 gap-1">
                {/* Left: Reorder Controls (< 1/3 >) & Title */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex items-center bg-black/40 border border-white/8 rounded-md p-0.5 shrink-0 shadow-inner"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        prevSheet();
                      }}
                      disabled={dockedSheets.length <= 1}
                      title="Reorder Left / Previous Note (Infinite)"
                      className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 active:scale-90 disabled:opacity-30 disabled:hover:bg-transparent transition-all cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>

                    <span className="text-[9px] font-mono font-semibold text-zinc-400 px-1 select-none">
                      {activeDockedIndex + 1}/{dockedSheets.length}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        nextSheet();
                      }}
                      disabled={dockedSheets.length <= 1}
                      title="Reorder Right / Next Note (Infinite)"
                      className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 active:scale-90 disabled:opacity-30 disabled:hover:bg-transparent transition-all cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isEditingTitle ? (
                    <input
                      type="text"
                      value={tempTitle}
                      maxLength={20}
                      autoFocus
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => setTempTitle(e.target.value)}
                      onBlur={() => {
                        const trimmed = tempTitle.trim() || 'Untitled';
                        const updated = sheets.map((s) =>
                          s.id === card0.id ? { ...s, title: trimmed } : s
                        );
                        onSaveSheets(updated);
                        setIsEditingTitle(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const trimmed = tempTitle.trim() || 'Untitled';
                          const updated = sheets.map((s) =>
                            s.id === card0.id ? { ...s, title: trimmed } : s
                          );
                          onSaveSheets(updated);
                          setIsEditingTitle(false);
                        } else if (e.key === 'Escape') {
                          setIsEditingTitle(false);
                        }
                      }}
                      className="text-[11px] font-bold text-white bg-white/10 border border-white/20 rounded px-1 py-0.5 outline-none max-w-20 truncate font-sans"
                    />
                  ) : (
                    <span
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        setIsEditingTitle(true);
                        setTempTitle(card0.title);
                      }}
                      title="Click to rename task sheet"
                      className="text-[11px] font-bold text-white tracking-tight px-1 max-w-20 truncate cursor-pointer hover:bg-white/10 rounded transition-colors"
                    >
                      {card0.title}
                    </span>
                  )}
                </div>

                {/* Right: Delete Paper Button, Copy Button, + New Page */}
                <div onPointerDown={(e) => e.stopPropagation()} className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (onDeleteSheet) {
                        onDeleteSheet(card0.id);
                      } else {
                        const updated = sheets.filter((s) => s.id !== card0.id);
                        if (updated.length === 0) {
                          updated.push({
                            id: `sheet-${Date.now()}`,
                            title: 'Focus Tasks',
                            isDetached: false,
                            items: [],
                          });
                        }
                        onSaveSheets(updated);
                      }
                    }}
                    title="Delete this note paper"
                    className="p-1 rounded-md bg-white/8 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 transition-all active:scale-95 cursor-pointer shadow-sm flex items-center justify-center"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCopyOverlay(true)}
                    title="Copy task list (WhatsApp / Markdown)"
                    className="p-1 rounded-md bg-white/8 hover:bg-white/18 text-zinc-300 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm flex items-center justify-center"
                  >
                    <Copy className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={addNewSheet}
                    title="Add new paper sheet"
                    className="p-1 rounded-md bg-white/8 hover:bg-white/18 text-zinc-300 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

          {/* Todo Item List */}
          <div className="flex flex-col gap-1 flex-1 overflow-y-auto minimal-scroll my-0.5 pr-0.5 max-h-18">
            {activeSheet.items.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-4 text-zinc-500 text-[11px] italic">
                <span>{noTasksText}</span>
                <span className="text-[9px] text-zinc-600 not-italic mt-0.5">Drag note out to detach</span>
              </div>
            ) : (
              activeSheet.items.map((todo) => {
                const status: TaskStatus =
                  todo.status !== undefined
                    ? todo.status
                    : todo.completed
                    ? 2
                    : 0;
                return (
                  <div
                    key={todo.id}
                    className="flex items-center gap-2 p-1 rounded-lg hover:bg-white/4 group/todo transition-colors"
                  >
                    <TriStateCheckbox
                      status={status}
                      onChange={(next) => setTodoStatusOnActiveSheet(todo.id, next)}
                    />
                    {editingTodoId === todo.id ? (
                      <input
                        type="text"
                        value={editingTodoText}
                        maxLength={80}
                        autoFocus
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingTodoText(e.target.value)}
                        onBlur={() => saveEditedTodo(todo.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            saveEditedTodo(todo.id);
                          } else if (e.key === 'Escape') {
                            setEditingTodoId(null);
                          }
                        }}
                        className="flex-1 bg-white/10 border border-white/25 rounded px-1.5 py-0.5 text-xs text-white outline-none font-sans"
                      />
                    ) : (
                      <span
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setEditingTodoId(todo.id);
                          setEditingTodoText(todo.text);
                        }}
                        title="Click text to edit task"
                        className={`text-xs truncate flex-1 leading-tight select-none cursor-text transition-colors hover:bg-white/4 px-1 py-0.5 rounded ${
                          status === 2
                            ? 'line-through text-zinc-500'
                            : status === 1
                            ? 'text-amber-200/90 font-medium'
                            : 'text-zinc-200'
                        }`}
                      >
                        {todo.text}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => removeTodoOnActiveSheet(todo.id, e)}
                      className="opacity-0 group-hover/todo:opacity-100 p-1 text-zinc-500 hover:text-rose-400 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Inline Add Task Input */}
          <form
            onSubmit={addTodoToActiveSheet}
            className="flex items-center gap-1.5 pt-1 border-t border-white/6 shrink-0"
          >
            <input
              type="text"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              onFocus={() => invoke('focus_window').catch(() => {})}
              placeholder={addTaskPlaceholder}
              className="flex-1 bg-transparent text-xs text-zinc-200 placeholder-zinc-500 outline-none px-1 py-0.5 rounded focus:bg-white/4"
            />
          </form>

          {/* Full Paper Copy Overlay (Takeover inside Notch with animated transition and Cancel X) */}
          <AnimatePresence>
            {showCopyOverlay && (
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute inset-0 z-30 p-2.5 rounded-xl bg-[#14151c]/98 backdrop-blur-2xl border border-white/15 flex flex-col justify-between shadow-2xl select-none"
              >
                {/* Header with Title and Cancel X button */}
                <div className="flex items-center justify-between pb-1.5 border-b border-white/8 shrink-0">
                  <div className="flex items-center gap-1.5 text-zinc-300">
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    <span className="text-[11px] font-bold text-white tracking-tight">
                      Copy Task List
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowCopyOverlay(false)}
                    title="Cancel and close"
                    className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Two Full Interactive Copy Option Cards */}
                <div className="flex flex-col gap-2 flex-1 justify-center py-1.5">
                  {/* Option 1: WhatsApp Format */}
                  <button
                    type="button"
                    onClick={() => handleCopyFromOverlay('plain')}
                    className="flex items-center justify-between w-full p-2.5 rounded-xl bg-white/4 hover:bg-white/9 active:bg-white/14 border border-white/6 hover:border-emerald-500/30 transition-all group cursor-pointer text-left shadow-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 group-hover:bg-emerald-500/25 group-hover:scale-105 transition-all">
                        <FileText className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                        WhatsApp Format
                      </span>
                    </div>

                    {copiedMode === 'plain' ? (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-md shrink-0 border border-emerald-500/30"
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" /> Copied!
                      </motion.span>
                    ) : null}
                  </button>

                  {/* Option 2: Markdown Format */}
                  <button
                    type="button"
                    onClick={() => handleCopyFromOverlay('markdown')}
                    className="flex items-center justify-between w-full p-2.5 rounded-xl bg-white/4 hover:bg-white/9 active:bg-white/14 border border-white/6 hover:border-blue-500/30 transition-all group cursor-pointer text-left shadow-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-400 group-hover:bg-blue-500/25 group-hover:scale-105 transition-all">
                        <Code2 className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                        Markdown Format
                      </span>
                    </div>

                    {copiedMode === 'markdown' ? (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="flex items-center gap-1 text-[10px] font-bold text-blue-400 bg-blue-500/15 px-2 py-0.5 rounded-md shrink-0 border border-blue-500/30"
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" /> Copied!
                      </motion.span>
                    ) : null}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
  </div>
</div>
);
};
