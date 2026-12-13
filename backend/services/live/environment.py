"""
Open-Meteo marine and atmospheric analysis (ECMWF / NOAA / DWD models).

Gives the real environment around a storm: sea surface temperature, waves,
surface wind and pressure, and 200-850 hPa vertical wind shear, which are the
standard ingredients of cyclone intensification.
"""
import math
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

from .common import utc_now
from .http import fetch_json

MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
SOURCE = {"id": "open-meteo", "name": "Open-Meteo (ECMWF/NOAA/DWD model analysis)", "url": "https://open-meteo.com"}

# Coarse grid over the Bay of Bengal and Arabian Sea for the basin SST map.
BASIN_GRID = [(lat, lon) for lat in range(6, 23, 4) for lon in range(58, 96, 4)]


def _uv(speed: float, direction_deg: float):
    rad = math.radians(direction_deg)
    return -speed * math.sin(rad), -speed * math.cos(rad)


def _hour_index(times: List[str]) -> int:
    now = utc_now().strftime("%Y-%m-%dT%H:00")
    return times.index(now) if now in times else 0


def point(lat: float, lon: float) -> Dict[str, Any]:
    marine = fetch_json(MARINE_URL + "?" + urlencode({
        "latitude": lat, "longitude": lon,
        "current": "wave_height,swell_wave_height,sea_surface_temperature",
    }), timeout=20)
    atmos = fetch_json(FORECAST_URL + "?" + urlencode({
        "latitude": lat, "longitude": lon, "timezone": "GMT", "forecast_days": 1,
        "current": "wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,precipitation",
        "hourly": "wind_speed_850hPa,wind_direction_850hPa,wind_speed_200hPa,wind_direction_200hPa,relative_humidity_700hPa",
    }), timeout=20)
    mc = marine.get("current", {})
    ac = atmos.get("current", {})
    hourly = atmos.get("hourly", {})
    shear_kmh = rh700 = None
    if hourly.get("time"):
        i = _hour_index(hourly["time"])
        try:
            u2, v2 = _uv(hourly["wind_speed_200hPa"][i], hourly["wind_direction_200hPa"][i])
            u8, v8 = _uv(hourly["wind_speed_850hPa"][i], hourly["wind_direction_850hPa"][i])
            shear_kmh = round(math.hypot(u2 - u8, v2 - v8), 1)
            rh700 = hourly["relative_humidity_700hPa"][i]
        except (TypeError, IndexError, KeyError):
            pass
    sst = mc.get("sea_surface_temperature")
    return {
        "lat": lat,
        "lon": lon,
        "time": ac.get("time") or mc.get("time"),
        "sst_c": sst,
        "wave_height_m": mc.get("wave_height"),
        "swell_height_m": mc.get("swell_wave_height"),
        "wind_kmh": ac.get("wind_speed_10m"),
        "wind_dir_deg": ac.get("wind_direction_10m"),
        "gust_kmh": ac.get("wind_gusts_10m"),
        "pressure_hpa": ac.get("pressure_msl"),
        "precip_mm": ac.get("precipitation"),
        "shear_kmh": shear_kmh,
        "shear_kt": round(shear_kmh / 1.852, 1) if shear_kmh is not None else None,
        "rh700_pct": rh700,
        # Classic genesis thresholds (Gray 1968): SST >= 26.5 C, shear < ~20 kt, moist mid-troposphere.
        "favourable_sst": sst is not None and sst >= 26.5,
        "favourable_shear": shear_kmh is not None and shear_kmh / 1.852 < 20,
        "source": SOURCE["id"],
    }


def basin_sst() -> List[Dict[str, Any]]:
    lats = ",".join(str(p[0]) for p in BASIN_GRID)
    lons = ",".join(str(p[1]) for p in BASIN_GRID)
    data = fetch_json(MARINE_URL + "?" + urlencode({
        "latitude": lats, "longitude": lons, "current": "sea_surface_temperature,wave_height",
    }), timeout=30)
    rows = data if isinstance(data, list) else [data]
    out = []
    for (lat, lon), row in zip(BASIN_GRID, rows):
        cur = row.get("current", {})
        if cur.get("sea_surface_temperature") is None:
            continue  # land point
        out.append({"lat": lat, "lon": lon, "sst_c": cur["sea_surface_temperature"], "wave_height_m": cur.get("wave_height")})
    return out
