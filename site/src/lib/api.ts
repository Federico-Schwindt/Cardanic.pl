import type { ApiResponse } from '@cardanic/shared';

export const API_URL = (import.meta.env.PUBLIC_API_URL as string | undefined) ?? 'http://localhost:8787';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Opts = { method?: string; body?: unknown; token?: string | null; signal?: AbortSignal };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch {
    throw new ApiError('network', 'The shop server is not reachable right now. Please try again in a moment.', 0);
  }
  const json = (await res.json().catch(() => null)) as ApiResponse<T> | null;
  if (!json) throw new ApiError('bad_response', 'Unexpected server response.', res.status);
  if (!json.ok) throw new ApiError(json.error.code, json.error.message, res.status);
  return json.data;
}
