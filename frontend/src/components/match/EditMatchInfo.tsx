import React, { useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { updateMatch } from '../../api/matches';
import { errorMessage } from '../../api/errors';
import { toast } from '../ui/toastBus';
import type { Match } from '../../types/match';
import { todayInput } from '../../utils/clock';

const inputClass =
  'w-full h-10 px-3 rounded-md border border-ink/15 bg-sheet text-sm text-ink placeholder:text-ink/35 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20';

/**
 * Fixes a typo in a player's name, the title, date or note after the match was created. Names are by player
 * (A/B), not by side: swapping sides stays the separate "Đổi sân" action, which re-scores the analysis.
 */
export const EditMatchInfo: React.FC<{ match: Match; onSaved: (match: Match) => void }> = ({ match, onSaved }) => {
  const [open, setOpen] = useState(false);
  const [playerAName, setPlayerAName] = useState(match.playerAName);
  const [playerBName, setPlayerBName] = useState(match.playerBName);
  const [title, setTitle] = useState(match.title ?? '');
  const [matchDate, setMatchDate] = useState(match.matchDate ?? '');
  const [description, setDescription] = useState(match.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    setPlayerAName(match.playerAName);
    setPlayerBName(match.playerBName);
    setTitle(match.title ?? '');
    setMatchDate(match.matchDate ?? '');
    setDescription(match.description ?? '');
    setError(null);
    setOpen(true);
  };

  /** A title made from the old names ("A gặp B", as the create page writes it) follows a rename; one typed by hand stays. */
  const retitled = (a: string, b: string) => {
    const typed = title.trim();
    if (typed === `${match.playerAName} gặp ${match.playerBName}`) return `${a} gặp ${b}`;
    if (typed === `${match.playerBName} gặp ${match.playerAName}`) return `${b} gặp ${a}`;
    return typed;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = playerAName.trim();
    const b = playerBName.trim();
    if (!a || !b) return setError('Hãy nhập tên cả hai vận động viên.');
    if (a.toLowerCase() === b.toLowerCase()) return setError('Hai vận động viên đang trùng tên.');
    setSaving(true);
    setError(null);
    try {
      const saved = await updateMatch(match.id, {
        playerAName: a,
        playerBName: b,
        title: retitled(a, b) || null,
        matchDate: matchDate || match.matchDate,
        description: description.trim() || null,
      });
      onSaved(saved);
      setOpen(false);
      toast.success('Đã lưu thông tin trận.');
    } catch (err) {
      setError(errorMessage(err, 'Chưa lưu được. Hãy thử lại.'));
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={start}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/70 hover:text-pitch-deep"
      >
        <Pencil className="w-3.5 h-3.5" aria-hidden />
        Sửa thông tin
      </button>
    );
  }

  return (
    <form onSubmit={save} noValidate className="rounded-lg bg-sheet border border-ink/10 p-4 space-y-3" aria-label="Sửa thông tin trận">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">Sửa thông tin trận</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Đóng" className="p-1 rounded text-ink/55 hover:text-ink">
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-sm text-ink/80">
          <span>Vận động viên 1</span>
          <input className={inputClass} value={playerAName} onChange={e => setPlayerAName(e.target.value)} maxLength={100} />
        </label>
        <label className="space-y-1 text-sm text-ink/80">
          <span>Vận động viên 2</span>
          <input className={inputClass} value={playerBName} onChange={e => setPlayerBName(e.target.value)} maxLength={100} />
        </label>
        <label className="space-y-1 text-sm text-ink/80">
          <span>Tên trận <span className="text-ink/50">(không bắt buộc)</span></span>
          <input className={inputClass} value={title} onChange={e => setTitle(e.target.value)} maxLength={200} />
        </label>
        <label className="space-y-1 text-sm text-ink/80">
          <span>Ngày thi đấu</span>
          <input type="date" max={todayInput()} className={inputClass} value={matchDate?.slice(0, 10)} onChange={e => setMatchDate(e.target.value)} />
        </label>
      </div>
      <label className="block space-y-1 text-sm text-ink/80">
        <span>Ghi chú <span className="text-ink/50">(không bắt buộc)</span></span>
        <textarea
          className={`${inputClass} h-20 py-2`}
          value={description}
          onChange={e => setDescription(e.target.value)}
          maxLength={1000}
        />
      </label>
      {error && <p className="text-sm text-loss" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-9 px-4 rounded-md text-sm text-ink/70 hover:text-ink">
          Hủy
        </button>
        <button type="submit" disabled={saving} className="h-9 px-4 rounded-md bg-pitch hover:bg-pitch-deep text-sm font-semibold text-white disabled:opacity-60">
          {saving ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </form>
  );
};
