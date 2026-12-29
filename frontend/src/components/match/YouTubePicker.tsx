import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { YouTubePlayer, youTubeGlobal } from '../../types/youtube';

export interface YouTubePickerHandle {
  /** Seconds the player stands at, or null while it cannot tell. */
  currentTime(): number | null;
  /** Shows the picture at this moment; a video that is not playing stays still. */
  seek(seconds: number): void;
}

const YT_PLAYING = 1;
/** Unstarted, ended and cued: a player in these states starts playing on a seek. */
const YT_NOT_STARTED = [-1, 0, 5];
/** Dragging a handle moves many times a second; the player follows once it rests this long. */
const SEEK_DELAY_MS = 150;

/** Plays a YouTube link before it is saved, so the coach can find the part to analyse. */
export const YouTubePicker = forwardRef<YouTubePickerHandle, {
  videoId: string;
  startSeconds: number;
  /** The length in seconds once the player knows it, null while it cannot be used. */
  onDuration: (seconds: number | null) => void;
}>(({ videoId, startSeconds, onDuration }, ref) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const seekTimerRef = useRef<number>();
  /** Set while a player that had not started is starting only to show a picture: where it should end up. */
  const stillAtRef = useRef<number | null>(null);
  /** The last seek, and the time the player reported before it. */
  const soughtRef = useRef<{ to: number; before: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    currentTime: () => {
      const reported = playerRef.current?.getCurrentTime?.() ?? null;
      // A paused player keeps reporting the time from before a seek.
      return soughtRef.current && soughtRef.current.before === reported ? soughtRef.current.to : reported;
    },
    seek: seconds => {
      window.clearTimeout(seekTimerRef.current);
      seekTimerRef.current = window.setTimeout(() => {
        const player = playerRef.current;
        if (!player?.seekTo) return;
        soughtRef.current = { to: seconds, before: player.getCurrentTime() };
        // A second seek before the first picture leaves the player loading for good: only note the new place.
        if (stillAtRef.current != null) {
          stillAtRef.current = seconds;
          return;
        }
        if (YT_NOT_STARTED.includes(player.getPlayerState())) {
          stillAtRef.current = seconds;
          player.mute();
        }
        player.seekTo(seconds, true);
      }, SEEK_DELAY_MS);
    },
  }), []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    setFailed(false);
    if (!youTubeGlobal().YT && !document.getElementById('youtube-iframe-api')) {
      const tag = document.createElement('script');
      tag.id = 'youtube-iframe-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(tag);
    }
    // The length can arrive a little after the player is ready.
    const reportDuration = () => {
      if (cancelled) return;
      const seconds = playerRef.current?.getDuration?.();
      if (seconds) onDuration(Math.floor(seconds));
      else timer = window.setTimeout(reportDuration, 200);
    };
    const create = () => {
      const YT = youTubeGlobal().YT;
      if (!YT?.Player || !hostRef.current) {
        timer = window.setTimeout(create, 100);
        return;
      }
      const target = document.createElement('div');
      hostRef.current.appendChild(target);
      playerRef.current = new YT.Player(target, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, playsinline: 1, start: Math.floor(startSeconds), origin: window.location.origin },
        events: {
          onReady: reportDuration,
          onStateChange: (e: { data: number }) => {
            if (cancelled || e.data !== YT_PLAYING || stillAtRef.current == null) return;
            const at = stillAtRef.current;
            stillAtRef.current = null;
            playerRef.current?.pauseVideo();
            playerRef.current?.seekTo(at, true);
            playerRef.current?.unMute();
          },
          onError: () => {
            if (cancelled) return;
            setFailed(true);
            window.clearTimeout(timer);
            onDuration(null);
          },
        },
      });
    };
    create();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(seekTimerRef.current);
      stillAtRef.current = null;
      soughtRef.current = null;
      onDuration(null);
      try {
        playerRef.current?.destroy();
      } catch {
        // Already gone with the page.
      }
      playerRef.current = null;
    };
  }, [videoId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={hostRef} className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full" />
      {failed && (
        <p role="alert" className="absolute inset-0 flex items-center justify-center bg-ink px-6 text-center text-sm text-white/80">
          Không phát được video này ở đây. Video có thể đã bị xóa, để riêng tư hoặc bị chủ kênh chặn phát ngoài YouTube.
        </p>
      )}
    </>
  );
});
YouTubePicker.displayName = 'YouTubePicker';
