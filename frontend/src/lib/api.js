// VAYU API client. Every call goes to the VAYU backend, which reads the
// public sources (IMD, JTWC, GDACS, NDMA SACHET, Open-Meteo) server-side.

const API_BASE = (import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL
  : (import.meta.env.DEV ? 'http://localhost:8000' : '')).trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function authHeader() {
  // Clerk exposes the signed-in session globally when it is configured.
  try {
    const token = await window.Clerk?.session?.getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function request(path, { method = 'GET', body, form, timeout = 120000, auth = false } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? await authHeader() : {}) },
      body: body ? JSON.stringify(body) : form,
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    throw new ApiError(e.name === 'TimeoutError'
      ? 'The VAYU server took too long to answer. It may still be starting up.'
      : 'Cannot reach the VAYU server. Check that the backend is running.', 0);
  }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  if (!isJson) {
    // A web page instead of data means the API address is wrong or unset for this build.
    throw new ApiError(API_BASE
      ? `The VAYU server at ${API_BASE} did not return data (HTTP ${res.status}).`
      : 'This copy of VAYU was built without VITE_API_URL, so it does not know where the backend is.', res.status);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.detail;
    throw new ApiError(typeof detail === 'string' ? detail : `Request failed (${res.status})`, res.status);
  }
  return data;
}

export const api = {
  overview: () => request('/api/live/overview'),
  storms: () => request('/api/live/storms'),
  storm: (id) => request(`/api/live/storms/${encodeURIComponent(id)}`),
  bulletins: () => request('/api/live/bulletins'),
  alerts: (cycloneOnly = false) => request(`/api/live/alerts?limit=100&cyclone_only=${cycloneOnly}`),
  news: () => request('/api/live/news'),
  sources: () => request('/api/live/sources'),
  ocean: () => request('/api/live/ocean'),
  environment: (lat, lon) => request(`/api/live/environment?lat=${lat}&lon=${lon}`),
  refresh: () => request('/api/live/refresh', { method: 'POST', auth: true }),

  ledger: (limit = 50, before) => request(`/api/ledger?limit=${limit}${before != null ? `&before=${before}` : ''}`),
  ledgerBlock: (h) => request(`/api/ledger/${h}`),
  verifyLedger: () => request('/api/ledger/verify', { timeout: 60000 }),
  issueWarning: (w) => request('/api/ledger/warnings', { method: 'POST', body: w, auth: true }),

  detect: (file, basin) => {
    const form = new FormData();
    form.append('file', file);
    form.append('basin', basin);
    return request('/api/detect', { method: 'POST', form, timeout: 90000 });
  },
  classify: (file, basin) => {
    const form = new FormData();
    form.append('file', file);
    form.append('basin', basin);
    return request('/api/classify', { method: 'POST', form, timeout: 90000 });
  },
  historicalStorms: () => request('/api/ai/historical-storms'),
  hindcast: (sid, index) => request(`/api/ai/hindcast?sid=${encodeURIComponent(sid)}&index=${index}`, { timeout: 90000 }),
};
