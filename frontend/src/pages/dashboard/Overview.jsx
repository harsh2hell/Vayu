import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ClassChip, Notice, Section, Skeleton, Stat, StatusChip } from '../../components/ui';
import { api } from '../../lib/api';
import { useLive } from '../../lib/useLive';
import { fmt, formatIST, latLon, timeAgo } from '../../lib/format';
import { situation } from '../../lib/situation';
import { getWebsiteUrl, toPortalPath } from '../../utils/domain';

const KIND = {
  OFFICIAL_BULLETIN: 'IMD bulletin',
  GDACS_ALERT: 'GDACS alert',
  JTWC_WARNING: 'JTWC warning',
  CAP_ALERT: 'Government alert',
  VAYU_WARNING: 'VAYU warning',
};

function RefreshButton({ onDone }) {
  const [state, setState] = useState({ busy: false, error: null });
  const run = async () => {
    setState({ busy: true, error: null });
    try {
      await api.refresh();
      setTimeout(() => { onDone(); setState({ busy: false, error: null }); }, 5000);
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  };
  return (
    <span className="flex items-center gap-3">
      {state.error && <span className="text-sm text-danger-ink">{state.error}</span>}
      <button className="btn btn-quiet py-1.5" onClick={run} disabled={state.busy}>{state.busy ? 'Fetching…' : 'Fetch all sources now'}</button>
    </span>
  );
}

function PointCheck() {
  const [pt, setPt] = useState({ lat: '15', lon: '88' });
  const [res, setRes] = useState({ busy: false, data: null, error: null });
  const run = async (e) => {
    e.preventDefault();
    setRes({ busy: true, data: null, error: null });
    try { setRes({ busy: false, data: await api.environment(Number(pt.lat), Number(pt.lon)), error: null }); }
    catch (err) { setRes({ busy: false, data: null, error: err.message }); }
  };
  const d = res.data;
  return (
    <div className="grid gap-5">
      <form onSubmit={run} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5"><span className="text-sm font-medium">Latitude °N</span>
          <input className="field w-28" type="number" step="0.1" min="-10" max="30" required value={pt.lat} onChange={(e) => setPt({ ...pt, lat: e.target.value })} /></label>
        <label className="grid gap-1.5"><span className="text-sm font-medium">Longitude °E</span>
          <input className="field w-28" type="number" step="0.1" min="40" max="100" required value={pt.lon} onChange={(e) => setPt({ ...pt, lon: e.target.value })} /></label>
        <button className="btn" disabled={res.busy}>{res.busy ? 'Checking…' : 'Check conditions'}</button>
      </form>
      {res.error && <Notice tone="error" title="Conditions are unavailable">{res.error}</Notice>}
      {d && (
        <div className="grid gap-3">
          <p className={d.favourable_sst && d.favourable_shear ? 'font-semibold text-alert-ink' : 'text-ink-2'}>
            {d.favourable_sst && d.favourable_shear
              ? 'Warm sea and weak wind shear: a storm here could strengthen.'
              : d.favourable_sst
                ? 'The sea is warm enough, but strong wind shear would tear a storm apart.'
                : 'The sea is too cool to feed a cyclone.'}
          </p>
          <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            <Stat label="Sea surface" value={fmt(d.sst_c, '°C', 1)} note={d.favourable_sst ? '26.5 °C or warmer' : 'below 26.5 °C'} />
            <Stat label="Wind shear" value={fmt(d.shear_kt, 'kt')} note={d.favourable_shear ? 'weak' : 'strong'} />
            <Stat label="Surface wind" value={fmt(d.wind_kmh, 'km/h')} note={`gusts ${fmt(d.gust_kmh)}`} />
            <Stat label="Waves" value={fmt(d.wave_height_m, 'm', 1)} note={fmt(d.pressure_hpa, 'hPa')} />
          </dl>
          <p className="text-sm text-ink-3">Open-Meteo model analysis for {latLon(d.lat, d.lon)}, valid {formatIST(`${d.time}:00Z`)}.</p>
        </div>
      )}
    </div>
  );
}

export default function Overview() {
  const overview = useLive(api.overview, { interval: 30000 });
  const sources = useLive(api.sources, { interval: 30000 });
  const ledger = useLive(() => api.ledger(6), { interval: 60000 });
  const o = overview.data;
  const sit = o ? situation(o.storms, { syncing: o.syncing }) : null;
  const reload = () => { overview.reload(); sources.reload(); ledger.reload(); };

  return (
    <div className="grid gap-6">
      <header className="grid gap-4 pb-2">
        <p className="text-ink-2">Duty overview, {formatIST(new Date())}</p>
        {overview.error && !o ? <Notice tone="error" title="The VAYU server is not answering">{overview.error.message}</Notice>
          : !sit ? <Skeleton className="h-12 w-3/4" />
            : <h1 className="display max-w-[26ch] text-[clamp(1.9rem,3.4vw,2.75rem)]">{sit.headline}</h1>}
        <div className="flex flex-wrap gap-3">
          <Link className="btn" to={toPortalPath('issue')}>Issue a warning</Link>
          <Link className="btn btn-quiet" to={toPortalPath('ai')}>Analyse a satellite image</Link>
        </div>
      </header>

      {o && (
        <dl className="panel grid grid-cols-2 gap-6 p-6 md:grid-cols-4">
          <Stat label="Active storms" value={o.active_count} note={`${o.storms.length} in the last 60 days`} />
          <Stat label="Cyclone alerts from government" value={o.cyclone_alerts} note="NDMA SACHET" />
          <Stat label="Disturbance watch" value={o.disturbance_watch ? 'Yes' : 'None'} note="JTWC daily advisory" />
          <Stat label="Sources answering" value={`${o.sources_online} of ${o.sources_total}`} note={`updated ${timeAgo(o.updated_at)}`} />
        </dl>
      )}

      <Section title="Storms in the last 60 days">
        {!o ? <Skeleton className="h-24 w-full" /> : o.storms.length === 0 ? <p className="text-ink-2">No storms in the last 60 days.</p> : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[720px]">
              <thead><tr><th>Storm</th><th>Status</th><th>Strongest</th><th>Wind now</th><th>Last position</th><th>Sources</th></tr></thead>
              <tbody>
                {o.storms.map((s) => (
                  <tr key={s.id}>
                    <td><a className="link font-semibold" href={getWebsiteUrl(`/storms/${s.id}`)}>{s.name}</a></td>
                    <td><StatusChip status={s.status} /></td>
                    <td><ClassChip category={s.intensity?.peak_category} /></td>
                    <td className="num">{s.intensity?.wind_kmh != null ? `${fmt(s.intensity.wind_kmh)} km/h` : <span className="text-ink-3">—</span>}</td>
                    <td className="num">{s.position ? `${latLon(s.position.lat, s.position.lon)}, ${timeAgo(s.position.time)}` : '—'}</td>
                    <td className="text-ink-2">{(s.sources || []).map((x) => x.toUpperCase()).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Source health" aside={<RefreshButton onDone={reload} />}>
          {!sources.data ? <Skeleton className="h-24 w-full" /> : (
            <ul className="grid gap-3">
              {sources.data.sources.map((s) => (
                <li key={s.id} className="grid gap-0.5">
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-medium">
                      <span aria-hidden className={`h-2 w-2 rounded-full ${s.status === 'ONLINE' ? 'bg-ok' : s.status === 'PENDING' ? 'bg-ink-3' : 'bg-danger'}`} />
                      {s.name}
                    </span>
                    <span className="text-sm text-ink-3">{timeAgo(s.last_success)}</span>
                  </span>
                  {s.status === 'ERROR' && s.error && <span className="pl-4 text-sm text-danger-ink">Last try failed: {s.error.slice(0, 120)}</span>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Latest sealed records" aside={<Link className="link text-sm" to={toPortalPath('ledger')}>Whole ledger</Link>}>
          {!ledger.data ? <Skeleton className="h-24 w-full" /> : (
            <ul className="grid gap-3">
              {ledger.data.blocks.map((b) => (
                <li key={b.height} className="flex gap-3">
                  <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sea-wash text-xs font-semibold text-sea-deep">{b.height}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{b.title}</span>
                    <span className="block text-sm text-ink-3">{KIND[b.kind] || b.kind}, {formatIST(b.created_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Check conditions at a point">
        <p className="mb-4 max-w-[68ch] text-ink-2">Before a storm forms or when a low is drifting, check whether the sea and the upper winds would let it grow.</p>
        <PointCheck />
      </Section>
    </div>
  );
}
