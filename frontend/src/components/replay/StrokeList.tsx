import React from 'react';
import { Play, AlertTriangle, ChevronRight } from 'lucide-react';
import { strokeLabel, LOW_CONFIDENCE } from '../../utils/strokeLabels';
import { strokeSideLabel } from '../../utils/strokeSide';
import { formatLongClock } from '../../utils/clock';
import type { AiEventData } from '../../types/replay';

interface StrokeListProps {
  filteredEvents: AiEventData[];
  selectedEvent: AiEventData | null;
  handleSeekToEvent: (event: AiEventData) => void;
  /** Follows the stroke being played; the page scrolls this container. */
  strokesContainerRef: React.RefObject<HTMLDivElement>;
  autoScrollStrokes: boolean;
  onToggleAutoScroll: () => void;
  hitByStartingUpper: (event: AiEventData) => boolean;
  upperName: string;
  lowerName: string;
}

/** Every recognised stroke in order; clicking one seeks the video to it. */
export const StrokeList: React.FC<StrokeListProps> = ({
  filteredEvents,
  selectedEvent,
  handleSeekToEvent,
  strokesContainerRef,
  autoScrollStrokes,
  onToggleAutoScroll,
  hitByStartingUpper,
  upperName,
  lowerName,
}) => (
    <>
      {/* Thanh tiện ích Tự động cuộn theo video */}
      <div className="flex items-center justify-between pb-2 px-1 text-xs text-ink/70">
        <span className="text-[11px] text-ink/70">
          {filteredEvents.length} cú đánh đã nhận diện
        </span>
        <button
          type="button"
          onClick={onToggleAutoScroll}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all ${
            autoScrollStrokes
              ? 'bg-pitch-soft text-pitch-deep border border-pitch/30'
              : 'bg-ink/[0.04] text-ink/65 hover:text-ink/70 border border-ink/10'
          }`}
          title={autoScrollStrokes ? 'Đang tự động cuộn danh sách theo cú đánh đang phát' : 'Nhấp để bật tự động cuộn'}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${autoScrollStrokes ? 'bg-pitch animate-ping' : 'bg-ink/15'}`} />
          <span>{autoScrollStrokes ? 'Tự cuộn: BẬT' : 'Tự cuộn: TẮT'}</span>
        </button>
      </div>

      {/* List cuộn dọc các cú đánh */}
      <div 
        ref={strokesContainerRef}
        className="flex-1 overflow-y-auto bg-white scrollbar-thin"
      >
        {filteredEvents.map((evt) => {
          const isActive = selectedEvent?.id === evt.id;
          const isLowConf = evt.confidence < LOW_CONFIDENCE;
          const side = strokeSideLabel(evt.strokeSide);
          const upper = hitByStartingUpper(evt);

          return (
            <button
              type="button"
              key={evt.id}
              id={`stroke-item-${evt.id}`}
              onClick={() => handleSeekToEvent(evt)}
              aria-current={isActive ? 'true' : undefined}
              className={`relative flex w-full items-center gap-2 px-2 py-3.5 text-left transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-gray-200 focus-visible:outline-offset-[-2px] ${
                isActive
                  ? 'bg-[#e7f2ed] shadow-[inset_4px_0_0_#176735]'
                  : 'hover:bg-gray-50'
              }`}
            >
              <span className="flex w-12 shrink-0 justify-center text-base font-bold tabular-nums text-[#596067]">
                {isActive ? (
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-[#126332] text-white">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                ) : (
                  `#${evt.eventOrder}`
                )}
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={`text-base font-bold ${isActive ? 'text-[#126332]' : 'text-[#23272b]'}`}>
                    {strokeLabel(evt.stroke)}
                  </span>
                  {side && (
                    <span className="border-l border-gray-400 pl-2 text-sm font-medium leading-none text-[#606164]">
                      {side}
                    </span>
                  )}
                  {isLowConf && (
                    <span
                      title="AI không chắc chắn về cú này"
                      className="ml-auto flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-amber-700"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Xem lại
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 text-sm text-[#606164]">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${upper ? 'bg-[#16468a]' : 'bg-[#ad5c0a]'}`} />
                  <span className="truncate">{upper ? upperName : lowerName}</span>
                  <span>·</span>
                  <span className="shrink-0 tabular-nums">{formatLongClock(evt.timeSeconds)}</span>
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-[#676c71]" />
            </button>
          );
        })}
      </div>
    </>
);
