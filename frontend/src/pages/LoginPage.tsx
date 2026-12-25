import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import { AuthShell, AuthField, AuthAlert, AuthSubmit, authLinkClass } from '../components/auth/AuthShell';
import { EMAIL_PATTERN, pathBeforeLogin } from '../components/auth/authForm';
import { login } from '../api/auth';
import { can, wasLockedOut } from '../auth/session';
import { errorCode, errorMessage } from '../api/errors';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import { ResendVerification } from '../components/auth/ResendVerification';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const isRegisteredSuccess = queryParams.get('registered') === 'true';
  const wasLocked = queryParams.get('locked') === '1' || wasLockedOut();

  // Arriving from sign-up when the automatic sign-in failed: the email is already known.
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    const found: typeof errors = {};
    if (!email.trim()) found.email = 'Nhập email.';
    else if (!EMAIL_PATTERN.test(email.trim())) found.email = 'Email chưa đúng định dạng, ví dụ: ten@gmail.com.';
    if (!password) found.password = 'Nhập mật khẩu.';
    setErrors(found);
    if (found.email || found.password) {
      document.getElementById(found.email ? 'login-email' : 'login-password')?.focus();
      return;
    }
    setLoading(true);

    try {
      await login(email.trim(), password);

      // A guest sent here by the route guard goes back to the page they asked for.
      const from = pathBeforeLogin(location.state);
      if (from) {
        navigate(from, { replace: true });
      } else if (can('ADMIN_ACCESS')) {
        navigate('/admin');
      } else {
        navigate('/my-matches');
      }
    } catch (err) {
      if (errorCode(err) === 'ERR_EMAIL_NOT_VERIFIED') setUnverifiedEmail(email.trim());
      setError(errorMessage(err, 'Đăng nhập không thành công. Vui lòng kiểm tra lại tài khoản hoặc mật khẩu.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Đăng nhập"
      subtitle="Xem lại các trận đã tải lên và từng pha cầu AI đã tách."
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link to="/register" className={authLinkClass}>
            Tạo tài khoản
          </Link>
        </>
      }
    >
      {isRegisteredSuccess && <AuthAlert tone="success">Tài khoản đã sẵn sàng. Mời bạn đăng nhập.</AuthAlert>}
      {wasLocked && !error && (
        <AuthAlert tone="error">Tài khoản của bạn đã bị quản trị viên khóa. Liên hệ quản trị viên để được mở lại.</AuthAlert>
      )}
      {pathBeforeLogin(location.state) && !wasLocked && !error && (
        <AuthAlert tone="success">Đăng nhập để tiếp tục, bạn sẽ được đưa về đúng trang đang mở.</AuthAlert>
      )}
      {error && (
        <AuthAlert tone="error">
          {error}
          {unverifiedEmail && <ResendVerification email={unverifiedEmail} />}
        </AuthAlert>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <AuthField
          id="login-email" name="email" autoComplete="email" spellCheck={false}
          label="Email" icon={Mail} type="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email}
          placeholder="vandongvien@example.com"
        />
        <AuthField
          id="login-password" name="password" autoComplete="current-password"
          label="Mật khẩu" icon={Lock} type="password" required
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
          aside={<Link to="/forgot-password" className={`text-sm ${authLinkClass}`}>Quên mật khẩu?</Link>}
        />
        <div className="pt-1">
          <AuthSubmit loading={loading}>{loading ? 'Đang đăng nhập…' : 'Đăng nhập'}</AuthSubmit>
        </div>
      </form>

      <div className="mt-5">
        <GoogleSignInButton onError={setError} />
      </div>
    </AuthShell>
  );
};
