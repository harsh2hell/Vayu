"""
JTWC (US Joint Typhoon Warning Center) public products.

- RSS feed lists the current warnings per region (North Indian Ocean is
  folded into the "Northwest Pacific/North Indian Ocean" item).
- ABIO10 is the Indian Ocean significant tropical weather advisory: it
  describes disturbances (invests) before they become cyclones.
- Warning text (e.g. io0526web.txt) gives position, winds and a 5-day forecast.
"""
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .common import in_nio, iso, kt_to_kmh, utc_now
from .http import fetch_bytes, fetch_text

logger = logging.getLogger(__name__)

RSS_URL = "https://www.metoc.navy.mil/jtwc/rss/jtwc.rss"
ABIO_URL = "https://www.metoc.navy.mil/jtwc/products/abioweb.txt"
SOURCE = {"id": "jtwc", "name": "Joint Typhoon Warning Center (US Navy/Air Force)", "url": "https://www.metoc.navy.mil/jtwc/jtwc.html"}


def _latlon(lat: str, lon: str) -> tuple:
    la = float(lat[:-1]) * (-1 if lat.endswith("S") else 1)
    lo = float(lon[:-1]) * (-1 if lon.endswith("W") else 1)
    return la, lo


def _ddhhmm(token: str, ref: datetime) -> Optional[datetime]:
    """JTWC 'DDHHMMZ' time relative to the issue month."""
    m = re.match(r"(\d{2})(\d{2})(\d{2})Z", token)
    if not m:
        return None
    day, hour, minute = (int(x) for x in m.groups())
    try:
        t = ref.replace(day=day, hour=hour, minute=minute, second=0, microsecond=0)
    except ValueError:
        return None
    # Forecast times can roll into the next month.
    if (t - ref).days < -15:
        month = ref.month % 12 + 1
        t = t.replace(month=month, year=ref.year + (1 if month == 1 else 0))
    return t


def parse_warning(text: str, url: str) -> Optional[Dict[str, Any]]:
    head = re.search(r"TROPICAL CYCLONE (\w+) \(([A-Z\- ]+)\) WARNING NR (\d+)", text)
    if not head:
        head = re.search(r"TROPICAL (?:CYCLONE|DEPRESSION|STORM) (\w+)\s*(?:\(([A-Z\- ]+)\))? WARNING NR (\d+)", text)
    if not head:
        return None
    now = utc_now()
    points: List[Dict[str, Any]] = []
    # Each block: "130000Z --- NEAR 14.1S 69.7E ... MAX SUSTAINED WINDS - 120 KT, GUSTS 145 KT"
    for m in re.finditer(r"(\d{6}Z) --- (?:NEAR )?(\d+\.\d[NS]) (\d+\.\d[EW])(.*?)(?=\d{6}Z ---|\Z)", text, flags=re.S):
        when = _ddhhmm(m.group(1), now)
        lat, lon = _latlon(m.group(2), m.group(3))
        body = m.group(4)
        wind = re.search(r"MAX SUSTAINED WINDS - (\d+) KT, GUSTS (\d+) KT", body)
        move = re.search(r"MOVEMENT PAST SIX HOURS - (\d+) DEGREES AT (\d+) KTS", body)
        points.append({
            "time": iso(when),
            "lat": lat,
            "lon": lon,
            "wind_kt": int(wind.group(1)) if wind else None,
            "wind_kmh": kt_to_kmh(int(wind.group(1))) if wind else None,
            "gust_kmh": kt_to_kmh(int(wind.group(2))) if wind else None,
            "movement_deg": int(move.group(1)) if move else None,
            "movement_kmh": kt_to_kmh(int(move.group(2))) if move else None,
            "is_forecast": len(points) > 0,
            "source": "jtwc",
        })
    # Drop the "REPEAT POSIT" duplicate which has no time block of its own (already handled by regex)
    if not points:
        return None
    current = points[0]
    return {
        "designation": head.group(1),
        "name": (head.group(2) or "").strip() or None,
        "warning_number": int(head.group(3)),
        "current": current,
        "forecast": points[1:],
        "url": url,
        "text": text.strip(),
    }


def fetch() -> Dict[str, Any]:
    root = ET.fromstring(fetch_bytes(RSS_URL, timeout=30))
    nio_desc = ""
    for item in root.iter("item"):
        title = item.findtext("title") or ""
        if "North Indian Ocean" in title:
            nio_desc = item.findtext("description") or ""
    # Warning text links for Indian Ocean storms look like .../products/io0526web.txt
    links = sorted(set(re.findall(r"https?://[^'\"]+/products/io\d{4}web\.txt", nio_desc)))
    warnings = []
    for url in links:
        try:
            parsed = parse_warning(fetch_text(url, timeout=30), url)
            if parsed and in_nio(parsed["current"]["lat"], parsed["current"]["lon"]):
                warnings.append(parsed)
        except Exception as e:
            logger.warning(f"JTWC warning {url} unavailable: {e}")

    advisory = None
    try:
        abio = fetch_text(ABIO_URL, timeout=30)
        section = re.search(r"1\. NORTH INDIAN OCEAN AREA.*?(?=\n\s*2\. SOUTH INDIAN OCEAN|\Z)", abio, flags=re.S)
        issued = re.search(r"ABIO10 PGTW (\d{6})", abio)
        nio_text = section.group(0).strip() if section else None
        advisory = {
            "issued": issued.group(1) + "Z" if issued else None,
            "north_indian_ocean": nio_text,
            "has_disturbance": bool(nio_text) and not re.search(r"DISTURBANCE SUMMARY:\s*NONE", nio_text or ""),
            "url": ABIO_URL,
        }
    except Exception as e:
        logger.warning(f"JTWC ABIO advisory unavailable: {e}")

    return {
        "no_current_warnings": "No Current Tropical Cyclone Warnings" in nio_desc,
        "warnings": warnings,
        "advisory": advisory,
    }
