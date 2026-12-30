import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MessageSquare, RotateCcw } from 'lucide-react';
import { errorStatus } from '../api/errors';
import { getSharedNotes, type SharedNotes } from '../api/notes';
import { RallyPreviewPlayer } from '../components/replay/RallyPreviewPlayer';
import { youTubeGlobal } from '../types/youtube';
import { formatLongClock } from '../utils/clock';
import { formatDate } from '../utils/playerProfile';

/** Each note plays from a little before it, so the athlete sees what led to it. */
const LEAD_S = 5;
const TAIL_S = 10;

/** What an athlete sees from a coach's link: the notes and the few seconds of video around each. No account needed. */
export const SharedNotesPage: React.FC = () => {
  const { token = '' } = useParams();
  const [searchParams] = useSearchParams();
  const wantedId = Number(searchParams.get('note'));
  const [data, setData] = useState<SharedNotes | null>(null);
  const [error, setError] = useState<'GONE' | 'FAILED' | null>(null);
  const [index, setIndex] = useState(0);
  const [playToken, setPlayToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    getSharedNotes(token)
      .then(result => {
        if (cancelled) return;
        if (result.youtubeVideoId && !youTubeGlobal().YT && !document.getElementById('youtube-iframe-api')) {
          const tag = document.createElement('script');
          tag.id = 'youtube-iframe-api';
          tag.src = 'https://www.youtube.com/iframe_api';
          document.body.appendChild(tag);
        }
        setIndex(Math.max(0, result.notes.findIndex(n => n.id === wantedId)));
        setData(result);
      })
      .catch(err => !cancelled && setError(errorStatus(err) === 404 ? 'GONE' : 'FAILED'));
    return () => {
      cancelled = true;
    };
  }, [token, wantedId]);

  if (error) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center font-vn">
        <h1 className="text-xl font-bold text-ink">{error === 'GONE' ? 'Link này không còn dùng được' : 'Không tải được ghi chú'}</h1>
        <p className="text-sm text-ink/70 mt-2">
          {error === 'GONE' ? 'Huấn luyện viên đã tắt link hoặc trận đấu không còn xem được. Hãy xin lại link mới.' : 'Kiểm tra kết nối rồi tải lại trang.'}
        </p>
      </div>
    );
  }
  if (!data) return <div className="max-w-6xl mx-auto h-96 rounded-xl bg-sheet border border-ink/10 animate-pulse" aria-busy="true" aria-label="Đang tải ghi chú" />;

  const note = data.notes[index];
  const show = (i: number) => {
    setIndex(i);
    setPlayToken(t => t + 1);
  };

  return (
    <div className="max-w-6xl mx-auto py-6 px-4 font-vn space-y-5">
      <header>
        <p className="text-sm text-ink/70">Ghi chú của {data.authorName || 'huấn luyện viên'}</p>
        <h1 className="text-2xl font-bold text-ink mt-0.5">{data.playerAName} gặp {data.playerBName}</h1>
        <p className="text-sm text-ink/70 mt-0.5">
          {[data.title, data.matchDate && formatDate(data.matchDate), `${data.notes.length} ghi chú`].filter(Boolean).join(' · ')}
        </p>
      </header>

      {!note ? (
        <p className="rounded-xl bg-sheet border border-ink/10 py-16 text-center text-sm text-ink/70">Chưa có ghi chú nào trong link này.</p>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 rounded-xl bg-sheet border border-ink/10 p-4">
            <RallyPreviewPlayer
              videoUrl={data.videoUrl ?? undefined}
              youtubeVideoId={data.youtubeVideoId ?? undefined}
              clip={{ start: Math.max(0, note.timeSeconds - LEAD_S), end: note.timeSeconds + TAIL_S }}
              playToken={playToken}
              autoPlay={playToken > 0}
            />
            <div className="flex items-start gap-3 mt-4" aria-live="polite">
              <MessageSquare className="w-5 h-5 text-pitch shrink-0 mt-1" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-pitch tabular-nums">{formatLongClock(note.timeSeconds)}</p>
                <p className="text-lg font-semibold text-ink leading-snug break-words whitespace-pre-line">{note.body}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button type="button" onClick={() => show(index)}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep">
                <RotateCcw className="w-4 h-4" /> {playToken === 0 ? 'Xem đoạn này' : 'Xem lại đoạn này'}
              </button>
              <button type="button" disabled={index === 0} onClick={() => show(index - 1)}
                className="inline-flex items-center gap-1 h-10 px-3 rounded-lg border border-ink/15 text-sm font-semibold text-ink disabled:opacity-40 hover:border-pitch">
                <ChevronLeft className="w-4 h-4" /> Trước
              </button>
              <button type="button" disabled={index === data.notes.length - 1} onClick={() => show(index + 1)}
                className="inline-flex items-center gap-1 h-10 px-3 rounded-lg border border-ink/15 text-sm font-semibold text-ink disabled:opacity-40 hover:border-pitch">
                Tiếp <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ol className="lg:col-span-4 space-y-2" aria-label="Các ghi chú">
            {data.notes.map((n, i) => (
              <li key={n.id}>
                <button type="button" onClick={() => show(i)} aria-current={i === index}
                  className={`w-full text-left rounded-lg border p-3 transition-colors ${
                    i === index ? 'border-pitch bg-pitch-soft/60' : 'border-ink/10 bg-sheet hover:border-ink/30'
                  }`}>
                  <span className="text-xs font-bold text-pitch tabular-nums">{formatLongClock(n.timeSeconds)}</span>
                  <span className="block text-sm text-ink mt-0.5 break-words whitespace-pre-line">{n.body}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};
