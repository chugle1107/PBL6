import apiClient from './client';

export interface MatchNote {
  id: number;
  /** Seconds of the original video. */
  timeSeconds: number;
  body: string;
  createdAt: string;
}

export interface MyNotes {
  notes: MatchNote[];
  /** Null while the share link is off. */
  shareToken: string | null;
}

export interface SharedNotes {
  authorName: string | null;
  title: string | null;
  playerAName: string;
  playerBName: string;
  matchDate: string | null;
  youtubeVideoId: string | null;
  videoUrl: string | null;
  notes: MatchNote[];
}

export const NOTE_MAX_LENGTH = 500;

export const getMyNotes = async (matchId: string) => (await apiClient.get<MyNotes>(`/matches/${matchId}/notes`)).data;

export const createNote = async (matchId: string, timeSeconds: number, body: string) =>
  (await apiClient.post<MatchNote>(`/matches/${matchId}/notes`, { timeSeconds, body })).data;

export const updateNote = async (matchId: string, noteId: number, body: string) =>
  (await apiClient.put<MatchNote>(`/matches/${matchId}/notes/${noteId}`, { body })).data;

export const deleteNote = async (matchId: string, noteId: number) => {
  await apiClient.delete(`/matches/${matchId}/notes/${noteId}`);
};

export const shareNotes = async (matchId: string) => (await apiClient.post<MyNotes>(`/matches/${matchId}/notes/share`)).data;

export const unshareNotes = async (matchId: string) => {
  await apiClient.delete(`/matches/${matchId}/notes/share`);
};

export const getSharedNotes = async (token: string) =>
  (await apiClient.get<SharedNotes>(`/shared-notes/${encodeURIComponent(token)}`)).data;

/** Opens all the notes, starting at noteId when given. */
export const sharedNotesUrl = (token: string, noteId?: number) =>
  `${window.location.origin}/notes/shared/${token}${noteId != null ? `?note=${noteId}` : ''}`;
