import { Link, useNavigate } from 'react-router-dom';
import { CircleMarker, Tooltip } from 'react-leaflet';
import ChartMap, { MapLegend } from '../components/ChartMap';
import { ClassChip, Notice, Section, Skeleton, Stat, StatusChip, SourceTag } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { fmt, formatDay, formatIST, latLon, timeAgo } from '../lib/format';
import { situation } from '../lib/situation';

function OceanLayer({ points }) {
  const color = (t) => (t >= 29 ? '#E11D48' : t >= 28 ? '#F97316' : t >= 26.5 ? '#EAB308' : '#94A3B8');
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
  const sit = storms.data ? situation(list, { syncing: storms.data.syncing }) : null;
  const lead = sit?.lead;
  const nationalBulletin = bulletins.data?.latest?.find((b) => b.label === 'National Bulletin') || bulletins.data?.latest?.[0];
  const accent = { danger: '#E11D48', watch: '#EAB308', calm: '#2E5BFF' }[sit?.tone || 'calm'];

  const ledger = useLive(() => api.ledger(1), { interval: 300000 });
  const sealed = ledger.data?.blocks?.[0] ? ledger.data.blocks[0].height + 1 : null;
  const o = overview.data;
  const SEA = { danger: 'A cyclone is active', watch: 'Watching a weakening system', calm: 'All clear' };

  return (
    <div className="grid gap-6">
      <section className="relative overflow-hidden rounded-[28px] bg-night text-white" aria-label="Live situation">
        <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="relative z-10 flex flex-col gap-7 p-7 sm:p-10">
            <p className="flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[13px] font-medium text-[#CBD5E1]">
              <span aria-hidden className="live-dot h-2 w-2 rounded-full" style={{ background: accent }} />
              {sit ? SEA[sit.tone] : 'Connecting'}, North Indian Ocean, {formatIST(new Date(), { time: false })}
            </p>
            {storms.error && !storms.data ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5" role="status">
                <p className="font-semibold">Waking the VAYU server…</p>
                <p className="mt-1 text-[15px] text-[#CBD5E1]">
                  When nobody has visited for a while the server sleeps, and starting it takes up to a minute or two.
                  This page keeps trying by itself.
                </p>
                <p className="mt-2 text-[13px] text-[#64748B]">Last attempt: {storms.error.message}</p>
              </div>
            ) : !sit ? (
              <div className="grid gap-3"><span className="h-12 w-full animate-pulse rounded-xl bg-white/10" /><span className="h-12 w-2/3 animate-pulse rounded-xl bg-white/10" /></div>
            ) : (
              <h1 className="display text-[clamp(2.1rem,3.9vw,3.4rem)]">{sit.headline}</h1>
            )}
            {o?.syncing && <p className="text-[#94A3B8]">Fetching the first round of data from IMD, JTWC and GDACS…</p>}

            {lead && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip status={lead.status} />
                  {lead.official_stage && <span className="text-[15px] text-[#CBD5E1]">IMD: {lead.official_stage}</span>}
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:grid-cols-4 lg:grid-cols-2 [&_dt]:text-[#94A3B8] [&_dd]:text-white">
                  <Stat label="Sustained wind" value={fmt(lead.intensity.wind_kmh, 'km/h')} note={lead.intensity.gust_kmh ? `gusts ${lead.intensity.gust_kmh}` : null} />
                  <Stat label="Pressure" value={fmt(lead.intensity.pressure_hpa, 'hPa')} />
                  <Stat label="Dvorak" value={lead.intensity.dvorak_t ? `T${lead.intensity.dvorak_t}` : '—'} />
                  <Stat label="Peak" value={fmt(lead.intensity.peak_wind_kmh, 'km/h')} />
                </dl>
                <p className="-mt-3 text-[13px] text-[#94A3B8]">
                  Intensity from <SourceTag id={lead.intensity.source} />, position {latLon(lead.position.lat, lead.position.lon)} from <SourceTag id={lead.position.source} />.
                </p>
              </>
            )}
            <div className="mt-auto flex flex-wrap gap-3">
              {lead && <Link className="btn btn-on-dark" to={`/storms/${lead.id}`}>Track {lead.name[0] + lead.name.slice(1).toLowerCase()}</Link>}
              <Link className="btn border-white/15 bg-white/5 text-white shadow-none hover:!bg-white/10" to="/warnings">Official warnings</Link>
            </div>
            {o?.disturbance_watch && (
              <p className="text-[#CBD5E1]">JTWC is monitoring a tropical disturbance. <Link className="text-cyan underline" to="/warnings">See advisories</Link></p>
            )}
          </div>

          <div className="relative min-h-[420px] lg:min-h-[640px]">
            <div className="absolute inset-0">
              <ChartMap storms={list} height="100%" theme="dark" frame="" onSelect={(id) => navigate(`/storms/${id}`)}>
                {ocean.data?.points && <OceanLayer points={ocean.data.points} />}
              </ChartMap>
            </div>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[500] hidden w-24 bg-gradient-to-r from-night to-transparent lg:block" />
            <div className="absolute inset-x-4 bottom-7 z-[500] rounded-xl border border-white/10 bg-night/85 px-4 py-2.5 backdrop-blur">
              <MapLegend dark showForecast showAi={list.some((s) => s.ai_forecast)} />
              <p className="mt-1 text-[12px] text-[#64748B]">Shaded dots: sea surface temperature (Open-Meteo). Cyclones need about 26.5 °C.</p>
            </div>
          </div>
        </div>
      </section>

      <dl className="panel grid divide-y divide-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-6">
          <dt className="text-sm font-semibold">Live data fusion</dt>
          <dd className="mt-1 text-[15px] text-ink-2">IMD, JTWC, GDACS, NDMA SACHET and Open-Meteo, merged with IMD as the final word.</dd>
          <dd className="num mt-4 font-display text-2xl font-semibold">{o ? `${o.sources_online} of ${o.sources_total}` : '…'} <span className="text-sm font-normal text-ink-3">sources answering</span></dd>
        </div>
        <div className="p-6">
          <dt className="text-sm font-semibold">AI analysis</dt>
          <dd className="mt-1 text-[15px] text-ink-2">Storm centre detection, Dvorak pattern classification and a GRU track forecast with an uncertainty cone.</dd>
          <dd className="num mt-4 font-display text-2xl font-semibold">3 <span className="text-sm font-normal text-ink-3">models in production</span></dd>
        </div>
        <div className="p-6">
          <dt className="text-sm font-semibold">Tamper-proof ledger</dt>
          <dd className="mt-1 text-[15px] text-ink-2">Every bulletin and warning is sealed into a SHA-256 hash chain that anyone can verify.</dd>
          <dd className="num mt-4 font-display text-2xl font-semibold">{sealed ?? '…'} <span className="text-sm font-normal text-ink-3"><Link className="link" to="/ledger">sealed records</Link></span></dd>
        </div>
      </dl>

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

      <div className="grid gap-6 lg:grid-cols-2">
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
