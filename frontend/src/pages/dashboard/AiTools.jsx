import { useEffect, useMemo, useState } from 'react';
import { Circle, CircleMarker, Polyline, Polygon, Tooltip } from 'react-leaflet';
import ChartMap from '../../components/ChartMap';
import { Notice, Section, Skeleton, Stat } from '../../components/ui';
import { api } from '../../lib/api';
import { useLive } from '../../lib/useLive';
import { fmt, formatIST, latLon } from '../../lib/format';

function ImageAnalysis() {
  const [file, setFile] = useState(null);
  const [basin, setBasin] = useState('Bay of Bengal');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const run = async (e) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const [det, cls] = await Promise.all([api.detect(file, basin), api.classify(file, basin)]);
      setResult({ det: det.data, cls: cls.data });
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  const box = result?.det?.bounding_box;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <form onSubmit={run} className="grid content-start gap-4">
        <p className="text-ink-2">Upload a satellite image of a storm (infrared or visible, PNG or JPEG). VAYU finds the storm centre and estimates its Dvorak pattern and strength.</p>
        <label className="grid gap-1.5">
          <span className="font-medium">Satellite image</span>
          <input type="file" accept="image/png,image/jpeg" className="field" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <label className="grid gap-1.5">
          <span className="font-medium">Basin</span>
          <select className="field" value={basin} onChange={(e) => setBasin(e.target.value)}>
            <option>Bay of Bengal</option><option>Arabian Sea</option>
          </select>
        </label>
        <button className="btn w-fit" disabled={!file || busy}>{busy ? 'Analysing…' : 'Analyse image'}</button>
        {error && <Notice tone="error" title="Analysis failed">{error}</Notice>}
      </form>

      <div>
        {preview ? (
          <div className="relative w-fit max-w-full overflow-hidden rounded-md border border-rule">
            <img src={preview} alt="Uploaded satellite image" className="block max-h-[420px] max-w-full" />
            {box && (
              <div className="absolute border-2 border-danger" aria-hidden
                style={{ left: `${box.xmin * 100}%`, top: `${box.ymin * 100}%`, width: `${(box.xmax - box.xmin) * 100}%`, height: `${(box.ymax - box.ymin) * 100}%` }}>
                <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-danger"
                  style={{ left: `${((box.center_x_norm - box.xmin) / (box.xmax - box.xmin)) * 100}%`, top: `${((box.center_y_norm - box.ymin) / (box.ymax - box.ymin)) * 100}%` }} />
              </div>
            )}
          </div>
        ) : <Notice tone="empty" title="No image yet">Choose an image to see the analysis here.</Notice>}

        {result && (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="font-semibold">Centre detection</h3>
              <p className="text-sm text-ink-3">{result.det.architecture}</p>
              <dl className="mt-3 grid grid-cols-2 gap-4">
                <Stat label="Storm found" value={result.det.cyclone_detected ? 'Yes' : 'No'} note={`${fmt(result.det.confidence_percentage, '%', 1)} confidence`} />
                <Stat label="Dvorak estimate" value={result.det.dvorak_classification?.t_number || '—'} note={result.det.dvorak_classification?.category} />
              </dl>
              <p className="mt-3 text-sm text-ink-2">{result.det.geo_fix_message}</p>
            </div>
            <div>
              <h3 className="font-semibold">Cloud pattern</h3>
              <p className="text-sm text-ink-3">{result.cls.backbone}</p>
              <dl className="mt-3 grid grid-cols-2 gap-4">
                <Stat label="Pattern" value={result.cls.predicted_pattern} note={`${fmt(result.cls.confidence_percentage, '%', 1)} confidence`} />
                <Stat label="Dvorak estimate" value={result.cls.dvorak_classification?.t_number || '—'} note={result.cls.dvorak_classification?.estimated_wind_speed_kmh ? `about ${result.cls.dvorak_classification.estimated_wind_speed_kmh} km/h` : null} />
              </dl>
              <p className="mt-3 text-sm text-ink-2">{result.cls.pattern_description}</p>
            </div>
            {result.det.dvorak_classification?.t_number !== result.cls.dvorak_classification?.t_number && (
              <p className="text-sm text-ink-2 md:col-span-2">The two models estimate different strengths. They look at different features (cloud-top temperatures versus overall pattern), so a forecaster should treat both as guidance and check against IMD's satellite bulletin.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Hindcast() {
  const { data, error } = useLive(api.historicalStorms, { interval: 0 });
  const [sid, setSid] = useState(null);
  const [startIndex, setStartIndex] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState(null);

  const storms = data?.storms || [];
  const storm = storms.find((s) => s.sid === sid) || storms[0];
  // Default start: the first fix at cyclone strength (34 kt), so the model forecasts a real storm.
  const defaultIndex = (st) => {
    const i = st.track.findIndex((p) => (p.wind_kt || 0) >= 34);
    return Math.max(3, i > 0 ? i : 6);
  };
  const index = storm ? (startIndex ?? defaultIndex(storm)) : null;
  const pickStorm = (value) => { setSid(value); setStartIndex(null); setResult(null); };

  const run = async () => {
    setBusy(true); setRunError(null);
    try { setResult(await api.hindcast(storm.sid, index)); } catch (e) { setRunError(e.message); } finally { setBusy(false); }
  };

  const mapStorm = useMemo(() => storm && ({
    id: storm.sid, name: storm.name, status: 'ENDED',
    position: { lat: storm.track[index ?? 0]?.lat, lon: storm.track[index ?? 0]?.lon },
    intensity: {}, track: storm.track.map((p) => ({ ...p, is_forecast: false })),
  }), [storm, index]);

  if (error) return <Notice tone="error" title="Could not load the storm archive">{error.message}</Notice>;
  if (!data) return <Skeleton className="h-64 w-full" />;

  const errors = result?.forecast.filter((f) => f.error_km != null) || [];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <div className="grid content-start gap-4">
        <p className="text-ink-2">Pick a past cyclone and a moment in its life. The track model sees only what was known up to then, forecasts the next 72 hours, and VAYU scores it against where the storm really went.</p>
        <label className="grid gap-1.5">
          <span className="font-medium">Cyclone</span>
          <select className="field" value={storm?.sid || ''} onChange={(e) => pickStorm(e.target.value)}>
            {storms.map((s) => <option key={s.sid} value={s.sid}>{s.name} ({s.start.slice(0, 4)}), peak {s.peak_wind_kt} kt</option>)}
          </select>
        </label>
        {storm && index != null && (
          <label className="grid gap-1.5">
            <span className="font-medium">Forecast from</span>
            <input type="range" min={3} max={storm.track.length - 2} value={index} onChange={(e) => { setStartIndex(Number(e.target.value)); setResult(null); }} className="accent-sea" />
            <span className="num text-sm text-ink-2">Fix {index + 1} of {storm.track.length}: {formatIST(storm.track[index].time + 'Z')}, {latLon(storm.track[index].lat, storm.track[index].lon)}, {fmt(storm.track[index].wind_kt, 'kt')}</span>
          </label>
        )}
        <button className="btn w-fit" onClick={run} disabled={busy || !storm}>{busy ? 'Running the model…' : 'Run hindcast'}</button>
        {runError && <Notice tone="error" title="The forecast could not run">{runError}</Notice>}
        {result && (
          <div>
            <table className="data-table">
              <thead><tr><th>Lead</th><th>Forecast</th><th>Error</th></tr></thead>
              <tbody>
                {result.forecast.map((f) => (
                  <tr key={f.lead_hours}><td>+{f.lead_hours} h</td><td>{latLon(f.lat, f.lon)}</td><td className="num">{f.error_km != null ? fmt(f.error_km, 'km') : 'storm had ended'}</td></tr>
                ))}
              </tbody>
            </table>
            {errors.length > 0 && <p className="mt-3 text-sm text-ink-2">Mean error {fmt(errors.reduce((a, f) => a + f.error_km, 0) / errors.length, 'km')} over {errors.length} lead times. For comparison, IMD's official 24-hour track error has averaged under 100 km in recent years.</p>}
            <p className="mt-2 text-sm text-ink-3">{result.model}, {fmt(result.inference_ms, 'ms')}. Best track: NOAA IBTrACS.</p>
          </div>
        )}
      </div>
      <div>
        {mapStorm && (
          <ChartMap storms={[mapStorm]} fit="storms" height={520} label={`Best track of ${storm.name}`}>
            {result?.cone && <Polygon positions={result.cone} pathOptions={{ color: '#0B6E79', weight: 1, fillOpacity: 0.1, dashArray: '2 4' }} />}
            {result && <Polyline positions={[[result.start_fix.lat, result.start_fix.lon], ...result.forecast.map((f) => [f.lat, f.lon])]} pathOptions={{ color: '#0B6E79', weight: 3, dashArray: '1 6', lineCap: 'round' }} />}
            {result?.forecast.map((f) => (
              <CircleMarker key={f.lead_hours} center={[f.lat, f.lon]} radius={4} pathOptions={{ color: '#0B6E79', fillColor: '#0B6E79', fillOpacity: 1 }}>
                <Tooltip>{`+${f.lead_hours} h forecast${f.error_km != null ? `, ${f.error_km} km off` : ''}`}</Tooltip>
              </CircleMarker>
            ))}
            {result?.forecast.filter((f) => f.actual_lat != null).map((f) => (
              <Circle key={`a${f.lead_hours}`} center={[f.actual_lat, f.actual_lon]} radius={8000} pathOptions={{ color: '#0E2233', weight: 2, fill: false }} />
            ))}
          </ChartMap>
        )}
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
          <li className="flex items-center gap-2"><span className="inline-block h-[3px] w-6 bg-[#7E97A4]" />Actual best track</li>
          <li className="flex items-center gap-2"><span className="inline-block w-6 border-t-2 border-dotted border-sea" />VAYU forecast with uncertainty cone</li>
          <li className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full border-2 border-ink" />Where the storm actually was</li>
        </ul>
      </div>
    </div>
  );
}

export default function AiTools() {
  return (
    <div className="grid gap-10">
      <header className="max-w-[70ch]">
        <h1 className="display text-[clamp(2rem,4vw,2.75rem)]">AI tools</h1>
        <p className="mt-3 text-lg text-ink-2">
          VAYU's three models, trained on North Indian Ocean cyclones: a MobileNetV3 storm-centre detector, a ResNet-18
          Dvorak pattern classifier and a GRU track forecaster with Monte Carlo uncertainty. Try them on your own images
          and on real past storms.
        </p>
      </header>
      <Section title="Analyse a satellite image"><ImageAnalysis /></Section>
      <Section title="Test the track model on past cyclones"><Hindcast /></Section>
    </div>
  );
}
