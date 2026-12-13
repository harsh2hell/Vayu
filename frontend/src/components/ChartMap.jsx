import { Fragment, useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import { renderToStaticMarkup } from 'react-dom/server';
import { CycloneGlyph } from './ui';
import { THREAT, threatOf } from '../lib/format';

// North Indian Ocean plotting chart. Bounds cover the Arabian Sea and Bay of Bengal.
const NIO_BOUNDS = [[0, 55], [25, 97]];

function Graticule({ dark }) {
  const lines = useMemo(() => {
    const out = [];
    for (let lat = -5; lat <= 30; lat += 5) out.push({ key: `lat${lat}`, pts: [[lat, 40], [lat, 105]], label: `${Math.abs(lat)}°${lat >= 0 ? 'N' : 'S'}`, at: [lat, 50.3] });
    for (let lon = 45; lon <= 100; lon += 5) out.push({ key: `lon${lon}`, pts: [[-10, lon], [35, lon]], label: `${lon}°E`, at: [-1.6, lon] });
    return out;
  }, []);
  return lines.map((l) => (
    <Polyline key={l.key} positions={l.pts} pathOptions={{ color: dark ? '#3B4C6B' : '#94A3B8', weight: 0.6, opacity: dark ? 0.6 : 0.45, interactive: false }} />
  ));
}

function FitTo({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 5 });
    }
  }, [map, points]);
  return null;
}

const glyphIcon = (color, spin) => L.divIcon({
  className: 'storm-glyph',
  html: renderToStaticMarkup(<CycloneGlyph size={30} color={color} spin={spin} />),
  iconSize: [30, 30],
  iconAnchor: [15, 15],
});

/**
 * storms: [{ id, name, status, position:{lat,lon}, intensity:{category, peak_category}, track:[{lat,lon,is_forecast}], ai_forecast }]
 * extra: optional render prop for additional layers.
 */
export default function ChartMap({ storms = [], height = 520, fit = 'basin', onSelect, selectedId, children, label = 'Map of the North Indian Ocean', theme = 'light', frame = 'rounded-2xl border border-rule' }) {
  const dark = theme === 'dark';
  const tiles = dark ? 'Dark_Gray' : 'Light_Gray';
  const fitPoints = useMemo(() => {
    if (fit !== 'storms') return null;
    return storms.flatMap((s) => [...(s.track || []).map((p) => [p.lat, p.lon]), s.position?.lat != null ? [s.position.lat, s.position.lon] : null]).filter(Boolean);
  }, [fit, storms]);

  return (
    <div className={`chart-map ${dark ? 'chart-map-dark' : ''} overflow-hidden ${frame}`} style={{ height }} role="region" aria-label={label}>
      <MapContainer bounds={NIO_BOUNDS} zoomSnap={0.25} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }} attributionControl>
        <TileLayer
          url={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tiles}_Base/MapServer/tile/{z}/{y}/{x}`}
          attribution="Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"
          maxZoom={16}
        />
        <TileLayer url={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tiles}_Reference/MapServer/tile/{z}/{y}/{x}`} maxZoom={16} opacity={dark ? 0.7 : 0.8} />
        <Graticule dark={dark} />
        {fitPoints && <FitTo points={fitPoints} />}

        {storms.map((s) => {
          const cat = s.status === 'ENDED' ? s.intensity?.peak_category : (s.intensity?.category?.code ? s.intensity.category : s.intensity?.peak_category);
          const color = s.status === 'ENDED' ? (dark ? '#64748B' : '#94A3B8') : THREAT[threatOf(cat?.code)].fill;
          const observed = (s.track || []).filter((p) => !p.is_forecast).map((p) => [p.lat, p.lon]);
          const forecast = (s.track || []).filter((p) => p.is_forecast).map((p) => [p.lat, p.lon]);
          if (observed.length && forecast.length) forecast.unshift(observed[observed.length - 1]);
          const ai = s.ai_forecast?.forecast?.map((p) => [p.lat, p.lon]);
          const selected = selectedId === s.id;
          const pos = s.position?.lat != null ? [s.position.lat, s.position.lon] : observed[observed.length - 1];
          return (
            <Fragment key={s.id}>
              {s.ai_forecast?.cone && (
                <Polygon positions={s.ai_forecast.cone} pathOptions={{ color: dark ? '#22D3EE' : '#2E5BFF', weight: 1, fillOpacity: 0.08, dashArray: '2 4' }} />
              )}
              {observed.length > 1 && (
                <Polyline positions={observed} pathOptions={{ color, weight: selected ? 4 : 3, opacity: s.status === 'ENDED' ? 0.7 : 1 }}
                  eventHandlers={onSelect ? { click: () => onSelect(s.id) } : undefined} />
              )}
              {(s.track || []).filter((p) => !p.is_forecast).map((p, i) => (
                <CircleMarker key={i} center={[p.lat, p.lon]} radius={2.5} pathOptions={{ color, weight: 1, fillColor: dark ? '#0B1424' : '#FFFFFF', fillOpacity: 1 }}>
                  {p.label && <Tooltip direction="top">{p.label}</Tooltip>}
                </CircleMarker>
              ))}
              {forecast.length > 1 && (
                <Polyline positions={forecast} pathOptions={{ color, weight: 2, dashArray: '6 6' }} />
              )}
              {ai && ai.length > 1 && (
                <Polyline positions={ai} pathOptions={{ color: dark ? '#22D3EE' : '#2E5BFF', weight: 2, dashArray: '1 5', lineCap: 'round' }} />
              )}
              {pos && (
                <Marker position={pos} icon={glyphIcon(color, s.status === 'ACTIVE')}
                  eventHandlers={onSelect ? { click: () => onSelect(s.id) } : undefined}
                  keyboard={!!onSelect} title={s.name}>
                  <Tooltip permanent={s.status !== 'ENDED' || storms.length === 1} direction="right" offset={[14, 0]} className="storm-label">{s.name}</Tooltip>
                </Marker>
              )}
            </Fragment>
          );
        })}
        {children}
      </MapContainer>
    </div>
  );
}

export function MapLegend({ showAi = false, showForecast = true, dark = false }) {
  return (
    <ul className={`mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] ${dark ? 'text-[#94A3B8]' : 'text-ink-2'}`}>
      <li className="flex items-center gap-2"><span className={`inline-block h-[3px] w-6 rounded ${dark ? 'bg-[#94A3B8]' : 'bg-ink-2'}`} />Observed track</li>
      {showForecast && <li className="flex items-center gap-2"><span className={`inline-block w-6 border-t-2 border-dashed ${dark ? 'border-[#94A3B8]' : 'border-ink-2'}`} />Official forecast</li>}
      {showAi && <li className="flex items-center gap-2"><span className="inline-block w-6 border-t-2 border-dotted border-sea" />VAYU AI forecast</li>}
      <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-watch" />Depression</li>
      <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-alert" />Cyclonic storm</li>
      <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-danger" />Very severe or stronger</li>
    </ul>
  );
}
