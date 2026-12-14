import { useCallback, useEffect, useState } from 'react';
import { createNote, deleteNote, getMyNotes, shareNotes, unshareNotes, type MatchNote } from '../api/notes';

const byTime = (a: MatchNote, b: MatchNote) => a.timeSeconds - b.timeSeconds || a.id - b.id;

/** The signed-in viewer's notes on a match and their share link. Does nothing while enabled is false (guests). */
export const useMatchNotes = (matchId: string | undefined, enabled: boolean) => {
  const [notes, setNotes] = useState<MatchNote[]>([]);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const reload = useCallback(() => {
    if (!matchId || !enabled) return;
    setLoadFailed(false);
    getMyNotes(matchId)
      .then(data => {
        setNotes(data.notes);
        setShareToken(data.shareToken);
      })
      .catch(() => setLoadFailed(true));
  }, [matchId, enabled]);

  useEffect(reload, [reload]);

  // Each action rejects when the server refuses it; the caller shows why.
  const add = async (timeSeconds: number, body: string) => {
    const note = await createNote(matchId!, timeSeconds, body);
    setNotes(current => [...current, note].sort(byTime));
  };
  const remove = async (noteId: number) => {
    await deleteNote(matchId!, noteId);
    setNotes(current => current.filter(n => n.id !== noteId));
  };
  const share = async () => {
    const token = (await shareNotes(matchId!)).shareToken;
    setShareToken(token);
    return token;
  };
  const unshare = async () => {
    await unshareNotes(matchId!);
    setShareToken(null);
  };

  return { notes, shareToken, loadFailed, reload, add, remove, share, unshare };
};

export type MatchNotes = ReturnType<typeof useMatchNotes>;
