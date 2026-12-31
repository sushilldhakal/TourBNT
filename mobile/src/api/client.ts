import { API_URL } from '@/lib/config';

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when the API could not be reached at all. */
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Params = Record<string, string | number | boolean | undefined | null>;
interface Options {
  params?: Params;
  body?: unknown;
  turnstileToken?: string | null;
  signal?: AbortSignal;
}

const TIMEOUT_MS = 20_000;
/** Photos and documents over a slow connection. */
const UPLOAD_TIMEOUT_MS = 180_000;
let onSessionLost: (() => void) | null = null;
/** Called when the API says the session is over, so the app can show itself signed out. */
export const setSessionLostHandler = (handler: () => void) => {
  onSessionLost = handler;
};

/** The API has three error shapes: { message }, { error: { message } } and { errors: [{ msg }] }. */
export function errorMessage(body: unknown, status: number): string {
  const b = (body ?? {}) as { message?: unknown; error?: unknown; errors?: { msg?: string; message?: string }[] };
  const nested = b.error && typeof b.error === 'object' ? (b.error as { message?: unknown }).message : b.error;
  const first = Array.isArray(b.errors) ? (b.errors[0]?.msg ?? b.errors[0]?.message) : undefined;
  const text = [first, b.message, nested].find((m): m is string => typeof m === 'string' && m.trim() !== '');
  if (status === 429) return text ?? 'Too many tries. Wait a few minutes and try again.';
  if (status >= 500 || !text) return 'Something went wrong on our side. Try again in a moment.';
  return text;
}

async function request<T>(method: string, path: string, { params, body, turnstileToken, signal }: Options = {}): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const url = `${API_URL}${path}${query.size ? `?${query}` : ''}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), body instanceof FormData ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS);
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel);

  let response: Response;
  let text: string;
  try {
    // The session is the API's httpOnly cookie. The phone's own cookie store keeps and sends it.
    response = await fetch(url, {
      method,
      credentials: 'include',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        // A form sets its own type, with the boundary in it.
        ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(turnstileToken ? { 'X-Turnstile-Token': turnstileToken } : {}),
      },
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("Can't reach TourBnT. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }

  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // A proxy's HTML error page; the status says enough.
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) onSessionLost?.();
    throw new ApiError(errorMessage(parsed, response.status), response.status);
  }
  return parsed as T;
}

export const api = {
  get: <T>(path: string, params?: Params, signal?: AbortSignal) => request<T>('GET', path, { params, signal }),
  post: <T>(path: string, body: unknown = {}, turnstileToken?: string | null) => request<T>('POST', path, { body, turnstileToken }),
  put: <T>(path: string, body: unknown = {}) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown = {}) => request<T>('PATCH', path, { body }),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, { body }),
};
