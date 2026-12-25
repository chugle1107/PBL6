import axios from 'axios';
import type { ErrorResponse } from './client';

/**
 * The server's message from an ErrorResponse when there is one, otherwise the given fallback. Lets callers
 * write `catch (err) { setError(errorMessage(err, '...')) }` without typing the error as any.
 */
export const errorMessage = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError<ErrorResponse>(err)) {
    return err.response?.data?.message || fallback;
  }
  return fallback;
};

/**
 * The server's per-field validation messages (ErrorResponse.details), keyed by field name, so a form can show
 * each one under its own input. Empty when the error carries none.
 */
export const fieldErrors = (err: unknown): Record<string, string> => {
  if (!axios.isAxiosError<ErrorResponse>(err)) return {};
  const result: Record<string, string> = {};
  for (const detail of err.response?.data?.details ?? []) {
    if (detail.field && detail.issue && !result[detail.field]) result[detail.field] = detail.issue;
  }
  return result;
};

/** True when the request never reached the server (offline, server down, CORS). */
export const isNetworkError = (err: unknown) =>
  axios.isAxiosError(err) && (err.code === 'ERR_NETWORK' || !err.response);

/**
 * True when our server could not answer: unreachable, the proxy in front of it says so without an ErrorResponse,
 * or it runs but has lost its database (ERR_SERVICE_UNAVAILABLE).
 */
export const isServerDown = (err: unknown) => {
  if (isNetworkError(err)) return true;
  const code = axios.isAxiosError<ErrorResponse>(err) ? err.response?.data?.code : undefined;
  return code === 'ERR_SERVICE_UNAVAILABLE' || ((errorStatus(err) ?? 0) >= 500 && !code);
};

/** The server's error code (ErrorResponse.code), if the request got one. */
export const errorCode = (err: unknown) =>
  axios.isAxiosError<ErrorResponse>(err) ? err.response?.data?.code : undefined;

/** The HTTP status of a failed request, if it got an answer. */
export const errorStatus = (err: unknown) => (axios.isAxiosError(err) ? err.response?.status : undefined);
