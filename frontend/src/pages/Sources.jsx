import { useState } from 'react';
import { Notice, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { timeAgo } from '../lib/format';

const ROLE = {
  imd: 'The official cyclone warning centre for the Bay of Bengal and Arabian Sea. VAYU reads its National and RSMC bulletins and treats them as the final word.',
  jtwc: 'US military warning centre. Its six-hourly warnings give storm position, winds and a five-day forecast, and its daily advisory flags disturbances before they become cyclones.',
  gdacs: 'UN and European Commission alert system. Gives every cyclone worldwide an alert level and a track, which is how new storms enter VAYU automatically.',
  sachet: "India's Common Alerting Protocol platform run by NDMA. IMD, state disaster authorities and INCOIS publish their public warnings here.",
  'open-meteo': 'Open weather and marine model data (ECMWF, NOAA, DWD). Gives sea temperature, wind shear and waves around each storm.',
  news: 'Headlines from Indian and regional media, for context only.',
};

export default function Sources({ officer = false }) {
  const { data, error, reload } = useLive(api.sources, { interval: 30000 });
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const fetchNow = async () => {
    setFetching(true); setFetchError(null);
    try { await api.refresh(); setTimeout(() => { reload(); setFetching(false); }, 5000); }
    catch (e) { setFetchError(e.message); setFetching(false); }
  };
  return (
    <div className="grid gap-6">
      <header className="max-w-[70ch]">
        <h1 className="display text-[clamp(2rem,3.4vw,2.75rem)]">Data sources</h1>
        <p className="mt-3 text-lg text-ink-2">
          VAYU invents nothing. Each value on this site comes from one of these sources, checked on its own schedule.
          When a source is down, VAYU keeps its last good data and says so.
        </p>
        {officer && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button className="btn" onClick={fetchNow} disabled={fetching}>{fetching ? 'Fetching…' : 'Fetch all sources now'}</button>
            {fetchError && <span className="text-danger-ink">{fetchError}</span>}
          </div>
        )}
      </header>
      {error && !data && <Notice tone="error" title="Could not reach the VAYU server">{error.message}</Notice>}
      {!data ? <Skeleton className="h-64 w-full" /> : (
        <ul className="panel divide-y divide-rule px-5 sm:px-6">
          {data.sources.map((s) => (
            <li key={s.id} className="grid gap-2 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] md:gap-8">
              <div>
                <a className="font-semibold hover:underline" href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
              </div>
              <p className="max-w-[70ch] text-ink-2">{ROLE[s.id]}</p>
              <div className="text-sm md:text-right">
                <p className="flex items-center gap-2 font-medium md:justify-end">
                  <span aria-hidden className={`h-2 w-2 rounded-full ${s.status === 'ONLINE' ? 'bg-ok' : s.status === 'PENDING' ? 'bg-ink-3' : 'bg-danger'}`} />
                  {s.status === 'ONLINE' ? 'Working' : s.status === 'PENDING' ? 'Not checked yet' : 'Not responding'}
                </p>
                <p className="text-ink-3">Last good data {timeAgo(s.last_success)}</p>
                {s.latency_ms != null && <p className="text-ink-3">Answered in {(s.latency_ms / 1000).toFixed(1)} s</p>}
                {s.status === 'ERROR' && s.error && <p className="mt-1 max-w-[32ch] text-danger-ink md:ml-auto">{s.error}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
