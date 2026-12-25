import React, { useEffect } from 'react';

interface ConfirmDialogProps {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  busyLabel: string;
  danger?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before anything a user would notice: hiding their match, locking them out, turning a link off. A
 * dangerous one starts on Hủy, so a stray Enter does nothing. Drawers look for the id confirm-title to leave
 * Escape and the arrow keys to this dialog.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  children,
  confirmLabel,
  busyLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !busy && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  return (
    <div className="!m-0 fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4 font-vn" onClick={() => !busy && onCancel()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-lg bg-sheet p-6 shadow-xl space-y-4 animate-fade-in"
      >
        <h2 id="confirm-title" className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <div className="text-sm text-ink/70 leading-relaxed">{children}</div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            autoFocus={danger}
            className="px-4 h-9 rounded-md text-sm font-medium text-ink border border-ink/15 hover:border-ink/30"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            autoFocus={!danger}
            className={`px-4 h-9 rounded-md text-sm font-medium text-white disabled:opacity-60 ${
              danger ? 'bg-loss hover:bg-loss/90' : 'bg-pitch hover:bg-pitch-deep'
            }`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
