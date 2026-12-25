import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { AuthShell, AuthAlert, AuthField, AuthSubmit, authLinkClass } from '../components/auth/AuthShell';
import { resendVerification, verifyEmail } from '../api/auth';
import { errorMessage } from '../api/errors';

/** Opened from the link in the sign-up email; opening the same link twice is fine. */
export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : 'Liên kết thiếu mã xác minh. Hãy mở lại liên kết trong email.',
  );

  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await resendVerification(email.trim());
      setSent(true);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, 'Chưa gửi lại được. Vui lòng thử lại sau.'));
    } finally {
      setSending(false);
    }
  };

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
      {sent && (
        <AuthAlert tone="success">
          Nếu <span className="font-semibold">{email.trim()}</span> đang chờ xác minh, bạn sẽ nhận được liên kết mới. Kiểm tra hộp thư, kể cả mục spam.
        </AuthAlert>
      )}
      {!done && !error && !sent && <p role="status" className="mb-6 text-sm text-ink/65">Đang xác minh…</p>}
      {error && (
        <form onSubmit={handleResend} className="space-y-4">
          <AuthField
            id="verify-email" name="email" autoComplete="email" spellCheck={false}
            label="Email đã đăng ký" icon={Mail} type="email" required
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="vandongvien@example.com"
          />
          <AuthSubmit loading={sending}>{sending ? 'Đang gửi…' : 'Gửi lại email xác minh'}</AuthSubmit>
          <p className="text-sm text-ink/65">
            Đã xác minh rồi?{' '}
            <Link to="/login" className={authLinkClass}>
              Đăng nhập
            </Link>
          </p>
        </form>
      )}
      {(done || sent) && (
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
