import React, { useState, useEffect, useRef } from 'react';
import { CalendarCheck, Trash2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { TriStateCheckbox, TaskStatus } from './TriStateCheckbox';

export interface AgendaItem {
  id: string;
  time: string;
  text: string;
  status: TaskStatus;
  completed?: boolean;
}

interface FloeCalendarAgendaProps {
  agendaTitle?: string;
  addPlaceholder?: string;
  emptyText?: string;
  todayText?: string;
  nothingForTodayText?: string;
  nothingForThisDayText?: string;
  locale?: string;
  isScheduleDragging?: boolean;
  onScheduleDragStart?: (data: { title: string; items: AgendaItem[]; point: { x: number; y: number } }) => void;
  onScheduleDrag?: (point: { x: number; y: number }) => void;
  onScheduleDragEnd?: (point: { x: number; y: number; data?: { title: string; items: AgendaItem[] } }) => void;
}

interface DbAgendaRecord {
  id: string;
  date_key: string;
  time: string;
  text: string;
  status: number;
  created_at: number;
}

export const FloeCalendarAgenda: React.FC<FloeCalendarAgendaProps> = ({
  addPlaceholder = '+ Add schedule...',
  nothingForTodayText = 'Nothing for today',
  nothingForThisDayText = 'Nothing for this day',
  locale = 'en-US',
  isScheduleDragging = false,
  onScheduleDragStart,
  onScheduleDrag,
  onScheduleDragEnd,
}) => {
  const [newAgendaText, setNewAgendaText] = useState('');
  const justDraggedRef = useRef(false);

  // Generate 61 days: 30 days before, today, 30 days after
  const { days, todayIndex } = React.useMemo(() => {
    const list = [];
    const now = new Date();
    const centerIdx = 30;

    for (let i = -centerIdx; i <= centerIdx; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);

      const dayNum = String(d.getDate()).padStart(2, '0');
      const fullDay = d.toLocaleDateString(locale, { weekday: 'short' }).toUpperCase();
      const shortDay = fullDay.charAt(0);
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

      list.push({
        date: d,
        dayNum,
        fullDay,
        shortDay,
        isWeekend,
        isToday: i === 0,
        key,
      });
    }

    return { days: list, todayIndex: centerIdx };
  }, [locale]);

  const [selectedDateIndex, setSelectedDateIndex] = useState(todayIndex);

  // Synchronize when todayIndex changes
  useEffect(() => {
    setSelectedDateIndex(todayIndex);
  }, [todayIndex]);

  // Dynamic month display: 'Oct' or 'Okt' (Title Case)
  const currentMonth = React.useMemo(() => {
    const d = days[selectedDateIndex]?.date || new Date();
    const m = d.toLocaleDateString(locale, { month: 'short' });
    return m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
  }, [days, selectedDateIndex, locale]);

  const selectedKey = days[selectedDateIndex]?.key || 'today';

  // State: agenda map grouped by date_key
  const [agendaMap, setAgendaMap] = useState<Record<string, AgendaItem[]>>(() => {
    const saved = localStorage.getItem('floe_agenda_map');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed['today'] && parsed['today'][0]?.text === 'Team Architecture Sync') {
          return {};
        }
        return parsed;
      } catch {
        return {};
      }
    }
    return {};
  });

  // Load from SQLite on mount
  useEffect(() => {
    invoke<DbAgendaRecord[]>('db_get_agenda')
      .then((records) => {
        if (records && Array.isArray(records)) {
          const map: Record<string, AgendaItem[]> = {};
          for (const r of records) {
            const item: AgendaItem = {
              id: r.id,
              time: r.time,
              text: r.text,
              status: (r.status as TaskStatus) ?? 0,
              completed: r.status === 2,
            };
            if (!map[r.date_key]) {
              map[r.date_key] = [];
            }
            map[r.date_key].push(item);
          }
          setAgendaMap(map);
          localStorage.setItem('floe_agenda_map', JSON.stringify(map));
        }
      })
      .catch((e) => {
        console.warn('Failed to load agenda from SQLite:', e);
      });
  }, []);

  const saveAgendaMap = (newMap: Record<string, AgendaItem[]>) => {
    setAgendaMap(newMap);
    localStorage.setItem('floe_agenda_map', JSON.stringify(newMap));
  };

  const currentAgenda = agendaMap[selectedKey] || [];

  const setAgendaItemStatus = (id: string, nextStatus: TaskStatus) => {
    const updated = currentAgenda.map((item) =>
      item.id === id
        ? { ...item, status: nextStatus, completed: nextStatus === 2 }
        : item
    );
    saveAgendaMap({ ...agendaMap, [selectedKey]: updated });

    invoke('db_set_agenda_status', { id, status: nextStatus }).catch((e) => {
      console.warn('Failed to update agenda status in SQLite:', e);
    });
  };

  const removeAgendaItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = currentAgenda.filter((item) => item.id !== id);
    saveAgendaMap({ ...agendaMap, [selectedKey]: updated });

    invoke('db_delete_agenda_item', { id }).catch((e) => {
      console.warn('Failed to delete agenda item from SQLite:', e);
    });
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgendaText.trim()) return;

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const id = `${Date.now()}`;
    const newItem: AgendaItem = {
      id,
      time: timeStr,
      text: newAgendaText.trim(),
      status: 0,
      completed: false,
    };

    saveAgendaMap({
      ...agendaMap,
      [selectedKey]: [...currentAgenda, newItem],
    });

    setNewAgendaText('');

    // Save to SQLite
    invoke('db_save_agenda_item', {
      item: {
        id,
        date_key: selectedKey,
        time: timeStr,
        text: newItem.text,
        status: 0,
        created_at: Date.now(),
      },
    }).catch((err) => {
      console.warn('Failed to save agenda item to SQLite:', err);
    });
  };

  // Wheel scroll to shift days
  const handleWheel = (e: React.WheelEvent) => {
    if (e.deltaY > 0 || e.deltaX > 0) {
      setSelectedDateIndex((prev) => Math.min(days.length - 4, prev + 1));
    } else if (e.deltaY < 0 || e.deltaX < 0) {
      setSelectedDateIndex((prev) => Math.max(3, prev - 1));
    }
  };

  const handleListPointerDown = (e: React.PointerEvent) => {
    // Only respond to primary mouse button
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Don't drag if clicking checkbox, delete button, or input
    if (target.closest('button') || target.closest('input')) {
      return;
    }
    if (currentAgenda.length === 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let hasTriggeredDrag = false;

    const handlePointerMove = (moveEv: PointerEvent) => {
      const dist = Math.hypot(moveEv.clientX - startX, moveEv.clientY - startY);
      if (!hasTriggeredDrag) {
        if (dist > 5) {
          hasTriggeredDrag = true;
          justDraggedRef.current = true;
          const title = days[selectedDateIndex]?.isToday
            ? 'Today Schedule'
            : `${currentMonth} ${days[selectedDateIndex]?.dayNum} Schedule`;
          onScheduleDragStart?.({
            title,
            items: currentAgenda,
            point: { x: moveEv.clientX, y: moveEv.clientY },
          });
        }
      } else {
        onScheduleDrag?.({ x: moveEv.clientX, y: moveEv.clientY });
      }
    };

    const handlePointerUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);

      if (hasTriggeredDrag) {
        const title = days[selectedDateIndex]?.isToday
          ? 'Today Schedule'
          : `${currentMonth} ${days[selectedDateIndex]?.dayNum} Schedule`;
        onScheduleDragEnd?.({
          x: upEv.clientX,
          y: upEv.clientY,
          data: {
            title,
            items: currentAgenda,
          },
        });
        setTimeout(() => {
          justDraggedRef.current = false;
        }, 120);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // 7 visible dates centered around selectedDateIndex (-3 to +3)
  const visibleOffsets = [-3, -2, -1, 0, 1, 2, 3];

  return (
    <div
      onWheel={handleWheel}
      className="flex flex-col justify-between flex-1 min-w-52.5 max-w-65 h-full py-1 px-3 select-none overflow-hidden relative group/cal"
    >
      {/* TOP: Month name on left + 7-Day Reel */}
      <div className="flex items-center justify-between w-full pt-0.5 pb-1">
        {/* Month Name (e.g. "Oct") */}
        <span className="text-[20px] font-bold text-white tracking-tight leading-none shrink-0 pl-0.5 select-none font-sans">
          {currentMonth}
        </span>

        {/* 7-Day Horizontal Strip */}
        <div className="flex items-center gap-1 shrink-0">
          {visibleOffsets.map((offset) => {
            const idx = selectedDateIndex + offset;
            const item = days[idx];
            if (!item) return null;

            const isSelected = offset === 0;
            const dist = Math.abs(offset);

            // Distance-based fade
            const opacityClass =
              dist === 0
                ? 'opacity-100'
                : dist === 1
                ? 'opacity-90'
                : dist === 2
                ? 'opacity-65'
                : 'opacity-25';

            return (
              <button
                key={item.key}
                onClick={() => setSelectedDateIndex(idx)}
                className={`flex flex-col items-center justify-center w-5 py-0.5 rounded-lg transition-all duration-150 cursor-pointer ${opacityClass} ${
                  isSelected ? 'scale-105' : 'hover:opacity-100'
                }`}
              >
                {/* Day of Week */}
                <span
                  className={`text-[8px] font-bold leading-none mb-0.5 ${
                    isSelected
                      ? 'text-zinc-200 tracking-wider font-extrabold'
                      : item.isWeekend
                      ? 'text-[#e06c75]'
                      : 'text-zinc-400'
                  }`}
                >
                  {isSelected ? item.fullDay : item.shortDay}
                </span>

                {/* Day Number */}
                <span
                  className={`leading-tight font-mono tracking-tighter ${
                    isSelected
                      ? 'text-[#2f80ed] font-bold text-[16px]'
                      : item.isWeekend
                      ? 'text-[#e06c75] font-semibold text-[13px]'
                      : 'text-zinc-300 font-semibold text-[13px]'
                  }`}
                >
                  {item.dayNum}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MIDDLE: Agenda List or Clean Empty State */}
      <div
        onPointerDown={handleListPointerDown}
        className={`flex-1 flex flex-col justify-start items-center w-full min-h-18.75 max-h-21.25 overflow-y-auto minimal-scroll pr-0.5 my-0.5 select-none transition-opacity duration-150 ${
          currentAgenda.length > 0 ? 'cursor-grab active:cursor-grabbing' : ''
        } ${isScheduleDragging ? 'opacity-40' : 'opacity-100'}`}
      >
        {currentAgenda.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-2 text-zinc-500 select-none">
            <CalendarCheck className="w-6 h-6 text-zinc-600 stroke-[1.4] mb-1" />
            <span className="text-[11px] text-zinc-500 font-normal tracking-tight">
              {days[selectedDateIndex]?.isToday
                ? nothingForTodayText
                : nothingForThisDayText}
            </span>
          </div>
        ) : (
          <div className="w-full flex flex-col gap-1 py-0.5">
            {currentAgenda.map((item) => {
              const status: TaskStatus =
                item.status !== undefined
                  ? item.status
                  : item.completed
                  ? 2
                  : 0;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-1.5 p-1 rounded-lg hover:bg-white/4 group/item transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <TriStateCheckbox
                      status={status}
                      onChange={(next) => setAgendaItemStatus(item.id, next)}
                      size="sm"
                    />
                    <span
                      onClick={() => {
                        if (justDraggedRef.current) return;
                        setAgendaItemStatus(
                          item.id,
                          (((status + 1) % 3) as TaskStatus)
                        );
                      }}
                      className={`text-[10.5px] truncate select-none cursor-pointer leading-tight transition-colors ${
                        status === 2
                          ? 'line-through text-zinc-500'
                          : status === 1
                          ? 'text-amber-200/90 font-medium'
                          : 'text-zinc-200'
                      }`}
                    >
                      {item.text}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => removeAgendaItem(item.id, e)}
                      className="opacity-0 group-hover/item:opacity-100 p-0.5 text-zinc-500 hover:text-rose-400 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BOTTOM: Inline Add Schedule Input (Matching Task Input) */}
      <form
        onSubmit={handleAddSubmit}
        className="flex items-center gap-1.5 pt-1 border-t border-white/6 shrink-0 w-full"
      >
        <input
          type="text"
          value={newAgendaText}
          onChange={(e) => setNewAgendaText(e.target.value)}
          onFocus={() => invoke('focus_window').catch(() => {})}
          placeholder={addPlaceholder}
          className="flex-1 bg-transparent text-xs text-zinc-200 placeholder-zinc-500 outline-none px-1 py-0.5 rounded focus:bg-white/4"
        />
      </form>
    </div>
  );
};
