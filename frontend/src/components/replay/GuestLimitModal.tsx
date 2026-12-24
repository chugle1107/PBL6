import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clock, LogIn, UserPlus } from 'lucide-react';

/** Guests may watch the first 5 minutes of a public match; then this asks them to sign in. */
export const GuestLimitModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  // After signing in, come back to this replay instead of "Trận của tôi".
  const location = useLocation();
  const from = { pathname: location.pathname, search: location.search };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="!m-0 fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Hết thời lượng xem thử"
    >
      <div className="w-full max-w-md bg-white border border-ink/10 rounded-xl shadow-2xl p-6 sm:p-7 text-ink space-y-6 text-center">
        <div className="w-16 h-16 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-700 mx-auto flex items-center justify-center">
          <Clock className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h3 className="font-heading text-xl font-bold text-ink">Hết thời lượng xem thử</h3>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            Khách vãng lai được xem <strong>5 phút đầu trận</strong> (tính từ pha cầu đầu tiên) của trận đấu công khai. Vui lòng đăng nhập hoặc đăng ký tài khoản để xem tiếp toàn bộ trận cùng mọi số liệu phân tích.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
          <Link
            to="/login"
            state={{ from }}
            className="w-full py-3 rounded-full bg-pitch hover:bg-pitch-deep text-white text-xs font-bold transition-all flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập ngay</span>
          </Link>
          <Link
            to="/register"
            className="w-full py-3 rounded-full bg-ink/[0.06] hover:bg-ink/[0.08] text-ink text-xs font-semibold transition-colors border border-ink/15 flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tạo tài khoản</span>
          </Link>
        </div>

        <button
          onClick={() => onClose()}
          className="text-xs text-ink/65 hover:text-ink transition-colors"
        >
          Đóng thông báo
        </button>
      </div>
    </div>
  );
};
