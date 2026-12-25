import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, User } from 'lucide-react';
import { AuthShell, AuthField, AuthChoice, AuthAlert, AuthSubmit, authLinkClass } from '../components/auth/AuthShell';
import { EMAIL_PATTERN } from '../components/auth/authForm';
import { login, register } from '../api/auth';
import { errorMessage, fieldErrors } from '../api/errors';
import { toast } from '../components/ui/toastBus';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import { ResendVerification } from '../components/auth/ResendVerification';

type FieldErrors = Partial<Record<'fullName' | 'email' | 'password', string>>;

/** Checks the form before it is sent, so the common mistakes are shown at once and in Vietnamese. */
const validate = (fullName: string, email: string, password: string): FieldErrors => {
  const errors: FieldErrors = {};
  if (!fullName.trim()) errors.fullName = 'Nhập họ và tên của bạn.';
  if (!email.trim()) errors.email = 'Nhập email.';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Email chưa đúng định dạng, ví dụ: ten@gmail.com.';
  if (!password) errors.password = 'Nhập mật khẩu.';
  else if (password.length < 8) errors.password = `Mật khẩu cần tối thiểu 8 ký tự (đang có ${password.length}).`;
  return errors;
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [badmintonLevel, setBadmintonLevel] = useState('INTERMEDIATE');
  const [gender, setGender] = useState('MALE');
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(false);
  // Set once the account exists but still waits for the link in the email.
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const found = validate(fullName, email, password);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(`reg-${Object.keys(found)[0] === 'fullName' ? 'name' : Object.keys(found)[0]}`)?.focus();
      return;
    }
    setLoading(true);

    const cleanEmail = email.trim();
    try {
      const user = await register({ email: cleanEmail, password, fullName: fullName.trim(), badmintonLevel, gender });
      if (user.status === 'UNVERIFIED') {
        setSentTo(cleanEmail);
        setLoading(false);
        return;
      }
    } catch (err) {
      // The server's per-field messages go under their inputs; only what fits no field stays in the banner.
      const serverErrors = fieldErrors(err) as FieldErrors;
      setErrors(serverErrors);
      if (Object.keys(serverErrors).length === 0) {
        setError(errorMessage(err, 'Đăng ký thất bại. Vui lòng kiểm tra lại thông tin.'));
      }
      setLoading(false);
      return;
    }

    // The account exists: sign in straight away and go to the first step, adding a match.
    try {
      await login(cleanEmail, password);
      toast.success('Tạo tài khoản thành công. Thêm trận đầu tiên để AI phân tích nhé!');
      navigate('/matches/create', { replace: true });
    } catch {
      navigate('/login?registered=true', { state: { email: cleanEmail } });
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell title="Kiểm tra email" subtitle="Còn một bước nữa là dùng được tài khoản.">
        <AuthAlert tone="success">
          <p>
            Chúng tôi đã gửi liên kết xác minh tới <span className="font-semibold break-all">{sentTo}</span>. Bấm vào đó rồi
            đăng nhập. Liên kết có hiệu lực 24 giờ.
          </p>
          <p className="mt-2">Chưa thấy? Hãy xem cả mục spam.</p>
          <ResendVerification email={sentTo} />
        </AuthAlert>
        <Link to="/login" state={{ email: sentTo }} className={`text-sm ${authLinkClass}`}>
          Đến trang đăng nhập
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Tạo tài khoản"
      subtitle="Tạo xong là tải được video trận đầu tiên lên để AI phân tích."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link to="/login" className={authLinkClass}>
            Đăng nhập
          </Link>
        </>
      }
    >
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthField
          id="reg-name" name="fullName" autoComplete="name"
          label="Họ và tên" icon={User} type="text" required
          value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName}
          placeholder="Nguyễn Văn A"
        />
        <AuthField
          id="reg-email" name="email" autoComplete="email" spellCheck={false}
          label="Email" icon={Mail} type="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email}
          placeholder="vandongvien@example.com"
        />
        <AuthField
          id="reg-password" name="password" autoComplete="new-password"
          label="Mật khẩu" icon={Lock} type="password" required minLength={8}
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
          hint="Tối thiểu 8 ký tự."
        />
        <AuthChoice
          name="badmintonLevel" label="Trình độ" value={badmintonLevel} onChange={setBadmintonLevel}
          options={[
            { value: 'BEGINNER', label: 'Mới chơi' },
            { value: 'INTERMEDIATE', label: 'Phong trào' },
            { value: 'ADVANCED', label: 'Nâng cao' },
            { value: 'PRO', label: 'Chuyên nghiệp' },
          ]}
        />
        <AuthChoice
          name="gender" label="Giới tính" value={gender} onChange={setGender}
          options={[
            { value: 'MALE', label: 'Nam' },
            { value: 'FEMALE', label: 'Nữ' },
            { value: 'OTHER', label: 'Khác' },
          ]}
        />
        <div className="pt-1">
          <AuthSubmit loading={loading}>{loading ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</AuthSubmit>
        </div>
      </form>

      <div className="mt-5">
        <GoogleSignInButton onError={setError} />
      </div>
    </AuthShell>
  );
};
