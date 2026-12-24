import React from 'react';
import { Link } from 'react-router-dom';
import type { AuditEntry } from '../../types/admin';
import { AUDIT_ACTION, formatDateTime, formatTime, shortName, timeAgo } from './adminFormat';

const DOT: Record<string, string> = {
  pitch: 'bg-pitch',
  loss: 'bg-loss',
  neutral: 'bg-ink/35',
  info: 'bg-pa',
  progress: 'bg-pb',
};

/** Where a log line leads: the drawer of the match or account, or the list the thing lives in. */
export const auditTargetLink = (e: AuditEntry): string | null => {
  if (e.targetType === 'ROLE') return '/admin/roles';
  if (e.targetId === null) return null;
  switch (e.targetType) {
    case 'MATCH':
      return `/admin/matches?open=${e.targetId}`;
    case 'USER':
      return `/admin/users?open=${e.targetId}`;
    case 'ANALYSIS':
      return '/admin/ai-monitor';
    case 'REPORT':
      return '/admin/content';
    case 'HIGHLIGHT':
      return '/admin/content?view=highlights';
    default:
      return null;
  }
};

/**
 * Lines of the admin log, each a sentence: who did what to which thing, when, and the reason they gave.
 * compact hides the admin's name, for a drawer that is already about one thing. underDay: the day is already
 * the heading above, so older lines show the time.
 */
export const AuditFeed: React.FC<{ entries: AuditEntry[]; compact?: boolean; linkTargets?: boolean; underDay?: boolean }> = ({
  entries,
  compact,
  linkTargets = true,
  underDay,
}) => (
  <ol className="relative">
    {entries.map((e, i) => {
      const a = AUDIT_ACTION[e.action] ?? { verb: e.action.toLowerCase(), tone: 'neutral' as const };
      const to = linkTargets ? auditTargetLink(e) : null;
      const target = e.targetLabel || `#${e.targetId ?? ''}`;
      return (
        <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
          {/* The thread that joins one line to the next. */}
          {i < entries.length - 1 && <span className="absolute left-[4.5px] top-4 bottom-0 w-px bg-ink/10" aria-hidden />}
          <span className={`relative mt-[7px] w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-sheet ${DOT[a.tone]}`} aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-ink/80 leading-relaxed">
              {!compact && <strong className="font-semibold text-ink">{shortName(e.adminEmail)}</strong>}
              {!compact && ' '}
              {compact ? a.verb.charAt(0).toUpperCase() + a.verb.slice(1) : a.verb}{' '}
              {to ? (
                <Link to={to} className="font-medium text-ink hover:text-pitch-deep hover:underline break-words">
                  {target}
                </Link>
              ) : (
                <span className="font-medium text-ink break-words">{target}</span>
              )}
            </p>
            {e.detail && <p className="mt-1 text-sm text-ink/65 border-l-2 border-ink/15 pl-2.5">{e.detail}</p>}
          </div>
          <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)} className="shrink-0 text-xs text-ink/55 tabular-nums mt-0.5">
            {underDay ? formatTime(e.createdAt) : timeAgo(e.createdAt)}
          </time>
        </li>
      );
    })}
  </ol>
);
