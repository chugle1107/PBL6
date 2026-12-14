import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, MessageSquarePlus } from 'lucide-react';
import { errorMessage } from '../../api/errors';
import { NOTE_MAX_LENGTH } from '../../api/notes';
import { formatLongClock } from '../../utils/clock';

interface NoteComposerProps {
  signedIn: boolean;
  currentTime: number;
  /** The moment being written about; null while the composer is closed. */
  draftTime: number | null;
  onOpen: () => void;
  onClose: () => void;
  /** Rejects when the note was not saved; the text then stays in the field. */
  onSave: (timeSeconds: number, body: string) => Promise<void>;
}

/** The bar under the video: one button that becomes a text field for the moment it was pressed. */
export const NoteComposer: React.FC<NoteComposerProps> = props => {
  const location = useLocation();
  const { signedIn, currentTime, draftTime, onOpen } = props;

  if (!signedIn) {
    return (
      <div className="rounded-xl bg-sheet border border-ink/10 px-4 py-3 text-sm text-ink/70">
        <Link to="/login" state={{ from: location }} className="font-semibold text-pitch hover:text-pitch-deep">Đăng nhập</Link>
        {' '}để ghi chú tại từng thời điểm của video.
      </div>
    );
  }
  if (draftTime != null) return <NoteForm key={draftTime} {...props} draftTime={draftTime} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-sheet border border-ink/10 px-4 py-3">
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep transition-colors"
      >
        <MessageSquarePlus className="w-4 h-4" />
        <span>Ghi chú tại <span className="tabular-nums">{formatLongClock(currentTime)}</span></span>
      </button>
      <span className="text-xs text-ink/70">
        Hoặc bấm phím <kbd className="px-1.5 py-0.5 rounded bg-ink/[0.06] border border-ink/15 font-bold text-ink">N</kbd>. Video tự dừng trong lúc bạn viết.
      </span>
    </div>
  );
};

const NoteForm: React.FC<NoteComposerProps & { draftTime: number }> = ({ draftTime, onClose, onSave }) => {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draftTime, body.trim());
    } catch (err) {
      setError(errorMessage(err, 'Chưa lưu được ghi chú. Kiểm tra kết nối rồi thử lại.'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl bg-sheet border border-pitch px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="note-body" className="text-sm font-semibold text-ink">
          Ghi chú tại <span className="tabular-nums">{formatLongClock(draftTime)}</span>
        </label>
        <input
          id="note-body"
          autoFocus
          autoComplete="off"
          value={body}
          maxLength={NOTE_MAX_LENGTH}
          onChange={e => setBody(e.target.value)}
          onKeyDown={e => {
            // Escape that ends a Vietnamese IME composition is not for the form.
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) onClose();
          }}
          placeholder="Ví dụ: lùi chân chậm"
          className="flex-1 min-w-[12rem] h-9 rounded-lg border border-ink/20 px-3 text-sm text-ink outline-none focus:border-pitch"
        />
        <button type="submit" disabled={!body.trim() || saving}
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep disabled:opacity-50">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Lưu
        </button>
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg text-sm font-semibold text-ink/70 hover:text-ink hover:bg-ink/[0.05]">
          Huỷ
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-loss mt-2">{error}</p>}
    </form>
  );
};
