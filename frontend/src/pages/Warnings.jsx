import { useState } from 'react';
import { Notice, Section, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { formatIST, timeAgo } from '../lib/format';

const SEVERITY = {
  Extreme: { bg: '#FFE4E8', fg: '#9F1239' },
  Severe: { bg: '#FFEDD9', fg: '#9A3A0A' },
  Moderate: { bg: '#FEF6D8', fg: '#7A5A00' },
};

export default function Warnings() {
  const [cycloneOnly, setCycloneOnly] = useState(false);
  const alerts = useLive(() => api.alerts(cycloneOnly), { interval: 120000, deps: [cycloneOnly] });
  const bulletins = useLive(api.bulletins, { interval: 300000 });
  const advisory = bulletins.data?.jtwc_advisory;

  return (
    <div className="grid gap-6">
      <header className="max-w-[70ch]">
        <h1 className="display text-[clamp(2rem,3.4vw,2.75rem)]">Warnings</h1>
        <p className="mt-3 text-lg text-ink-2">
          Official public alerts from India's Common Alerting Protocol system (NDMA SACHET), where IMD, state disaster
          authorities and INCOIS publish warnings, plus the latest IMD and JTWC bulletins.
        </p>
      </header>

      <Section title="IMD bulletins in force">
        {!bulletins.data ? <Skeleton className="h-16 w-full" /> : (
          <ul className="grid gap-2">
            {bulletins.data.links.map((b) => (
              <li key={b.label} className="flex flex-wrap items-baseline gap-x-3">
                <a className="link font-medium" href={b.url} target="_blank" rel="noreferrer">{b.label}</a>
                <span className="text-sm text-ink-3">{b.no_cyclone ? 'IMD reports no cyclone for this product' : 'Current issue (PDF)'}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {advisory && (
        <Section title="JTWC Indian Ocean advisory" aside={<span className="text-sm text-ink-3">Issued {advisory.issued}</span>}>
          <pre className="max-w-full overflow-x-auto whitespace-pre-wrap rounded-md border border-rule bg-sheet p-4 text-sm leading-relaxed">{advisory.north_indian_ocean}</pre>
        </Section>
      )}

      <Section title="Public alerts from NDMA SACHET" aside={
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cycloneOnly} onChange={(e) => setCycloneOnly(e.target.checked)} className="h-4 w-4 accent-sea" />
          Only cyclone, coastal and sea alerts
        </label>
      }>
        {alerts.error && !alerts.data && <Notice tone="error" title="Could not load alerts">{alerts.error.message}</Notice>}
        {!alerts.data ? <Skeleton className="h-40 w-full" /> : alerts.data.items.length === 0 ? (
          <Notice tone="empty" title={cycloneOnly ? 'No cyclone, coastal or sea alerts right now' : 'No alerts right now'}>
            {cycloneOnly ? 'Turn the filter off to see all current weather alerts across India.' : null}
          </Notice>
        ) : (
          <ul className="divide-y divide-rule">
            {alerts.data.items.map((a) => {
              const sev = SEVERITY[a.cap?.severity];
              return (
                <li key={a.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="max-w-[80ch] font-medium">{a.title}</p>
                    {sev && <span className="rounded px-2 py-0.5 text-sm font-semibold" style={{ background: sev.bg, color: sev.fg }}>{a.cap.severity}</span>}
                  </div>
                  <p className="mt-1 text-sm text-ink-3">
                    {[a.cap?.sender, a.cap?.area, `sent ${timeAgo(a.sent)}`, a.cap?.expires && `expires ${formatIST(a.cap.expires)}`].filter(Boolean).join('; ')}
                  </p>
                  {a.cap?.instruction && <p className="mt-1 text-sm">{a.cap.instruction}</p>}
                  <a className="link mt-1 inline-block text-sm" href={a.cap_url} target="_blank" rel="noreferrer">Original CAP alert</a>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
