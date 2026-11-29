// API client. The access token lives only in memory; the refresh token is an httpOnly cookie.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { field: string; message: string }[]) {
    super(message);
  }
}
export interface User { id: number; name: string; email: string; role: 'learner' | 'instructor' | 'author' | 'assessor' | 'admin' }

let accessToken: string | null = null;
let refreshing: Promise<User | null> | null = null;
export const setAccessToken = (token: string | null) => { accessToken = token; };

/** Single-flight: refresh tokens rotate, so two parallel refreshes must never be sent. */
export function refreshSession(): Promise<User | null> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST' })
    .then(async (res) => {
      if (!res.ok) { accessToken = null; return null; }
      const { data } = await res.json();
      accessToken = data.accessToken;
      return data.user as User;
    })
    .catch(() => null)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export interface RequestOptions { method?: string; body?: unknown; headers?: Record<string, string> }

async function send(path: string, options: RequestOptions) {
  try {
    return await fetch(`/api/v1${path}`, {
      method: options.method ?? 'GET',
      headers: { ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}), ...options.headers },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection.');
  }
}

async function authorised(path: string, options: RequestOptions) {
  let res = await send(path, options);
  if (res.status === 401 && !path.startsWith('/auth/') && (await refreshSession())) res = await send(path, options);
  return res;
}

export async function api<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await authorised(path, options);
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'ERROR', json?.error?.message ?? 'The request failed', json?.error?.details);
  return json.data as T;
}

export async function download(path: string, filename: string) {
  const res = await authorised(path, {});
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

export const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('Could not read the file'));
  reader.readAsDataURL(file);
});
