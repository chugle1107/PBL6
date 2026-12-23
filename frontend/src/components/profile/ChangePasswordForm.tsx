import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { AuthField } from '../auth/AuthShell';
import { Notice } from '../ui/Notice';
import { toast } from '../ui/toastBus';
import { changePassword, requestPasswordReset } from '../../api/auth';
import { errorMessage, fieldErrors } from '../../api/errors';

const MIN_LENGTH = 8;

/** Changing the password needs the current one; an account made with Google has none, so it gets a link by email. */
export const ChangePasswordForm: React.FC<{ email: string }> = ({ email }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < MIN_LENGTH) {
      setError(`Mật khẩu mới phải có ít nhất ${MIN_LENGTH} ký tự.`);
      return;
    }
    if (next !== again) {
      setError('Hai lần nhập mật khẩu mới không giống nhau.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      toast.success('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.');
    } catch (err) {
      setError(Object.values(fieldErrors(err)).join('. ') || errorMessage(err, 'Chưa đổi được mật khẩu. Hãy thử lại.'));
    } finally {
      setSaving(false);
    }
  };

  const sendLink = async () => {
    setSending(true);
    try {
      await requestPasswordReset(email);
      toast.success('Đã gửi link đặt mật khẩu tới email của bạn. Link có hiệu lực 15 phút.');
    } catch (err) {
      toast.error(errorMessage(err, 'Chưa gửi được email. Hãy thử lại.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-lg bg-sheet border border-ink/10 p-6" aria-labelledby="password-form-title">
      <h2 id="password-form-title" className="text-lg font-semibold text-ink">Đổi mật khẩu</h2>
      <p className="text-sm text-ink/70 mt-1 mb-6">
        Đăng nhập bằng Google hoặc quên mật khẩu hiện tại?{' '}
        <button type="button" onClick={sendLink} disabled={sending} className="font-semibold text-pitch hover:text-pitch-deep disabled:opacity-60">
          {sending ? 'Đang gửi…' : 'Gửi link đặt mật khẩu qua email'}
        </button>
      </p>
      <form onSubmit={submit} className="space-y-5">
        {error && <Notice tone="error" onClose={() => setError(null)}>{error}</Notice>}
        <AuthField
          id="password-current" name="currentPassword" autoComplete="current-password"
          label="Mật khẩu hiện tại" icon={Lock} type="password" required
          value={current} onChange={(e) => setCurrent(e.target.value)}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <AuthField
            id="password-new" name="newPassword" autoComplete="new-password"
            label="Mật khẩu mới" icon={Lock} type="password" required maxLength={50}
            value={next} onChange={(e) => setNext(e.target.value)}
            hint={`Tối thiểu ${MIN_LENGTH} ký tự.`}
          />
          <AuthField
            id="password-again" name="confirmPassword" autoComplete="new-password"
            label="Nhập lại mật khẩu mới" icon={Lock} type="password" required maxLength={50}
            value={again} onChange={(e) => setAgain(e.target.value)}
          />
        </div>
        <div className="pt-5 border-t border-ink/10 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-md bg-pitch hover:bg-pitch-deep text-white text-sm font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/50 focus-visible:ring-offset-2"
          >
            {saving ? 'Đang đổi…' : 'Đổi mật khẩu'}
          </button>
        </div>
      </form>
    </section>
  );
};
