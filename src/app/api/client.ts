export const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : `${window.location.origin}/api`;

export type ApiError = { error?: string };

export async function apiFetch<T>(
  path: string,
  options: RequestInit & {
    timeoutMs?: number;
    noReloadOnSuspend?: boolean;
    isFormData?: boolean;
    retries?: number;
    retryDelayMs?: number;
  } = {}
): Promise<T> {
  const {
    headers,
    timeoutMs = 35000,
    noReloadOnSuspend = false,
    isFormData = false,
    retries = 0,
    retryDelayMs = 800,
    ...rest
  } = options;

  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const t = timeoutMs && timeoutMs > 0
      ? window.setTimeout(
          () => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)),
          timeoutMs
        )
      : null;

    const reqHeaders: HeadersInit = { ...headers };
    if (!isFormData) {
      (reqHeaders as any)['Content-Type'] = 'application/json';
    }

    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: 'include',
        signal: controller.signal,
        headers: reqHeaders,
      });

      if (t) window.clearTimeout(t);
      const text = await res.text();
      let json: any = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        if (!res.ok) {
          throw new Error(`Server error (${res.status}) — unexpected non-JSON response`);
        }
      }

      if (!res.ok) {
        if (
          res.status === 403 &&
          json?.error?.includes('suspended') &&
          !noReloadOnSuspend
        ) {
          try {
            localStorage.removeItem('zm_authed');
            localStorage.removeItem('zm_admin');
            localStorage.removeItem('zm_therapist');
          } catch {}
          window.location.reload();
        }
        throw new Error((json && json.error) || `Request failed (${res.status})`);
      }

      return json as T;
    } catch (err: any) {
      window.clearTimeout(t);
      const isNetworkOrTimeout =
        err.name === 'AbortError' ||
        err.message?.includes('timed out') ||
        err.message?.includes('Failed to fetch') ||
        err.message?.includes('NetworkError');

      if (isNetworkOrTimeout && attempt < retries) {
        attempt++;
        await new Promise(r => setTimeout(r, retryDelayMs * Math.pow(2, attempt - 1)));
        continue;
      }
      throw err;
    }
  }
}
