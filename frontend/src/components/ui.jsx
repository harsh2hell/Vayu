import { THREAT, threatOf } from '../lib/format';

// Cyclone symbol used on weather charts: a ring with two curved arms.
export function CycloneGlyph({ size = 22, color = '#E11D48', spin = false, title }) {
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
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold"
      style={{ background: t.wash, color: t.ink }}>
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: t.fill }} />
      {children || category.name}
    </span>
  );
}

export function StatusChip({ status }) {
  const styles = {
    ACTIVE: { bg: '#FFE4E8', fg: '#9F1239', label: 'Active now' },
    WEAKENING: { bg: '#FEF6D8', fg: '#7A5A00', label: 'Weakening' },
    ENDED: { bg: '#EEF1F6', fg: '#475569', label: 'Ended' },
  }[status] || { bg: '#EEF1F6', fg: '#475569', label: status };
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold" style={{ background: styles.bg, color: styles.fg }}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${status === 'ACTIVE' ? 'live-dot' : ''}`} style={{ background: styles.fg }} />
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
    error: 'border-[#FECDD3] bg-[#FFF1F3]',
    empty: 'border-dashed border-rule bg-paper',
  };
  return (
    <div className={`rounded-xl border px-4 py-3.5 ${tones[tone]}`} role={tone === 'error' ? 'alert' : undefined}>
      {title && <p className={`font-semibold ${tone === 'error' ? 'text-danger-ink' : ''}`}>{title}</p>}
      {children && <div className="mt-0.5 text-[15px] text-ink-2">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, note }) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-ink-3">{label}</dt>
      <dd className="num mt-1 whitespace-nowrap font-display text-[1.35rem] font-semibold leading-none tracking-tight sm:text-[1.65rem]">{value}</dd>
      {note && <dd className="mt-1.5 text-[13px] text-ink-3">{note}</dd>}
    </div>
  );
}

// A titled white panel: the basic building block of every page.
export function Section({ title, aside, children, className = '' }) {
  return (
    <section className={`panel p-5 sm:p-6 ${className}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Skeleton({ className = 'h-5 w-40' }) {
  return <span className={`block animate-pulse rounded-lg bg-paper-2 ${className}`} aria-hidden />;
}

// Brand mark: the cyclone symbol on a cobalt-to-cyan tile.
export function Logo({ dark = false, tag }) {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[10px]" style={{ background: 'linear-gradient(135deg, #2E5BFF 0%, #22D3EE 100%)' }}>
        <CycloneGlyph size={20} color="#FFFFFF" />
      </span>
      <span className={`font-display text-[1.2rem] font-bold tracking-tight ${dark ? 'text-white' : 'text-ink'}`}>VAYU</span>
      {tag && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${dark ? 'bg-white/10 text-[#CBD5E1]' : 'bg-sea-wash text-sea-deep'}`}>{tag}</span>}
    </span>
  );
}
