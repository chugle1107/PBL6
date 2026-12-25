import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthShell, AuthAlert } from '../components/auth/AuthShell';
import { verifyEmail } from '../api/auth';
import { errorMessage } from '../api/errors';

/** Opened from the link in the sign-up email; opening the same link twice is fine. */
export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : 'Liên kết thiếu mã xác minh. Hãy mở lại liên kết trong email.',
  );

  useEffect(() => {
    if (!token) return;
    verifyEmail(token)
      .then(() => setDone(true))
      .catch((err) => setError(errorMessage(err, 'Chưa xác minh được email. Vui lòng tải lại trang để thử lại.')));
  }, [token]);

  return (
    <AuthShell title="Xác minh email" subtitle="Xác minh xong là bạn đăng nhập và thêm trận đầu tiên được ngay.">
      {done && <AuthAlert tone="success">Đã xác minh email. Tài khoản của bạn đã sẵn sàng.</AuthAlert>}
      {error && <AuthAlert tone="error">{error}</AuthAlert>}
      {!done && !error && <p role="status" className="mb-6 text-sm text-ink/65">Đang xác minh…</p>}
      {(done || error) && (
        <Link
          to="/login"
          className="w-full h-12 rounded-md bg-pitch hover:bg-pitch-deep text-white text-sm font-semibold transition-colors flex items-center justify-center"
        >
          Đăng nhập
        </Link>
      )}
    </AuthShell>
  );
};
