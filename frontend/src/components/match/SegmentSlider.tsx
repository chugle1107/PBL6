import React from 'react';
import { formatLongClock } from '../../utils/clock';

/** Only the two handles take the pointer: the inputs lie on top of each other over one track. */
const HANDLE =
  'pointer-events-none absolute inset-0 w-full h-full appearance-none bg-transparent focus:outline-none ' +
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 ' +
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-sheet [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-pitch ' +
  '[&::-webkit-slider-thumb]:shadow [&::-webkit-slider-thumb]:cursor-grab focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-pitch/30 ' +
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-full ' +
  '[&::-moz-range-thumb]:bg-sheet [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-pitch [&::-moz-range-thumb]:cursor-grab';

/** Two handles over the length of the video. They stop minSeconds apart, so no wrong range can be dragged. */
export const SegmentSlider: React.FC<{
  duration: number;
  start: number;
  end: number;
  minSeconds: number;
  onStart: (seconds: number) => void;
  onEnd: (seconds: number) => void;
}> = ({ duration, start, end, minSeconds, onStart, onEnd }) => {
  // The centre of a 20 px handle runs from 10 px to 10 px before the end of the track.
  const at = (seconds: number) => `calc(10px + (100% - 20px) * ${seconds / duration})`;
  return (
    <div className="relative h-6">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink/15" />
      <div
        className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-pitch"
        style={{ left: at(start), width: `calc((100% - 20px) * ${Math.max(0, end - start) / duration})` }}
      />
      <input
        type="range"
        aria-label="Bắt đầu đoạn phân tích"
        aria-valuetext={formatLongClock(start)}
        min={0}
        max={duration}
        step={1}
        value={start}
        onChange={e => onStart(Math.max(0, Math.min(Number(e.target.value), end - minSeconds)))}
        // Near the end of the video both handles can meet: keep the one that still has room to move on top.
        className={`${HANDLE} ${start > duration / 2 ? 'z-10' : ''}`}
      />
      <input
        type="range"
        aria-label="Kết thúc đoạn phân tích"
        aria-valuetext={formatLongClock(end)}
        min={0}
        max={duration}
        step={1}
        value={end}
        onChange={e => onEnd(Math.min(duration, Math.max(Number(e.target.value), start + minSeconds)))}
        className={HANDLE}
      />
    </div>
  );
};
