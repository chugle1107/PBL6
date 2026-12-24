import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import apiClient from '../../api/client';
import { errorMessage } from '../../api/errors';
import { saveSession } from '../../auth/session';
import { pathBeforeLogin } from './authForm';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const GSI_SRC = 'https://accounts.google.com/gsi/client';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: { client_id: string; callback: (resp: { credential?: string }) => void }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
        };
      };
    };
  }
}

function loadGsiScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Không tải được Google Sign-In')));
    if (!existing) {
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
}

interface Props {
  onError?: (message: string) => void;
}

export const GoogleSignInButton: React.FC<Props> = ({ onError }) => {
  const navigate = useNavigate();
  const { state } = useLocation();
  const stateRef = useRef(state);
  stateRef.current = state;
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      console.warn('Google sign-in is hidden: VITE_GOOGLE_CLIENT_ID is not set.');
      return;
    }
    let cancelled = false;

    loadGsiScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: async (resp: { credential?: string }) => {
            if (!resp.credential) return;
            try {
              const res = await apiClient.post('/auth/google', { idToken: resp.credential });
              const { accessToken, refreshToken, user } = res.data;
              saveSession(accessToken, refreshToken, user);
              const from = pathBeforeLogin(stateRef.current);
              if (from) navigate(from, { replace: true });
              else navigate(user.role === 'ROLE_ADMIN' ? '/admin' : '/my-matches');
            } catch (err) {
              onError?.(errorMessage(err, 'Đăng nhập Google không thành công.'));
            }
          },
        });
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: 'filled_blue',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 320, // khớp với chiều rộng của nút tự vẽ (w-[320px])
          locale: 'vi',
        });
        setReady(true);
      })
      .catch((e) => onError?.(e.message));

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full items-center gap-3 text-xs text-white/40">
        <span className="h-px flex-1 bg-white/10" />
        <span>hoặc</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
      {/* Nút hiển thị do mình vẽ (chữ tùy chỉnh); nút Google thật nằm trong suốt phía trên để nhận click */}
      <div className="relative h-11 w-[320px] max-w-full">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center gap-3 rounded-full bg-[#1a73e8] pl-1 pr-5 text-sm font-medium text-white"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white">
            <svg viewBox="0 0 48 48" className="h-5 w-5">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
              <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
              <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
            </svg>
          </span>
          <span className="flex-1 text-center">Tiếp tục sử dụng với Google</span>
        </div>
        <div
          ref={containerRef}
          className={`absolute inset-0 overflow-hidden rounded-full opacity-[0.01] ${ready ? '' : 'pointer-events-none'}`}
        />
      </div>
    </div>
  );
};
