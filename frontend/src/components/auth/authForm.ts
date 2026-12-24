/** The sign-in and sign-up forms' quick check, before the server's own. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Where a route guard sent the visitor from, kept in the router state of /login; null when they came on their own. */
export const pathBeforeLogin = (state: unknown): string | null => {
  const from = (state as { from?: { pathname: string; search?: string } } | null)?.from;
  return from && from.pathname !== '/login' ? from.pathname + (from.search ?? '') : null;
};
