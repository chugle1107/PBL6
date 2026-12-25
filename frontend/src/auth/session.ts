import type { UserAccount } from '../types/admin';

/**
 * The signed-in session kept in localStorage: tokens and the user shown in the navigation. The only module
 * that knows the storage keys; everything else asks here.
 */

const ACCESS_TOKEN = 'access_token';
const REFRESH_TOKEN = 'refresh_token';
const USER_INFO = 'user_info';
const LOCKED = 'account_locked';

export type SessionUser = Pick<UserAccount, 'id' | 'email' | 'role' | 'fullName'> & Partial<UserAccount>;

export const getAccessToken = () => localStorage.getItem(ACCESS_TOKEN);

export const getRefreshToken = () => localStorage.getItem(REFRESH_TOKEN);

export const isSignedIn = () => Boolean(getAccessToken());

export const getSessionUser = (): SessionUser | null => {
  const json = localStorage.getItem(USER_INFO);
  if (!json) return null;
  try {
    return JSON.parse(json) as SessionUser;
  } catch {
    return null;
  }
};

/**
 * Whether the signed-in user's role allows this (a name from the permission catalog). Only for what the
 * page shows: the server checks every request itself.
 */
export const can = (permission: string) => {
  const user = getSessionUser();
  if (!user) return false;
  return user.role === 'ROLE_ADMIN' || Boolean(user.permissions?.includes(permission));
};

/** Any of these is enough, like hasAnyAuthority on the server. */
export const canAny = (...permissions: string[]) => permissions.some(can);

export const isAdmin = () => can('ADMIN_ACCESS');

export const saveSession = (accessToken: string, refreshToken: string | undefined, user: SessionUser) => {
  localStorage.setItem(ACCESS_TOKEN, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN, refreshToken);
  localStorage.setItem(USER_INFO, JSON.stringify(user));
  sessionStorage.removeItem(LOCKED);
};

/** After a token refresh: the user stays the same. */
export const saveTokens = (accessToken: string, refreshToken?: string) => {
  localStorage.setItem(ACCESS_TOKEN, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN, refreshToken);
};

/** Merges profile changes (name, avatar) into the stored user. */
/** Fired on window after updateSessionUser, so the header shows a new name or photo at once. */
export const SESSION_USER_CHANGED = 'session-user-changed';

export const updateSessionUser = (changes: Partial<SessionUser>) => {
  const current = getSessionUser() ?? {};
  localStorage.setItem(USER_INFO, JSON.stringify({ ...current, ...changes }));
  window.dispatchEvent(new Event(SESSION_USER_CHANGED));
};

/**
 * Ends the session of an account an admin locked. Kept in the tab, not only in the login address: a guard or
 * another failing request may redirect to /login first, and the reason would be lost.
 */
export const endLockedSession = () => {
  sessionStorage.setItem(LOCKED, '1');
  clearSession();
};

export const wasLockedOut = () => sessionStorage.getItem(LOCKED) === '1';

export const clearSession = () => {
  localStorage.removeItem(ACCESS_TOKEN);
  localStorage.removeItem(REFRESH_TOKEN);
  localStorage.removeItem(USER_INFO);
};
