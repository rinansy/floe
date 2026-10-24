import React, { useState, useEffect, useRef } from 'react';
import { motion, useMotionValue, useDragControls } from 'framer-motion';
import { Trash2, X, GripHorizontal } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { NoteSheet } from './FloeTodoList';
import { TriStateCheckbox, TaskStatus } from './TriStateCheckbox';
import { CopyTodoMenu } from './CopyTodoMenu';

export const MIN_STICKY_WIDTH = 275;
export const MIN_STICKY_HEIGHT = 290;
export const MAX_STICKY_WIDTH = 550;
export const MAX_STICKY_HEIGHT = 650;

type ResizeDirection = 'corner-br' | 'corner-bl' | 'right' | 'left' | 'bottom';

interface FloeStickyNoteProps {
  sheet: NoteSheet;
  onDelete: (id: string) => void;
  onDock: (id: string) => void;
  onUpdatePosition: (id: string, pos: { x: number; y: number }) => void;
  onUpdateSize?: (id: string, size: { width: number; height: number }) => void;
  onRectChange?: (id: string, rect: { x: number; y: number; width: number; height: number } | null) => void;
  onDragStateChange?: (isDragging: boolean) => void;
  onToggleTodo: (sheetId: string, todoId: string, nextStatus?: TaskStatus) => void;
  onUpdateTodoText?: (sheetId: string, todoId: string, text: string) => void;
  onRemoveTodo: (sheetId: string, todoId: string, e: React.MouseEvent) => void;
  onAddTodo: (sheetId: string, text: string) => void;
  onUpdateTitle?: (sheetId: string, title: string) => void;
  addTaskPlaceholder?: string;
}

export const FloeStickyNote: React.FC<FloeStickyNoteProps> = ({
  sheet,
  onDelete,
  onDock,
  onUpdatePosition,
  onUpdateSize,
  onRectChange,
  onDragStateChange,
  onToggleTodo,
  onUpdateTodoText,
  onRemoveTodo,
  onAddTodo,
  onUpdateTitle,
  addTaskPlaceholder = '+ Add task...',
}) => {
  const [inputText, setInputText] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState('');
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingTodoText, setEditingTodoText] = useState('');

  const dragControls = useDragControls();
  const nodeRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(sheet.position?.x ?? 220);
  const y = useMotionValue(sheet.position?.y ?? 220);

  // Dynamic resizable dimensions (min: 275x290, max: 550x650)
  const [size, setSize] = useState<{ width: number; height: number }>(() => ({
    width: Math.min(
      MAX_STICKY_WIDTH,
      Math.max(MIN_STICKY_WIDTH, sheet.size?.width ?? MIN_STICKY_WIDTH)
    ),
    height: Math.min(
      MAX_STICKY_HEIGHT,
      Math.max(MIN_STICKY_HEIGHT, sheet.size?.height ?? MIN_STICKY_HEIGHT)
    ),
  }));

  // Sync size when sheet.size updates from props
  useEffect(() => {
    if (sheet.size) {
      setSize({
        width: Math.min(
          MAX_STICKY_WIDTH,
          Math.max(MIN_STICKY_WIDTH, sheet.size.width)
        ),
        height: Math.min(
          MAX_STICKY_HEIGHT,
          Math.max(MIN_STICKY_HEIGHT, sheet.size.height)
        ),
      });
    }
  }, [sheet.size?.width, sheet.size?.height]);

  useEffect(() => {
    if (sheet.position) {
      x.set(sheet.position.x);
      y.set(sheet.position.y);
    }
  }, [sheet.position?.x, sheet.position?.y, x, y]);

  // Report measured bounding box on mount, position or size changes
  useEffect(() => {
    const updateRect = () => {
      const curX = sheet.position?.x ?? x.get();
      const curY = sheet.position?.y ?? y.get();
      onRectChange?.(sheet.id, {
        x: curX,
        y: curY,
        width: size.width,
        height: size.height,
      });
    };

    updateRect();
    const timer = setTimeout(updateRect, 100);

    return () => {
      clearTimeout(timer);
      onRectChange?.(sheet.id, null);
    };
  }, [sheet.id, sheet.position?.x, sheet.position?.y, size.width, size.height, onRectChange, x, y]);

  const sheetDone = sheet.items.filter((i) => i.completed).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    onAddTodo(sheet.id, inputText.trim());
    setInputText('');
  };

  const saveEditedTodo = (todoId: string) => {
    const trimmed = editingTodoText.trim();
    if (trimmed) {
      onUpdateTodoText?.(sheet.id, todoId, trimmed);
    }
    setEditingTodoId(null);
  };

  // Interactive Resizing Handler (Supports Bottom-Right, Bottom-Left, Right, Left, Bottom)
  const handleResizeStart = (
    e: React.PointerEvent<HTMLDivElement>,
    direction: ResizeDirection
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const targetElement = e.currentTarget;
    try {
      targetElement.setPointerCapture(e.pointerId);
    } catch {}

    const startPointerX = e.clientX;
    const startPointerY = e.clientY;
    const startW = size.width;
    const startH = size.height;
    const startXPos = x.get();
    const startYPos = y.get();

    invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
    onDragStateChange?.(true);

    let currentFinalX = startXPos;
    let currentFinalSize = { width: startW, height: startH };

    const handlePointerMove = (ev: PointerEvent) => {
      const deltaX = ev.clientX - startPointerX;
      const deltaY = ev.clientY - startPointerY;

      let newW = startW;
      let newH = startH;
      let newX = startXPos;

      // Handle horizontal resize depending on side
      if (direction === 'corner-br' || direction === 'right') {
        newW = Math.min(MAX_STICKY_WIDTH, Math.max(MIN_STICKY_WIDTH, startW + deltaX));
      } else if (direction === 'corner-bl' || direction === 'left') {
        const proposedW = startW - deltaX;
        newW = Math.min(MAX_STICKY_WIDTH, Math.max(MIN_STICKY_WIDTH, proposedW));
        const widthChange = newW - startW;
        newX = Math.max(10, startXPos - widthChange);
        x.set(newX);
      }

      // Handle vertical resize
      if (
        direction === 'corner-br' ||
        direction === 'corner-bl' ||
        direction === 'bottom'
      ) {
        newH = Math.min(MAX_STICKY_HEIGHT, Math.max(MIN_STICKY_HEIGHT, startH + deltaY));
      }

      currentFinalX = newX;
      currentFinalSize = { width: newW, height: newH };

      setSize({ width: newW, height: newH });
      onRectChange?.(sheet.id, {
        x: newX,
        y: startYPos,
        width: newW,
        height: newH,
      });
    };

    const handlePointerUp = () => {
      try {
        targetElement.releasePointerCapture(e.pointerId);
      } catch {}
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);

      if (direction === 'corner-bl' || direction === 'left') {
        onUpdatePosition(sheet.id, { x: currentFinalX, y: startYPos });
      }
      onUpdateSize?.(sheet.id, currentFinalSize);
      onRectChange?.(sheet.id, {
        x: currentFinalX,
        y: startYPos,
        width: currentFinalSize.width,
        height: currentFinalSize.height,
      });

      onDragStateChange?.(false);
      invoke('set_floe_state', { stateName: 'dormant' }).catch(() => {});
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  return (
    <motion.div
      ref={nodeRef}
      drag
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      onDragStart={() => {
        onDragStateChange?.(true);
        invoke('set_floe_state', { stateName: 'drag_drop' }).catch(() => {});
      }}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        x,
        y,
        width: size.width,
        height: size.height,
      }}
      onDragEnd={() => {
        const curX = Math.max(10, Math.min(window.innerWidth - size.width - 15, x.get()));
        const curY = Math.max(10, Math.min(window.innerHeight - size.height - 15, y.get()));
        x.set(curX);
        y.set(curY);
        onUpdatePosition(sheet.id, { x: curX, y: curY });
        onRectChange?.(sheet.id, {
          x: curX,
          y: curY,
          width: size.width,
          height: size.height,
        });
        if (onDragStateChange) {
          onDragStateChange(false);
        } else {
          invoke('set_floe_state', { stateName: 'dormant' }).catch(() => {});
        }
      }}
      initial={{ scale: 1.05, opacity: 0.95 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.85, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 26 }}
      className="z-50 rounded-2xl bg-[#0e0f14]/95 backdrop-blur-2xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.85)] p-3 text-white flex flex-col justify-between select-none relative group/sticky overflow-hidden"
    >
      {/* Sticky Note Title Bar with Drag Grip, Trash, and Dock Back (X) */}
      <div
        className="flex items-center justify-between pb-2 border-b border-white/10 cursor-grab active:cursor-grabbing select-none shrink-0"
        onPointerDown={(e) => dragControls.start(e)}
      >
        <div className="flex items-center gap-1.5 text-zinc-300 min-w-0">
          <GripHorizontal className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
          {isEditingTitle ? (
            <input
              type="text"
              value={tempTitle}
              maxLength={24}
              autoFocus
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => setTempTitle(e.target.value)}
              onBlur={() => {
                const trimmed = tempTitle.trim() || 'Untitled';
                onUpdateTitle?.(sheet.id, trimmed);
                setIsEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const trimmed = tempTitle.trim() || 'Untitled';
                  onUpdateTitle?.(sheet.id, trimmed);
                  setIsEditingTitle(false);
                } else if (e.key === 'Escape') {
                  setIsEditingTitle(false);
                }
              }}
              className="text-xs font-bold text-white bg-white/10 border border-white/20 rounded px-1.5 py-0.5 outline-none max-w-32.5 font-sans"
            />
          ) : (
            <span
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setIsEditingTitle(true);
                setTempTitle(sheet.title);
              }}
              title="Click to rename note"
              className="text-xs font-bold text-white tracking-wide truncate max-w-32.5 cursor-pointer hover:bg-white/10 px-1 py-0.5 rounded transition-colors"
            >
              {sheet.title}
            </span>
          )}
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/10 text-zinc-300 font-mono shrink-0 pointer-events-none">
            {sheetDone}/{sheet.items.length}
          </span>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Copy Task List */}
          <CopyTodoMenu sheet={sheet} />

          {/* Delete Sheet Button */}
          <button
            type="button"
            onClick={() => onDelete(sheet.id)}
            title="Delete sticky note"
            className="p-1 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {/* Dock Back into Notch (X) */}
          <button
            type="button"
            onClick={() => onDock(sheet.id)}
            title="Dock back to Floe Notch"
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dynamic Task List: Expands smoothly to use all vertical space when resized */}
      <div
        className="flex flex-col gap-1.5 flex-1 min-h-0 overflow-y-auto minimal-scroll my-2 pr-0.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {sheet.items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-6 text-zinc-500 text-xs">
            <span>No sticky tasks yet</span>
          </div>
        ) : (
          sheet.items.map((todo) => {
            const status: TaskStatus =
              todo.status !== undefined
                ? todo.status
                : todo.completed
                ? 2
                : 0;
            return (
              <div
                key={todo.id}
                className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white/6 group/sticky transition-colors"
              >
                <TriStateCheckbox
                  status={status}
                  onChange={(next) => onToggleTodo(sheet.id, todo.id, next)}
                />
                {editingTodoId === todo.id ? (
                  <input
                    type="text"
                    value={editingTodoText}
                    maxLength={100}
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
                    className="flex-1 bg-white/10 border border-white/25 rounded px-2 py-0.5 text-xs text-white outline-none font-sans"
                  />
                ) : (
                  <span
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      setEditingTodoId(todo.id);
                      setEditingTodoText(todo.text);
                    }}
                    title="Click text to edit task"
                    className={`text-xs truncate flex-1 select-none cursor-text transition-colors hover:bg-white/4 px-1 py-0.5 rounded ${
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
                  onClick={(e) => onRemoveTodo(sheet.id, todo.id, e)}
                  className="opacity-0 group-hover/sticky:opacity-100 p-1 text-zinc-500 hover:text-rose-400 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Add Task Input in Sticky Note */}
      <form
        onSubmit={handleSubmit}
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center gap-2 pt-2 border-t border-white/10 shrink-0"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onFocus={() => invoke('focus_window').catch(() => {})}
          placeholder={addTaskPlaceholder}
          className="flex-1 bg-white/4 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/30"
        />
        <button
          type="submit"
          className="px-2.5 py-1.5 bg-white text-black font-semibold text-xs rounded-lg hover:bg-zinc-200 transition-colors cursor-pointer"
        >
          +
        </button>
      </form>

      {/* Left Edge Resize Handle */}
      <div
        onPointerDown={(e) => handleResizeStart(e, 'left')}
        className="absolute top-4 left-0 bottom-4 w-1.5 cursor-ew-resize hover:bg-white/15 transition-colors z-20"
      />

      {/* Right Edge Resize Handle */}
      <div
        onPointerDown={(e) => handleResizeStart(e, 'right')}
        className="absolute top-4 right-0 bottom-4 w-1.5 cursor-ew-resize hover:bg-white/15 transition-colors z-20"
      />

      {/* Bottom Edge Resize Handle */}
      <div
        onPointerDown={(e) => handleResizeStart(e, 'bottom')}
        className="absolute bottom-0 left-5 right-5 h-1.5 cursor-ns-resize hover:bg-white/15 transition-colors z-20"
      />

      {/* Corner Resize Grip (Bottom-Left) */}
      <div
        onPointerDown={(e) => handleResizeStart(e, 'corner-bl')}
        title="Drag to resize note from bottom-left"
        className="absolute bottom-1 left-1 w-4 h-4 flex items-end justify-start p-0.5 cursor-nesw-resize group/resize-bl select-none z-30"
      >
        <svg
          viewBox="0 0 10 10"
          className="w-2.5 h-2.5 text-zinc-500 group-hover/resize-bl:text-white transition-colors pointer-events-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <line x1="2" y1="2" x2="8" y2="8" />
          <line x1="2" y1="5" x2="5" y2="8" />
          <line x1="2" y1="8" x2="2" y2="8" />
        </svg>
      </div>

      {/* Corner Resize Grip (Bottom-Right) */}
      <div
        onPointerDown={(e) => handleResizeStart(e, 'corner-br')}
        title="Drag to resize note from bottom-right"
        className="absolute bottom-1 right-1 w-4 h-4 flex items-end justify-end p-0.5 cursor-nwse-resize group/resize-br select-none z-30"
      >
        <svg
          viewBox="0 0 10 10"
          className="w-2.5 h-2.5 text-zinc-500 group-hover/resize-br:text-white transition-colors pointer-events-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <line x1="8" y1="2" x2="2" y2="8" />
          <line x1="8" y1="5" x2="5" y2="8" />
          <line x1="8" y1="8" x2="8" y2="8" />
        </svg>
      </div>
    </motion.div>
  );
};
