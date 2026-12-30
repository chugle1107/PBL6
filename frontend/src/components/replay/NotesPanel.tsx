import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, Link2, MessageSquarePlus, Pencil, Play, Share2, Trash2 } from 'lucide-react';
import { errorMessage } from '../../api/errors';
import { sharedNotesUrl, type MatchNote } from '../../api/notes';
import { can } from '../../auth/session';
import type { MatchNotes } from '../../hooks/useMatchNotes';
import { formatLongClock } from '../../utils/clock';
import { Notice } from '../ui/Notice';
import { NoteField } from './NoteField';

/** The note the video is at: the last one passed in the previous few seconds. */
const ACTIVE_SECONDS = 8;

/** "Ghi chú" tab beside the video: the viewer's notes on this match and the link that shows them to the athlete. */
export const NotesPanel: React.FC<{
  data: MatchNotes;
  signedIn: boolean;
  currentTime: number;
  onPlay: (note: MatchNote) => void;
  onAdd: () => void;
}> = ({ data, signedIn, currentTime, onPlay, onAdd }) => {
  const { notes, shareToken, loadFailed } = data;
  const mayWrite = can('NOTE_WRITE');
  const mayShare = can('SHARE_LINK');
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [confirmUnshare, setConfirmUnshare] = useState(false);
  /** The note being rewritten and its text so far. */
  const [editing, setEditing] = useState<MatchNote | null>(null);
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 'all' or a note id, right after its link was copied. */
  const [copied, setCopied] = useState<'all' | number | null>(null);

  const run = async (action: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = (note?: MatchNote) =>
    run(async () => {
      const token = shareToken ?? (await data.share());
      if (!token) return;
      try {
        await navigator.clipboard.writeText(sharedNotesUrl(token, note?.id));
        setCopied(note?.id ?? 'all');
        window.setTimeout(() => setCopied(null), 2500);
      } catch {
        setError('Trình duyệt không cho sao chép. Hãy chép link trong ô bên trên.');
      }
    }, 'Chưa tạo được link chia sẻ. Hãy thử lại.');

  const saveEdit = () => {
    if (!editing?.body.trim()) return;
    void run(async () => {
      await data.edit(editing.id, editing.body.trim());
      setEditing(null);
    }, 'Chưa sửa được ghi chú. Hãy thử lại.');
  };

  if (!signedIn) {
    return (
      <p className="flex-1 text-sm text-ink/70 text-center px-4 py-16">
        <Link to="/login" state={{ from: location }} className="font-semibold text-pitch hover:text-pitch-deep">Đăng nhập</Link>
        {' '}để ghi chú và chia sẻ cho vận động viên.
      </p>
    );
  }
  if (loadFailed) {
    return (
      <div className="flex-1">
        <Notice tone="error" action={{ label: 'Thử lại', onClick: data.reload }}>Không tải được ghi chú.</Notice>
      </div>
    );
  }

  const activeId = [...notes].reverse().find(n => n.timeSeconds <= currentTime + 0.5 && currentTime - n.timeSeconds < ACTIVE_SECONDS)?.id;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {(notes.length > 0 || shareToken) && (
        <div className="rounded-lg border border-ink/10 bg-ink/[0.03] p-3 mb-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-ink/75">
              {shareToken ? 'Ai có link đều xem được mọi ghi chú của bạn ở trận này.' : 'Chỉ bạn thấy các ghi chú này.'}
            </p>
            {(shareToken || mayShare) && (
              <button type="button" disabled={busy} onClick={() => copyLink()}
                className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-pitch text-white text-xs font-semibold hover:bg-pitch-deep disabled:opacity-60">
                {copied === 'all' ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                {copied === 'all' ? 'Đã sao chép' : shareToken ? 'Sao chép link' : 'Tạo link chia sẻ'}
              </button>
            )}
          </div>
          {shareToken && confirmUnshare && (
            <div className="flex items-center gap-3 min-h-7 text-xs font-semibold">
              <span className="mr-auto text-ink/75">Link đã gửi sẽ không mở được nữa. Tắt?</span>
              {/* "Giữ" takes the place of the button just pressed, so a double click changes nothing. */}
              <button type="button" disabled={busy} className="shrink-0 text-loss hover:underline"
                onClick={() => run(async () => {
                  await data.unshare();
                  setConfirmUnshare(false);
                }, 'Chưa tắt được link. Hãy thử lại.')}>
                Tắt link
              </button>
              <button type="button" onClick={() => setConfirmUnshare(false)} className="shrink-0 text-ink/70 hover:text-ink">Giữ link</button>
            </div>
          )}
          {shareToken && !confirmUnshare && (
            <div className="flex items-center gap-2">
              <input readOnly name="notes-link" aria-label="Link chia sẻ ghi chú" value={sharedNotesUrl(shareToken)} onFocus={e => e.target.select()}
                className="flex-1 min-w-0 h-7 rounded border border-ink/10 bg-sheet px-2 text-[11px] text-ink/75" />
              {mayShare && (
                <button type="button" disabled={busy} onClick={() => setConfirmUnshare(true)}
                  className="shrink-0 text-xs font-semibold text-loss hover:underline">
                  Tắt link
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-loss mb-2">{error}</p>}

      {notes.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
          <MessageSquarePlus className="w-8 h-8 text-ink/30" aria-hidden />
          <p className="text-sm font-semibold text-ink mt-3">Chưa có ghi chú nào</p>
          <p className="text-xs text-ink/70 mt-1">Dừng ở đoạn cần góp ý, viết vài chữ, rồi gửi link cho vận động viên xem đúng đoạn đó.</p>
          {mayWrite && (
            <button type="button" onClick={onAdd} className="mt-4 h-9 px-4 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep">
              Ghi chú tại {formatLongClock(currentTime)}
            </button>
          )}
        </div>
      ) : (
        <ul className="flex-1 min-h-0 overflow-y-auto pr-1 scrollbar-thin space-y-2">
          {notes.map(note => (
            <li key={note.id} className={`rounded-lg border p-3 ${note.id === activeId ? 'border-pitch bg-pitch-soft/50' : 'border-ink/10'}`}>
              {editing?.id === note.id ? (
                <form className="scroll-mb-4" onSubmit={e => {
                  e.preventDefault();
                  saveEdit();
                }}>
                  <p className="text-xs font-bold text-pitch tabular-nums mb-1.5">{formatLongClock(note.timeSeconds)}</p>
                  <NoteField
                    label={`Nội dung ghi chú lúc ${formatLongClock(note.timeSeconds)}`}
                    value={editing.body}
                    onChange={body => setEditing({ ...editing, body })}
                    onSubmit={saveEdit}
                    onEscape={() => setEditing(null)}
                    dirty={editing.body !== note.body}
                  />
                  <div className="flex items-center justify-end gap-3 mt-2 text-xs font-semibold">
                    <button type="button" onClick={() => setEditing(null)} className="text-ink/70 hover:text-ink">Hủy</button>
                    <button type="submit" disabled={busy || !editing.body.trim()} className="h-7 px-3 rounded-lg bg-pitch text-white hover:bg-pitch-deep disabled:opacity-50">Lưu</button>
                  </div>
                </form>
              ) : (
                <>
                  <button type="button" onClick={() => onPlay(note)} className="w-full text-left group">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-pitch tabular-nums group-hover:text-pitch-deep">
                      <Play className="w-3 h-3" /> {formatLongClock(note.timeSeconds)}
                    </span>
                    <span className="block text-sm text-ink mt-0.5 break-words whitespace-pre-line">{note.body}</span>
                  </button>
                  <div className="flex items-center justify-end gap-3 mt-1.5 text-xs font-semibold">
                    {confirmId === note.id ? (
                      <>
                        <span className="mr-auto text-ink/75">Xóa ghi chú này?</span>
                        <button type="button" disabled={busy} className="text-loss hover:underline"
                          onClick={() => run(async () => {
                            await data.remove(note.id);
                            setConfirmId(null);
                          }, 'Chưa xóa được ghi chú. Hãy thử lại.')}>
                          Xóa
                        </button>
                        {/* In the place of the bin just pressed, so a double click does not delete. */}
                        <button type="button" onClick={() => setConfirmId(null)} className="text-ink/70 hover:text-ink">Giữ lại</button>
                      </>
                    ) : (
                      <>
                        {shareToken && (
                          <button type="button" disabled={busy} onClick={() => copyLink(note)} className="inline-flex items-center gap-1 text-ink/70 hover:text-pitch">
                            {copied === note.id ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                            {copied === note.id ? 'Đã sao chép' : 'Link tới đoạn này'}
                          </button>
                        )}
                        {mayWrite && (
                          <button type="button" aria-label={`Sửa ghi chú lúc ${formatLongClock(note.timeSeconds)}`} className="text-ink/55 hover:text-pitch"
                            onClick={() => {
                              setConfirmId(null);
                              setEditing(note);
                            }}>
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {mayWrite && (
                          <button type="button" onClick={() => setConfirmId(note.id)} aria-label={`Xóa ghi chú lúc ${formatLongClock(note.timeSeconds)}`}
                            className="text-ink/55 hover:text-loss">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
