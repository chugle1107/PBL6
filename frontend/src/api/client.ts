import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { clearSession, endLockedSession, getAccessToken, getRefreshToken, saveTokens } from '../auth/session';

export interface ErrorDetail {
  field?: string;
  issue?: string;
}

export interface ErrorResponse {
  errorType: 'UPLOAD' | 'VALIDATION' | 'AI' | 'SYSTEM';
  code: string;
  message: string;
  details?: ErrorDetail[];
  timestamp?: string;
}

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

/**
 * One refresh at a time: the server rotates refresh tokens, so two parallel refreshes would make the second
 * one use a token the first just revoked, and sign the user out. Every caller waits for the same promise.
 */
let refreshing: Promise<string> | null = null;

export const refreshAccessToken = (): Promise<string> => {
  if (!refreshing) {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return Promise.reject(new Error('No refresh token'));
    const baseURL = apiClient.defaults.baseURL || '/api';
    refreshing = axios
      .post(`${baseURL}/auth/refresh-token`, { refreshToken })
      .then(res => {
        saveTokens(res.data.accessToken, res.data.refreshToken);
        return res.data.accessToken as string;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
};

/** Seconds until the access token expires, read from its payload; null when it cannot be read. */
const secondsLeft = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' ? payload.exp - Date.now() / 1000 : null;
  } catch {
    return null;
  }
};

/**
 * The access token, refreshed first when it is about to expire. For calls made with fetch (the coach's
 * streaming answer) that do not go through this client's interceptors.
 */
export const validAccessToken = async (): Promise<string | null> => {
  const token = getAccessToken();
  if (!token) return null;
  const left = secondsLeft(token);
  if (left !== null && left < 30 && getRefreshToken()) {
    try {
      return await refreshAccessToken();
    } catch {
      return token;
    }
  }
  return token;
};

// Request Interceptor: Gắn Bearer Token (làm mới trước nếu token sắp hết hạn)
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const isAuthCall = (config.url ?? '').startsWith('/auth/');
    const token = isAuthCall ? getAccessToken() : await validAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Bắt lỗi chuẩn theo ErrorResponse
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ErrorResponse>) => {
    // A 401 from login/register/password endpoints means wrong credentials, not an expired
    // session: let the page show the message instead of reloading /login and losing it.
    const isAuthRequest = (error.config?.url ?? '').startsWith('/auth/');
    if (error.response?.status === 401 && !isAuthRequest) {
      // Token hết hạn hoặc chưa đăng nhập
      const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
      const refreshToken = getRefreshToken();

      if (refreshToken && !originalRequest._retry) {
        originalRequest._retry = true;
        try {
          const newAccessToken = await refreshAccessToken();

          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          }
          return apiClient(originalRequest);
        } catch (refreshError) {
          // Chỉ đăng xuất khi máy chủ từ chối refresh token. Mất mạng hay máy chủ lỗi thì phiên vẫn còn hiệu lực:
          // báo lỗi đó cho trang để người dùng thử lại.
          const status = axios.isAxiosError(refreshError) ? refreshError.response?.status : undefined;
          if (status === undefined || status >= 500) return Promise.reject(refreshError);
          clearSession();
          window.location.href = '/login';
        }
      } else if (!refreshToken) {
        clearSession();
        window.location.href = '/login';
      }
    }
    // An admin locked this account while it was signed in: end the session and say why on the login page.
    if (error.response?.status === 403 && error.response.data?.code === 'ERR_ACCOUNT_LOCKED') {
      endLockedSession();
      window.location.href = '/login?locked=1';
    }
    return Promise.reject(error);
  }
);

export default apiClient;

