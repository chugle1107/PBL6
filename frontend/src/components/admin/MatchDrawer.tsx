import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ExternalLink, Film, Loader2, Play, RotateCcw, Trash2, Youtube } from 'lucide-react';
import { getMatchActivity } from '../../api/admin';
import { getMatchVideo } from '../../api/matches';
import type { MatchActivity } from '../../types/admin';
import type { Match, MatchVideo } from '../../types/match';
import { estimatedNote } from '../../utils/matchLabels';
import { AuditFeed } from './AuditFeed';
import { AiStatusBadge, Drawer, DrawerSection, FigureRow, LoadError, MatchStatusBadge, TextAction } from './adminUi';
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatSpan,
  loadErrorText,
  numberFormat,
  secondsBetween,
  timeAgo,
} from './adminFormat';

/** The upper player wears the blue of the court diagrams, the lower one orange, as on the replay page. */
export const playerColors = (m: Match) => (m.upperPlayer === 'PLAYER_B' ? { a: 'bg-pb', b: 'bg-pa' } : { a: 'bg-pa', b: 'bg-pb' });

export const matchThumbnail = (m: Match) =>
  m.thumbnailUrl || (m.youtubeVideoId ? `https://img.youtube.com/vi/${m.youtubeVideoId}/mqdefault.jpg` : null);

/** Where the match sits in the loaded list, so the admin can step through it without closing the drawer. */
export interface DrawerNav {
  position: number;
  total: number;
  onPrev?: () => void;
  onNext?: () => void;
  /** Publishes this match and opens the next one; absent when there is no next one. */
  onPublishNext?: (m: Match) => void;
}

interface MatchDrawerProps {
  match: Match;
  busy: boolean;
  onClose: () => void;
  /** Absent when the admin's role does not allow it; the button is then left out. */
  onPublish?: (m: Match) => void;
  onUnpublish?: (m: Match) => void;
  onDelete?: (m: Match) => void;
  onRestore?: (m: Match) => void;
  nav?: DrawerNav;
}

/** Keys typed into a field, or into the video player (arrows seek there), are not for the drawer. */
const typingIn = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'VIDEO'].includes(el.tagName)));
};

/** Everything about one match the admin needs before publishing, hiding or deleting it. */
export const MatchDrawer: React.FC<MatchDrawerProps> = ({ match: m, busy, onClose, onPublish, onUnpublish, onDelete, onRestore, nav }) => {
  const [activity, setActivity] = useState<MatchActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The video is fetched only when the admin presses play: a signed link or an embed per row would be wasted. */
  const [video, setVideo] = useState<MatchVideo | 'loading' | 'missing' | null>(null);

  useEffect(() => setVideo(null), [m.id]);

  const play = async () => {
    setVideo('loading');
    try {
      setVideo(await getMatchVideo(m.id));
    } catch {
      setVideo('missing');
    }
  };

  // ← and → step through the list, as long as no field or dialog has the keys.
  const navRef = useRef(nav);
  navRef.current = nav;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || typingIn(event.target) || document.getElementById('confirm-title'))
        return;
      if (event.key === 'ArrowLeft') navRef.current?.onPrev?.();
      else if (event.key === 'ArrowRight') navRef.current?.onNext?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const load = async () => {
    try {
      setActivity(await getMatchActivity(m.id));
      setError(null);
    } catch (err) {
      setError(loadErrorText(err, 'lịch sử của trận'));
    }
  };

  // The status changes when an action succeeds; reload so the new admin line shows.
  useEffect(() => {
    load();
  }, [m.id, m.status, m.deletedAt]);

  const deleted = Boolean(m.deletedAt);
  const published = m.status === 'PUBLISHED';
  const colors = playerColors(m);
  const thumb = matchThumbnail(m);
  const games = m.result?.games ?? [];
  const viewTo = published ? `/public-matches/${m.id}/replay` : `/matches/${m.id}`;

  const footer = deleted ? (
    onRestore && (
      <TextAction primary busy={busy} onClick={() => onRestore(m)}>
        {!busy && <RotateCcw className="w-3.5 h-3.5" aria-hidden />}
        Khôi phục trận
      </TextAction>
    )
  ) : (
    <>
      {onDelete && (
        <button
          type="button"
          onClick={() => onDelete(m)}
          disabled={busy}
          className="mr-auto inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-sm font-medium text-ink/65 hover:text-loss hover:bg-loss/10 disabled:opacity-50"
        >
          <Trash2 className="w-4 h-4" aria-hidden />
          Chuyển vào thùng rác
        </button>
      )}
      <Link
        to={viewTo}
        target="_blank"
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-ink/15 bg-sheet text-sm font-medium text-ink hover:border-pitch hover:text-pitch-deep"
      >
        <ExternalLink className="w-3.5 h-3.5" aria-hidden />
        Mở trận
      </Link>
      {published && onUnpublish && (
        <TextAction busy={busy} onClick={() => onUnpublish(m)}>
          Gỡ công khai
        </TextAction>
      )}
      {m.status === 'ANALYZED' && onPublish && (
        <TextAction
          primary={!nav?.onPublishNext}
          busy={busy}
          disabled={!m.totalRallies}
          onClick={() => onPublish(m)}
          title={m.totalRallies ? undefined : 'AI không tìm thấy pha cầu nào'}
        >
          Công khai
        </TextAction>
      )}
      {m.status === 'ANALYZED' && nav?.onPublishNext && (
        <TextAction primary busy={busy} disabled={!m.totalRallies} onClick={() => nav.onPublishNext?.(m)}>
          Công khai và sang trận kế
          <ChevronRight className="w-3.5 h-3.5" aria-hidden />
        </TextAction>
      )}
    </>
  );

  const stepClass =
    'inline-flex items-center justify-center w-9 h-9 rounded-md text-ink/60 hover:text-ink hover:bg-ink/[0.06] disabled:opacity-30 disabled:hover:bg-transparent';
  const headerActions = nav && (
    <div className="shrink-0 flex items-center gap-0.5" title="Phím ← và → cũng chuyển trận">
      <span className="mr-1 text-xs text-ink/55 tabular-nums whitespace-nowrap">
        {nav.position}/{nav.total}
      </span>
      <button type="button" onClick={nav.onPrev} disabled={!nav.onPrev} aria-label="Trận trước" className={stepClass}>
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button type="button" onClick={nav.onNext} disabled={!nav.onNext} aria-label="Trận sau" className={stepClass}>
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );

  const canPlay = !deleted && m.status !== 'DRAFT';
  const youtubeSrc = (v: MatchVideo) => {
    const query = new URLSearchParams({ autoplay: '1', rel: '0' });
    if (v.segmentStartSeconds) query.set('start', String(Math.floor(v.segmentStartSeconds)));
    if (v.segmentEndSeconds) query.set('end', String(Math.ceil(v.segmentEndSeconds)));
    return `https://www.youtube-nocookie.com/embed/${v.youtubeVideoId}?${query}`;
  };

  return (
    <Drawer
      labelledBy="admin-match-drawer"
      onClose={onClose}
      title={`${m.playerAName} gặp ${m.playerBName}`}
      subtitle={
        <>
          Trận ngày {formatDate(m.matchDate)}, tạo bởi{' '}
          <span title={m.ownerEmail}>{m.ownerName || m.ownerEmail || `người dùng #${m.ownerId}`}</span>
        </>
      }
      headerActions={headerActions}
      footer={footer}
    >
      <div className="rounded-lg overflow-hidden bg-ink">
        <div className="relative aspect-video">
          {video && typeof video === 'object' ? (
            video.youtubeVideoId ? (
              <iframe
                src={youtubeSrc(video)}
                title={`Video trận ${m.playerAName} gặp ${m.playerBName}`}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="w-full h-full"
              />
            ) : (
              <video src={video.videoUrl} controls autoPlay preload="metadata" className="w-full h-full bg-black" />
            )
          ) : (
            <>
              {thumb ? (
                <img src={thumb} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white/40">
                  <Film className="w-10 h-10" aria-hidden />
                </div>
              )}
              {canPlay && video !== 'missing' && (
                <button
                  type="button"
                  onClick={play}
                  disabled={video === 'loading'}
                  aria-label="Xem video ngay trong khung này"
                  className="group absolute inset-0 flex items-center justify-center focus-visible:outline-none"
                >
                  <span className="inline-flex items-center gap-2 h-11 pl-4 pr-5 rounded-full bg-ink/80 text-white text-sm font-medium shadow-lg transition-colors group-hover:bg-pitch group-focus-visible:ring-2 group-focus-visible:ring-white">
                    {video === 'loading' ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <Play className="w-4 h-4 fill-current" aria-hidden />
                    )}
                    Xem video
                  </span>
                </button>
              )}
              {video === 'missing' && (
                <p className="absolute inset-x-3 bottom-3 rounded bg-ink/85 px-3 py-2 text-sm text-white">
                  Không mở được video của trận này.
                </p>
              )}
              <div className="absolute left-3 top-3 rounded bg-sheet">
                <MatchStatusBadge status={m.status} deletedAt={m.deletedAt} analysisStatus={m.analysisStatus} />
              </div>
              {m.youtubeVideoId && (
                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded bg-ink/80 px-2 py-0.5 text-xs text-white">
                  <Youtube className="w-3.5 h-3.5" aria-hidden /> YouTube
                </span>
              )}
            </>
          )}
        </div>
        {/* The players on an ink band under the picture (broadcast frames carry their own graphics), with the games seen in the video. */}
        <div className="px-4 py-2.5 text-white">
          {[
            {
              name: m.playerAName,
              bar: colors.a,
              scores: games.map((g) => g.scoreA),
              won: m.result?.winner === 'PLAYER_A',
            },
            {
              name: m.playerBName,
              bar: colors.b,
              scores: games.map((g) => g.scoreB),
              won: m.result?.winner === 'PLAYER_B',
            },
          ].map((p) => (
            <div key={p.name} className="flex items-center gap-2.5 h-7">
              <span className={`w-1 h-5 rounded-sm ${p.bar}`} aria-hidden />
              <span className={`flex-1 truncate ${p.won ? 'font-semibold' : 'text-white/85'}`}>{p.name}</span>
              {p.scores.map((s, i) => (
                <span key={i} className="font-score text-xl w-7 text-right">
                  {s}
                </span>
              ))}
            </div>
          ))}
          {estimatedNote(m) && <p className="pt-1 text-xs text-white/70">{estimatedNote(m)}</p>}
        </div>
      </div>

      <FigureRow
        items={[
          {
            label: 'Pha cầu',
            value: m.totalRallies ? numberFormat.format(m.totalRallies) : '–',
          },
          {
            label: 'Cú đánh',
            value: m.totalStrokes ? numberFormat.format(m.totalStrokes) : '–',
          },
          {
            label: 'Độ dài video',
            value: m.durationSeconds ? formatDuration(m.durationSeconds) : '–',
          },
        ]}
      />

      {m.title && m.title !== `${m.playerAName} gặp ${m.playerBName}` && (
        <DrawerSection title="Tiêu đề">
          <p className="text-sm text-ink/80">{m.title}</p>
          {m.description && <p className="mt-1 text-sm text-ink/65 whitespace-pre-line">{m.description}</p>}
        </DrawerSection>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      <DrawerSection title="Các lần phân tích AI" aside={activity ? `${activity.analyses.length} lần` : undefined}>
        {!activity ? (
          <div className="h-16 rounded-lg bg-ink/[0.05] animate-pulse" aria-busy="true" />
        ) : activity.analyses.length === 0 ? (
          <p className="text-sm text-ink/65">Chưa phân tích lần nào.</p>
        ) : (
          <ul className="rounded-lg border border-ink/10 bg-sheet divide-y divide-ink/5">
            {activity.analyses.map((a) => {
              const took = secondsBetween(a.startedAt, a.completedAt);
              return (
                <li key={a.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-ink tabular-nums">Phiên #{a.id}</span>
                    {a.isCurrent && <span className="text-xs text-pitch-deep font-medium">đang dùng</span>}
                    <span className="ml-auto">
                      <AiStatusBadge status={a.status} />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink/60" title={formatDateTime(a.createdAt)}>
                    Gửi {timeAgo(a.createdAt)}
                    {took ? `, chạy ${formatSpan(took)}` : ''}
                  </p>
                  {a.errorMessage && a.status !== 'COMPLETED' && <p className="mt-1 text-xs text-loss break-words">{a.errorMessage}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </DrawerSection>

      <DrawerSection title="Lịch sử quản trị">
        {!activity ? null : activity.adminHistory.length === 0 ? (
          <p className="text-sm text-ink/65">Chưa có quản trị viên nào thao tác trên trận này.</p>
        ) : (
          <div className="rounded-lg border border-ink/10 bg-sheet p-4">
            <AuditFeed entries={activity.adminHistory} linkTargets={false} />
          </div>
        )}
      </DrawerSection>
    </Drawer>
  );
};
