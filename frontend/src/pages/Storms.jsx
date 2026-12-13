import { Link, useNavigate } from 'react-router-dom';
import ChartMap, { MapLegend } from '../components/ChartMap';
import { ClassChip, Notice, Skeleton, StatusChip } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { fmt, formatDay } from '../lib/format';

export default function Storms() {
  const navigate = useNavigate();
  const { data, error } = useLive(api.storms, { interval: 60000 });
  const storms = data?.storms || [];

  return (
    <div className="grid gap-8">
      <header className="max-w-[70ch]">
        <h1 className="display text-[clamp(2rem,4vw,3rem)]">Storms in the last 60 days</h1>
        <p className="mt-3 text-lg text-ink-2">
          Every depression and cyclone over the Bay of Bengal and Arabian Sea, combined from IMD, JTWC and GDACS.
          New storms appear here as soon as one of those agencies reports them.
        </p>
      </header>
      {error && !data && <Notice tone="error" title="Could not load storms">{error.message}</Notice>}
      <ChartMap storms={storms} height={480} onSelect={(id) => navigate(`/storms/${id}`)} />
      <MapLegend />
      {!data ? <Skeleton className="h-40 w-full" /> : storms.length === 0 ? (
        <Notice tone="empty" title="No storms in the last 60 days">The North Indian Ocean has been quiet. This page updates by itself when a new system forms.</Notice>
      ) : (
        <ul className="grid gap-0">
          {storms.map((s) => (
            <li key={s.id} className="rule-top grid gap-3 py-5 md:grid-cols-[1.2fr_1fr_1fr_1fr] md:items-center">
              <div>
                <Link className="text-xl font-semibold hover:underline" to={`/storms/${s.id}`}>{s.name}</Link>
                <p className="text-sm text-ink-3">{s.basin}, {formatDay(s.active_from)} to {formatDay(s.active_to)}</p>
              </div>
              <div><StatusChip status={s.status} /></div>
              <div><ClassChip category={s.intensity.peak_category} /></div>
              <div className="num">Peak {fmt(s.intensity.peak_wind_kmh, 'km/h')}, {s.track.length} track points</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
