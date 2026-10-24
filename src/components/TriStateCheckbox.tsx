import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Minus } from 'lucide-react';

export type TaskStatus = 0 | 1 | 2; // 0 = uncheck, 1 = in_progress (-), 2 = completed (check)

interface TriStateCheckboxProps {
  status: TaskStatus;
  onChange: (next: TaskStatus) => void;
  className?: string;
  size?: 'sm' | 'md';
}

export const TriStateCheckbox: React.FC<TriStateCheckboxProps> = ({
  status,
  onChange,
  className = '',
  size = 'md',
}) => {
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Cycle: 0 (uncheck) -> 1 (in-progress) -> 2 (checked) -> 0 (uncheck)
    const nextStatus = (((status || 0) + 1) % 3) as TaskStatus;
    onChange(nextStatus);
  };

  const isSmall = size === 'sm';
  const boxDim = isSmall ? 'w-3 h-3 rounded-[3px]' : 'w-3.5 h-3.5 rounded-[4px]';
  const iconDim = isSmall ? 'w-2 h-2' : 'w-2.5 h-2.5';

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.8 }}
      whileHover={{ scale: 1.08 }}
      onClick={handleClick}
      className={`relative flex items-center justify-center shrink-0 border cursor-pointer select-none transition-colors duration-150 ${boxDim} ${
        status === 2
          ? 'bg-white border-white shadow-sm'
          : status === 1
          ? 'bg-amber-400/20 border-amber-400/90 shadow-[0_0_8px_rgba(251,191,36,0.3)]'
          : 'bg-white/3 border-zinc-500 hover:border-zinc-300'
      } ${className}`}
      title={
        status === 0
          ? 'Mark In-Progress'
          : status === 1
          ? 'Mark Completed'
          : 'Mark Unchecked'
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        {status === 2 ? (
          <motion.div
            key="check"
            initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 25 }}
            className="flex items-center justify-center"
          >
            <Check className={`${iconDim} text-black stroke-[3.5]`} />
          </motion.div>
        ) : status === 1 ? (
          <motion.div
            key="minus"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 25 }}
            className="flex items-center justify-center"
          >
            <Minus className={`${iconDim} text-amber-300 stroke-[3.5]`} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
};
