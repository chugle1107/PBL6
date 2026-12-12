import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight } from 'lucide-react';

/** 1 watch the match, 2 find why points are lost, 3 the player's profile, 4 the game plan. */
export type FlowStep = 1 | 2 | 3 | 4;

const STEPS: Array<{ step: FlowStep; label: string }> = [
  { step: 1, label: 'Xem trận' },
  { step: 2, label: 'Tìm điểm yếu' },
  { step: 3, label: 'Hồ sơ VĐV' },
  { step: 4, label: 'Kế hoạch đấu' },
];

/** A next step is either another page (to) or something on this page (onClick). */
export interface FlowAction {
  label: string;
  to?: string;
  onClick?: () => void;
}

interface AnalysisFlowProps {
  current: FlowStep;
  /** Pages of the other steps, when this page knows which match or player they are about. */
  links?: Partial<Record<FlowStep, string>>;
  next?: FlowAction[];
}

const actionClass =
  'inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/50';

/** Where the reader is in the analysis, and the button that takes them one step further. */
export const AnalysisFlow: React.FC<AnalysisFlowProps> = ({ current, links = {}, next = [] }) => (
  <nav
    aria-label="Các bước phân tích"
    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg bg-sheet border border-ink/10 px-3 py-2 font-vn print:hidden"
  >
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
      {STEPS.map(({ step, label }) => {
        const active = step === current;
        const to = links[step];
        const content = (
          <>
            <span
              className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-bold tabular-nums ${
                active ? 'bg-pitch text-white' : step < current ? 'bg-pitch-soft text-pitch-deep' : 'bg-ink/[0.06] text-ink/65'
              }`}
            >
              {step}
            </span>
            {label}
          </>
        );
        return (
          <li key={step} className="flex items-center gap-1">
            {step > 1 && <ChevronRight className="w-4 h-4 text-ink/30" aria-hidden />}
            {to && !active ? (
              <Link to={to} className="inline-flex items-center gap-1.5 rounded px-1 text-ink/70 hover:text-pitch-deep hover:underline underline-offset-4">
                {content}
              </Link>
            ) : (
              <span
                aria-current={active ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 px-1 ${active ? 'font-semibold text-ink' : 'text-ink/65'}`}
              >
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ol>
    {next.length > 0 && (
      <div className="flex flex-wrap gap-2">
        {next.map(action =>
          action.to ? (
            <Link key={action.label} to={action.to} className={actionClass}>
              {action.label} <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          ) : (
            <button key={action.label} type="button" onClick={action.onClick} className={actionClass}>
              {action.label} <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          ),
        )}
      </div>
    )}
  </nav>
);
