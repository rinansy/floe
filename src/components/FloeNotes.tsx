import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface FloeNotesProps {
  title?: string;
  placeholder?: string;
  autoSavedText?: string;
}

export const FloeNotes: React.FC<FloeNotesProps> = ({
  title = 'Notes',
  placeholder = 'Type a quick note, snippet, or thought...',
  autoSavedText = 'Auto-saved',
}) => {
  const [note, setNote] = useState(() => {
    return localStorage.getItem('floe_simple_notes') || '';
  });
  const [copied, setCopied] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNote(val);
    localStorage.setItem('floe_simple_notes', val);
  };

  const copyNote = () => {
    if (!note) return;
    navigator.clipboard.writeText(note);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col justify-between w-32.5 h-full p-2 rounded-xl bg-white/3 border border-white/6 shrink-0">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] font-semibold text-zinc-300">{title}</span>
        {note && (
          <button
            onClick={copyNote}
            title="Copy note"
            className="p-1 rounded text-zinc-500 hover:text-white transition-colors"
          >
            {copied ? <Check className="w-2.5 h-2.5 text-white" /> : <Copy className="w-2.5 h-2.5" />}
          </button>
        )}
      </div>

      <textarea
        value={note}
        onChange={handleChange}
        placeholder={placeholder}
        className="w-full flex-1 bg-transparent text-[10px] text-zinc-300 placeholder-zinc-600 resize-none outline-none leading-relaxed my-1 font-mono minimal-scroll"
      />

      <div className="flex items-center justify-between text-[8px] text-zinc-600 font-mono pt-1 border-t border-white/4">
        <span>{note.length} chars</span>
        <span>{autoSavedText}</span>
      </div>
    </div>
  );
};
