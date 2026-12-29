import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { YouTubePlayer, youTubeGlobal } from '../../types/youtube';

export interface YouTubePickerHandle {
  /** Seconds the player stands at, or null while it cannot tell. */
  currentTime(): number | null;
  /** Shows the picture at this moment; a video that is not playing stays still. */
  seek(seconds: number): void;
}

const YT_PLAYING = 1;
const YT_PAUSED = 2;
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
  const stillRef = useRef(false);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    currentTime: () => playerRef.current?.getCurrentTime?.() ?? null,
    seek: seconds => {
      window.clearTimeout(seekTimerRef.current);
      seekTimerRef.current = window.setTimeout(() => {
        const player = playerRef.current;
        if (!player?.seekTo) return;
        const state = player.getPlayerState();
        // A player that has not started yet starts on a seek: silence it and pause at the first picture.
        if (state !== YT_PLAYING && state !== YT_PAUSED && !stillRef.current) {
          stillRef.current = true;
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
            if (cancelled || e.data !== YT_PLAYING || !stillRef.current) return;
            stillRef.current = false;
            playerRef.current?.pauseVideo();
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
      stillRef.current = false;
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
