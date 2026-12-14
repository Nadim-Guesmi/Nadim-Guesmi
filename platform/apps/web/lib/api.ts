/** Same-origin `/api` by default (the API runs inside this Next.js app); set NEXT_PUBLIC_API_URL to use a separate API server. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
}

/** JSON call to the E-Doctour API. Throws ApiError with the server's error code. */
export async function api<T = any>(path: string, o: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const res = await fetch(API_URL + path, {
    method: o.method ?? (o.body === undefined ? 'GET' : 'POST'),
    headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) },
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'error', data?.message);
  return data as T;
}
