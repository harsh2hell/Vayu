"""Shared helpers: basin geometry, IMD intensity scale, unit conversion."""
from datetime import datetime, timezone
from typing import Dict, Optional

# North Indian Ocean (Bay of Bengal + Arabian Sea), RSMC New Delhi's area.
NIO_LAT = (-5.0, 32.0)
NIO_LON = (40.0, 100.0)

KT_TO_KMH = 1.852

# IMD classification (maximum sustained wind, km/h), with Hindi names.
IMD_SCALE = [
    (221, "SuCS", "Super Cyclonic Storm", "महाचक्रवाती तूफान"),
    (166, "ESCS", "Extremely Severe Cyclonic Storm", "अति भीषण चक्रवाती तूफान"),
    (118, "VSCS", "Very Severe Cyclonic Storm", "बहुत भीषण चक्रवाती तूफान"),
    (89, "SCS", "Severe Cyclonic Storm", "भीषण चक्रवाती तूफान"),
    (62, "CS", "Cyclonic Storm", "चक्रवाती तूफान"),
    (50, "DD", "Deep Depression", "गहरा अवदाब"),
    (31, "D", "Depression", "अवदाब"),
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def in_nio(lat: Optional[float], lon: Optional[float]) -> bool:
    if lat is None or lon is None:
        return False
    return NIO_LAT[0] <= lat <= NIO_LAT[1] and NIO_LON[0] <= lon <= NIO_LON[1]


def basin_of(lat: Optional[float], lon: Optional[float]) -> Optional[str]:
    if not in_nio(lat, lon):
        return None
    return "Arabian Sea" if lon < 78.0 else "Bay of Bengal"


def imd_category(wind_kmh: Optional[float]) -> Dict[str, Optional[str]]:
    """IMD class for a sustained wind. Note: sources such as JTWC/GDACS use
    1-minute winds while IMD uses 3-minute winds, so this is an estimate."""
    if wind_kmh is None:
        return {"code": None, "name": None, "hindi": None}
    for threshold, code, name, hindi in IMD_SCALE:
        if wind_kmh >= threshold:
            return {"code": code, "name": name, "hindi": hindi}
    return {"code": "LPA", "name": "Low Pressure Area", "hindi": "निम्न दबाव क्षेत्र"}


def kt_to_kmh(kt: Optional[float]) -> Optional[int]:
    return round(kt * KT_TO_KMH) if kt is not None else None
