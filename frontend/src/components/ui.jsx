import { THREAT, threatOf } from '../lib/format';

// Cyclone symbol used on weather charts: a ring with two curved arms.
export function CycloneGlyph({ size = 22, color = '#C8322B', spin = false, title }) {
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" role={title ? 'img' : 'presentation'} aria-label={title}>
      <g className={spin ? 'spin-slow' : undefined}>
        <circle r="4.2" fill="none" stroke={color} strokeWidth="2.4" />
        <path d="M0 -4.2 C 5 -4.2 8 -8 7 -11" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M0 4.2 C -5 4.2 -8 8 -7 11" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// Intensity class chip, coloured by the IMD warning ramp.
export function ClassChip({ category, children }) {
  const t = THREAT[threatOf(category?.code)];
  if (!category?.name && !children) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-sm font-semibold"
      style={{ background: t.wash, color: t.ink }}>
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: t.fill }} />
      {children || category.name}
    </span>
  );
}

export function StatusChip({ status }) {
  const styles = {
    ACTIVE: { bg: '#F6DCDA', fg: '#8E1F19', label: 'Active now' },
    WEAKENING: { bg: '#FBF0CC', fg: '#6B5200', label: 'Weakening' },
    ENDED: { bg: '#E2EAEC', fg: '#3C5263', label: 'Ended' },
  }[status] || { bg: '#E2EAEC', fg: '#3C5263', label: status };
  return (
    <span className="rounded px-2 py-0.5 text-sm font-semibold" style={{ background: styles.bg, color: styles.fg }}>
      {styles.label}
    </span>
  );
}

export function SourceTag({ id }) {
  const names = { imd: 'IMD', jtwc: 'JTWC', gdacs: 'GDACS', sachet: 'NDMA SACHET', 'open-meteo': 'Open-Meteo', news: 'News', vayu: 'VAYU AI' };
  return <span className="text-sm text-ink-3">{names[id] || id}</span>;
}

export function Notice({ tone = 'info', title, children, action }) {
  const tones = {
    info: 'border-rule bg-sheet',
    error: 'border-danger/40 bg-[#F6DCDA]/50',
    empty: 'border-rule bg-sheet',
  };
  return (
    <div className={`rounded-md border px-4 py-3 ${tones[tone]}`} role={tone === 'error' ? 'alert' : undefined}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="mt-0.5 text-ink-2">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, note }) {
  return (
    <div>
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="num mt-0.5 text-2xl font-semibold tracking-tight">{value}</dd>
      {note && <dd className="mt-0.5 text-sm text-ink-3">{note}</dd>}
    </div>
  );
}

export function Section({ title, aside, children, className = '' }) {
  return (
    <section className={`rule-top pt-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Skeleton({ className = 'h-5 w-40' }) {
  return <span className={`block animate-pulse rounded bg-paper-2 ${className}`} aria-hidden />;
}
