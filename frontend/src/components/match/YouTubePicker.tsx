import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { YouTubePlayer, youTubeGlobal } from '../../types/youtube';

export interface YouTubePickerHandle {
  /** Seconds the player stands at, or null while it cannot tell. */
  currentTime(): number | null;
  /** Length of the video in seconds, or null while it is not known. */
  duration(): number | null;
}

/** Plays a YouTube link before it is saved, so the coach can find the part to analyse. */
export const YouTubePicker = forwardRef<YouTubePickerHandle, {
  videoId: string;
  startSeconds: number;
  onReady: (ready: boolean) => void;
}>(({ videoId, startSeconds, onReady }, ref) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    currentTime: () => playerRef.current?.getCurrentTime?.() ?? null,
    duration: () => playerRef.current?.getDuration?.() || null,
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
          onReady: () => !cancelled && onReady(true),
          onError: () => {
            if (cancelled) return;
            setFailed(true);
            onReady(false);
          },
        },
      });
    };
    create();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      onReady(false);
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
