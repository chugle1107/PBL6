import React, { useState } from 'react';
import { resendVerification } from '../../api/auth';
import { errorMessage } from '../../api/errors';

/** Sends the verification email again; the result replaces the button. */
export const ResendVerification: React.FC<{ email: string }> = ({ email }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const resend = async () => {
    setBusy(true);
    try {
      await resendVerification(email);
      setResult('Đã gửi lại. Kiểm tra hộp thư, kể cả mục spam.');
    } catch (err) {
      setResult(errorMessage(err, 'Chưa gửi lại được. Vui lòng thử lại sau.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2" aria-live="polite">
      {result && <p className="mb-1">{result}</p>}
      <button
        type="button"
        onClick={resend}
        disabled={busy}
        className="rounded font-semibold underline underline-offset-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/40"
      >
        {busy ? 'Đang gửi…' : 'Gửi lại email xác minh'}
      </button>
    </div>
  );
};
