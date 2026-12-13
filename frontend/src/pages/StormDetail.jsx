import { Link, useParams } from 'react-router-dom';
import ChartMap, { MapLegend } from '../components/ChartMap';
import { ClassChip, Notice, Section, Skeleton, Stat, StatusChip, SourceTag } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { fmt, formatDay, formatIST, latLon } from '../lib/format';

function Environment({ env }) {
  if (!env) return <Notice tone="empty" title="No ocean data for this position" />;
  const verdict = (ok) => (ok ? 'favours strengthening' : 'works against strengthening');
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        <Stat label="Sea surface temperature" value={fmt(env.sst_c, '°C', 1)} note={env.sst_c != null ? verdict(env.favourable_sst) : null} />
        <Stat label="Wind shear, 200–850 hPa" value={fmt(env.shear_kt, 'kt', 0)} note={env.shear_kt != null ? verdict(env.favourable_shear) : null} />
        <Stat label="Mid-level humidity" value={fmt(env.rh700_pct, '%')} note="at 700 hPa" />
        <Stat label="Wave height" value={fmt(env.wave_height_m, 'm', 1)} />
        <Stat label="Surface pressure" value={fmt(env.pressure_hpa, 'hPa', 0)} note="model grid, not storm centre" />
        <Stat label="Surface wind" value={fmt(env.wind_kmh, 'km/h', 0)} note="model grid, not storm centre" />
      </dl>
      <p className="mt-4 text-sm text-ink-3">Open-Meteo model analysis at {latLon(env.lat, env.lon)}, valid {formatIST(env.time + 'Z')}.</p>
    </div>
  );
}

function AiForecast({ ai }) {
  if (!ai) {
    return (
      <Notice tone="empty" title="No AI forecast for this storm">
        VAYU runs its track model only for active storms with at least four observed positions and a known intensity.
      </Notice>
    );
  }
  return (
    <div>
      <p className="max-w-[70ch] text-ink-2">{ai.disclaimer}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="data-table min-w-[520px]">
          <thead><tr><th>Lead time</th><th>Position</th><th>Wind</th><th>Uncertainty</th></tr></thead>
          <tbody>
            {ai.forecast.filter((p) => p.lead_hours).map((p) => (
              <tr key={p.lead_hours}><td>+{p.lead_hours} h</td><td>{latLon(p.lat, p.lon)}</td><td className="num">{fmt(p.wind * 1.852, 'km/h')}</td><td className="num">±{fmt(p.uncertainty_radius_km, 'km')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-ink-3">{ai.model}, version {ai.model_version}. Inputs: track from {ai.inputs.track}, intensity from {ai.inputs.intensity}, SST from {ai.inputs.sst}.</p>
    </div>
  );
}

export default function StormDetail() {
  const { id } = useParams();
  const { data: s, error, loading } = useLive(() => api.storm(id), { interval: 60000, deps: [id] });
  const ledger = useLive(() => api.ledger(200), { interval: 0, deps: [id] });

  if (error && !s) {
    return (
      <Notice tone="error" title={error.status === 404 ? `${id.toUpperCase()} is not in the live feed` : 'Could not load this storm'}
        action={<Link className="btn btn-quiet" to="/storms">See all storms</Link>}>
        {error.status === 404 ? 'VAYU keeps storms from the last 60 days. Older storms are not shown here.' : error.message}
      </Notice>
    );
  }
  if (loading || !s) return <div className="grid gap-4"><Skeleton className="h-12 w-72" /><Skeleton className="h-[480px] w-full" /></div>;

  const name = s.name[0] + s.name.slice(1).toLowerCase();
  const observed = s.track.filter((p) => !p.is_forecast);
  const forecast = s.track.filter((p) => p.is_forecast);
  const records = (ledger.data?.blocks || []).filter((b) => JSON.stringify(b.payload).toUpperCase().includes(s.name));

  return (
    <div className="grid gap-6">
      <div className="pb-2">
        <Link to="/storms" className="link text-sm">All storms</Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="display text-[clamp(2.4rem,5vw,3.6rem)]">{name}</h1>
          <StatusChip status={s.status} />
        </div>
        <p className="mt-2 text-lg text-ink-2">
          {[s.official_stage && `IMD stage: ${s.official_stage}`, s.basin, s.active_from && `${formatDay(s.active_from)} to ${formatDay(s.active_to)}`].filter(Boolean).join('. ')}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
        <div className="panel p-3">
          <ChartMap storms={[s]} fit="storms" height={520} frame="rounded-xl" label={`Track of ${name}`} />
          <div className="px-2 pb-1"><MapLegend showAi={!!s.ai_forecast} showForecast={forecast.length > 0} /></div>
        </div>
        <div className="panel grid content-start gap-6 p-5 sm:p-6">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
            <Stat label="Current wind" value={fmt(s.intensity.wind_kmh, 'km/h')} note={s.intensity.gust_kmh ? `gusts ${s.intensity.gust_kmh} km/h` : null} />
            <Stat label="Peak wind" value={fmt(s.intensity.peak_wind_kmh, 'km/h')} />
            <Stat label="Pressure" value={fmt(s.intensity.pressure_hpa, 'hPa')} />
            <Stat label="Dvorak T-number" value={s.intensity.dvorak_t ? `T${s.intensity.dvorak_t}` : '—'} />
          </dl>
          <div className="grid gap-2">
            {s.intensity.category?.name && <p>Now: <ClassChip category={s.intensity.category} /></p>}
            {s.intensity.peak_category?.name && <p>Peak: <ClassChip category={s.intensity.peak_category} /></p>}
            <p className="text-sm text-ink-3">Class from wind speed on the IMD scale. Sources report 1-minute winds, so the class can read one step higher than IMD's official one.</p>
          </div>
          <div className="text-sm">
            <p className="text-ink-3">Last position</p>
            <p>{latLon(s.position.lat, s.position.lon)} from <SourceTag id={s.position.source} />{s.position.time ? `, ${formatIST(s.position.time)}` : ''}</p>
            {s.movement && <p className="mt-1">Moving toward {s.movement.direction_deg}° at {s.movement.speed_kmh} km/h</p>}
            {s.affected && <p className="mt-1">Countries affected: {s.affected}</p>}
          </div>
        </div>
      </div>

      {Object.entries(s.official).length > 0 && (
        <Section title="Official IMD bulletins">
          <div className="grid gap-6 md:grid-cols-2">
            {Object.entries(s.official).map(([label, b]) => (
              <article key={label}>
                <h3 className="font-semibold">{b.bulletin_number || label}</h3>
                <p className="text-sm text-ink-3">{b.issued_ist || b.issued_utc}</p>
                <p className="mt-2 leading-relaxed">{b.subject}</p>
                {b.warnings && <p className="mt-2 text-sm leading-relaxed text-ink-2">{b.warnings.slice(0, 500)}{b.warnings.length > 500 ? '…' : ''}</p>}
                <a className="link mt-2 inline-block text-sm" href={b.url} target="_blank" rel="noreferrer">Open bulletin PDF</a>
              </article>
            ))}
          </div>
        </Section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Ocean and atmosphere around the storm"><Environment env={s.environment} /></Section>
        <Section title="VAYU AI track forecast"><AiForecast ai={s.ai_forecast} /></Section>
      </div>

      <Section title="Track positions" aside={<span className="text-sm text-ink-3">{observed.length} observed, {forecast.length} forecast</span>}>
        {s.track.length ? (
          <div className="max-h-[420px] overflow-auto">
            <table className="data-table">
              <thead className="sticky top-0 bg-paper"><tr><th>Fix</th><th>Time (UTC)</th><th>Position</th><th>Type</th></tr></thead>
              <tbody>
                {s.track.map((p, i) => (
                  <tr key={i}><td className="num">{i + 1}</td><td>{p.label || p.time}</td><td>{latLon(p.lat, p.lon)}</td><td>{p.is_forecast ? 'Forecast' : 'Observed'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Notice tone="empty" title="Track not available yet">GDACS track geometry is still loading or was not published for this storm.</Notice>}
      </Section>

      <Section title="Sealed records" aside={<Link className="link text-sm" to="/ledger">Open the ledger</Link>}>
        {records.length ? (
          <ul className="grid gap-3">
            {records.map((b) => (
              <li key={b.height} className="flex flex-wrap items-baseline gap-x-3">
                <Link className="link num" to={`/ledger#block-${b.height}`}>Block {b.height}</Link>
                <span>{b.title}</span>
                <span className="text-sm text-ink-3">{formatIST(b.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-ink-2">No ledger records mention this storm yet.</p>}
      </Section>

      <Section title="Sources">
        <ul className="grid gap-1">
          {s.links.map((l) => <li key={l.url}><a className="link" href={l.url} target="_blank" rel="noreferrer">{l.label}</a></li>)}
        </ul>
      </Section>
    </div>
  );
}
