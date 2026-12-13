// Formatting and the IMD intensity colour ramp.

const IST = 'Asia/Kolkata';

export function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value).replace(' UTC', 'Z').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatIST(value, { date = true, time = true } = {}) {
  const d = toDate(value);
  if (!d) return '—';
  const opts = { timeZone: IST };
  if (date) Object.assign(opts, { day: 'numeric', month: 'short' });
  if (time) Object.assign(opts, { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${d.toLocaleString('en-IN', opts)}${time ? ' IST' : ''}`;
}

export function formatDay(value) {
  const d = toDate(value);
  return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }) : '—';
}

export function timeAgo(value) {
  const d = toDate(value);
  if (!d) return 'never';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export const fmt = (v, unit = '', digits = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ''}`;

export function latLon(lat, lon) {
  if (lat == null || lon == null) return '—';
  return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
}

// IMD classes grouped into the warning ramp.
export function threatOf(code) {
  switch (code) {
    case 'SuCS': case 'ESCS': case 'VSCS': return 'danger';
    case 'SCS': case 'CS': return 'alert';
    case 'DD': case 'D': return 'watch';
    default: return 'calm';
  }
}

export const THREAT = {
  danger: { fill: '#C8322B', ink: '#8E1F19', wash: '#F6DCDA' },
  alert: { fill: '#E8772E', ink: '#8A3B0B', wash: '#FBE6D6' },
  watch: { fill: '#F2C230', ink: '#6B5200', wash: '#FBF0CC' },
  calm: { fill: '#6C8191', ink: '#3C5263', wash: '#E2EAEC' },
};

export const STATUS_TEXT = {
  ACTIVE: 'Active',
  WEAKENING: 'Weakening',
  ENDED: 'Ended',
};
