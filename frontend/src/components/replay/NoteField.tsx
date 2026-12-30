import React, { useEffect, useRef } from 'react';
import { NOTE_MAX_LENGTH } from '../../api/notes';

interface NoteFieldProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** Escape, only while nothing would be lost. */
  onEscape: () => void;
  /** True when closing would throw away what was typed. */
  dirty: boolean;
  placeholder?: string;
}

/** The text of a note: grows with it. Enter saves, Shift+Enter starts a new line. */
export const NoteField: React.FC<NoteFieldProps> = ({ id, label, value, onChange, onSubmit, onEscape, dirty, placeholder }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const field = ref.current!;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + 2}px`; // + the borders
  }, [value]);

  // The browser's own focus scroll centres the field and pushes the video out of sight: scroll only as far as needed.
  useEffect(() => {
    const field = ref.current!;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    (field.closest('form') ?? field).scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <textarea
      ref={ref}
      id={id}
      aria-label={label}
      rows={1}
      value={value}
      maxLength={NOTE_MAX_LENGTH}
      placeholder={placeholder}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => {
        // Enter or Escape that ends a Vietnamese IME composition is not for the form.
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onSubmit();
        } else if (e.key === 'Escape' && !dirty) {
          onEscape();
        }
      }}
      className="block w-full resize-none max-h-40 rounded-lg border border-ink/20 px-3 py-[7px] text-sm leading-5 text-ink outline-none focus:border-pitch"
    />
  );
};
