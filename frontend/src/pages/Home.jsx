import { Link, useNavigate } from 'react-router-dom';
import { CircleMarker, Tooltip } from 'react-leaflet';
import ChartMap, { MapLegend } from '../components/ChartMap';
import { ClassChip, Notice, Section, Skeleton, Stat, StatusChip, SourceTag } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { fmt, formatDay, formatIST, latLon, timeAgo } from '../lib/format';
import { situation } from '../lib/situation';

function OceanLayer({ points }) {
  const color = (t) => (t >= 29 ? '#C8322B' : t >= 28 ? '#E8772E' : t >= 26.5 ? '#F2C230' : '#7E97A4');
  return points.map((p) => (
    <CircleMarker key={`${p.lat},${p.lon}`} center={[p.lat, p.lon]} radius={6}
      pathOptions={{ stroke: false, fillColor: color(p.sst_c), fillOpacity: 0.28 }}>
      <Tooltip>{`Sea surface ${p.sst_c} °C, waves ${p.wave_height_m ?? '—'} m`}</Tooltip>
    </CircleMarker>
  ));
}

export default function Home() {
  const navigate = useNavigate();
  const storms = useLive(api.storms, { interval: 60000 });
  const overview = useLive(api.overview, { interval: 60000 });
  const bulletins = useLive(api.bulletins, { interval: 300000 });
  const alerts = useLive(() => api.alerts(true), { interval: 120000 });
  const news = useLive(api.news, { interval: 600000 });
  const ocean = useLive(api.ocean, { interval: 1800000 });

  const list = storms.data?.storms || [];
  const sit = storms.data ? situation(list) : null;
  const lead = sit?.lead;
  const nationalBulletin = bulletins.data?.latest?.find((b) => b.label === 'National Bulletin') || bulletins.data?.latest?.[0];
  const accent = { danger: '#C8322B', watch: '#F2C230', calm: '#0B6E79' }[sit?.tone || 'calm'];

  return (
    <div className="grid gap-12">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <p className="mb-4 flex items-center gap-2 text-ink-2">
            <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: accent }} />
            North Indian Ocean, {formatIST(new Date(), { time: false })}
          </p>
          {storms.error && !storms.data ? (
            <Notice tone="error" title="Live data is unavailable">{storms.error.message}</Notice>
          ) : !sit ? (
            <div className="grid gap-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-3/4" /></div>
          ) : (
            <h1 className="display text-[clamp(2rem,3.8vw,3.1rem)]">{sit.headline}</h1>
          )}
          {overview.data?.syncing && <p className="mt-4 text-ink-2">Fetching the first round of data from IMD, JTWC and GDACS…</p>}

          {lead && (
            <div className="mt-8">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={lead.status} />
                {lead.official_stage && <span className="text-ink-2">IMD: {lead.official_stage}</span>}
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                <Stat label="Sustained wind" value={fmt(lead.intensity.wind_kmh, 'km/h')} note={lead.intensity.gust_kmh ? `gusts ${lead.intensity.gust_kmh}` : null} />
                <Stat label="Pressure" value={fmt(lead.intensity.pressure_hpa, 'hPa')} />
                <Stat label="Dvorak" value={lead.intensity.dvorak_t ? `T${lead.intensity.dvorak_t}` : '—'} />
                <Stat label="Peak this storm" value={fmt(lead.intensity.peak_wind_kmh, 'km/h')} />
              </dl>
              <p className="mt-5 text-sm text-ink-3">
                Intensity from <SourceTag id={lead.intensity.source} />, position {latLon(lead.position.lat, lead.position.lon)} from <SourceTag id={lead.position.source} />.
              </p>
              <Link className="btn mt-6" to={`/storms/${lead.id}`}>Open {lead.name[0] + lead.name.slice(1).toLowerCase()} details</Link>
            </div>
          )}
          {overview.data?.disturbance_watch && (
            <p className="mt-6 text-ink-2">JTWC is monitoring a tropical disturbance in the North Indian Ocean. <Link className="link" to="/warnings">See advisories</Link></p>
          )}
        </div>

        <div>
          <ChartMap storms={list} height={560} onSelect={(id) => navigate(`/storms/${id}`)}>
            {ocean.data?.points && <OceanLayer points={ocean.data.points} />}
          </ChartMap>
          <MapLegend showForecast showAi={list.some((s) => s.ai_forecast)} />
          <p className="mt-1 text-sm text-ink-3">Shaded dots show sea surface temperature from Open-Meteo. Cyclones need about 26.5 °C or warmer.</p>
        </div>
      </div>

      <Section title="Latest IMD bulletin" aside={nationalBulletin && <a className="link text-sm" href={nationalBulletin.url} target="_blank" rel="noreferrer">Read the full PDF</a>}>
        {bulletins.loading && !bulletins.data ? <Skeleton className="h-16 w-full" /> : nationalBulletin ? (
          <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div>
              <p className="text-lg leading-relaxed">{nationalBulletin.subject}</p>
              {nationalBulletin.warnings && <p className="mt-3 max-w-[75ch] leading-relaxed text-ink-2">{nationalBulletin.warnings.slice(0, 600)}{nationalBulletin.warnings.length > 600 ? '…' : ''}</p>}
            </div>
            <dl className="grid content-start gap-3 text-sm">
              <div><dt className="text-ink-3">Bulletin</dt><dd>{nationalBulletin.bulletin_number || nationalBulletin.label}</dd></div>
              <div><dt className="text-ink-3">Issued</dt><dd>{nationalBulletin.issued_ist || nationalBulletin.issued_utc || '—'}</dd></div>
              <div><dt className="text-ink-3">Issued by</dt><dd>IMD Regional Specialised Meteorological Centre, New Delhi</dd></div>
            </dl>
          </div>
        ) : (
          <Notice tone="empty" title="IMD has no cyclone bulletin in force">IMD publishes bulletins when a depression or cyclone forms over the North Indian Ocean.</Notice>
        )}
      </Section>

      <Section title="Storms this season" aside={<Link className="link text-sm" to="/storms">All storms</Link>}>
        {list.length === 0 ? (
          storms.data ? <Notice tone="empty" title="No storms recorded in the last 60 days" /> : <Skeleton className="h-24 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[640px]">
              <thead><tr><th>Name</th><th>Status</th><th>Peak strength</th><th>Peak wind</th><th>Active</th><th>Sources</th></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td><Link className="link font-semibold" to={`/storms/${s.id}`}>{s.name}</Link><div className="text-sm text-ink-3">{s.basin}</div></td>
                    <td><StatusChip status={s.status} /></td>
                    <td><ClassChip category={s.intensity.peak_category} /></td>
                    <td className="num">{fmt(s.intensity.peak_wind_kmh, 'km/h')}</td>
                    <td className="text-sm">{formatDay(s.active_from)} to {formatDay(s.active_to)}</td>
                    <td className="text-sm text-ink-2">{s.sources.map((x) => x.toUpperCase()).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-12 lg:grid-cols-2">
        <Section title="Government warnings" aside={<Link className="link text-sm" to="/warnings">All warnings</Link>}>
          {alerts.data ? (alerts.data.items.length ? (
            <ul className="grid gap-4">
              {alerts.data.items.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <p className="font-medium">{a.title}</p>
                  <p className="text-sm text-ink-3">{a.cap?.sender || 'NDMA SACHET'}, {timeAgo(a.sent)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Notice tone="empty" title="No cyclone or sea warnings right now">
              None of the latest alerts on NDMA's SACHET system concern cyclones, coasts or the sea.
            </Notice>
          )) : <Skeleton className="h-20 w-full" />}
        </Section>

        <Section title="In the news" aside={<span className="text-sm text-ink-3">via Google News</span>}>
          {news.data ? (news.data.items.length ? (
            <ul className="grid gap-4">
              {news.data.items.slice(0, 5).map((n) => (
                <li key={n.url}>
                  <a className="font-medium hover:underline" href={n.url} target="_blank" rel="noreferrer">{n.title}</a>
                  <p className="text-sm text-ink-3">{n.publisher}, {timeAgo(n.published)}</p>
                </li>
              ))}
            </ul>
          ) : <Notice tone="empty" title="No cyclone news this week" />) : <Skeleton className="h-20 w-full" />}
        </Section>
      </div>
    </div>
  );
}
