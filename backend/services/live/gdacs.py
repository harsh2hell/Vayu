"""
GDACS (Global Disaster Alert and Coordination System, UN OCHA / EC JRC).

Events come from the GDACS RSS feed (fast and the most current list); tracks
come from the GDACS geometry API (slow, so cached per event/episode).
"""
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional

from .common import in_nio, iso, utc_now
from .http import fetch_bytes, fetch_json

logger = logging.getLogger(__name__)

RSS_URL = "https://www.gdacs.org/xml/rss.xml"
GEOMETRY_URL = "https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid={eventid}&episodeid={episodeid}"
SOURCE = {"id": "gdacs", "name": "GDACS (UN OCHA / European Commission JRC)", "url": "https://www.gdacs.org"}

G = "{http://www.gdacs.org}"
# key -> (fetched_at_ts, points or None). Ended storms are final; live ones expire.
_track_cache: Dict[str, Any] = {}
LIVE_TRACK_TTL = 900
FAILED_TRACK_RETRY = 300


def _rfc822(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return parsedate_to_datetime(value).astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None


def _num(text: Optional[str]) -> Optional[float]:
    try:
        return float(text) if text not in (None, "") else None
    except ValueError:
        return None


def fetch_events() -> List[Dict[str, Any]]:
    """All tropical cyclone events currently in the GDACS RSS feed (worldwide)."""
    root = ET.fromstring(fetch_bytes(RSS_URL, timeout=45))
    events = []
    for item in root.iter("item"):
        if (item.findtext(G + "eventtype") or "") != "TC":
            continue
        point = (item.findtext("{http://www.georss.org/georss}point") or "").split()
        lat, lon = (_num(point[0]), _num(point[1])) if len(point) == 2 else (None, None)
        severity_el = item.find(G + "severity")
        severity_text = (severity_el.text or "").strip() if severity_el is not None else ""
        latest = re.search(r"maximum wind speed of (\d+(?:\.\d+)?) km/h", severity_text)
        population_el = item.find(G + "population")
        name = (item.findtext(G + "eventname") or "").strip()
        events.append({
            "eventid": item.findtext(G + "eventid"),
            "episodeid": item.findtext(G + "episodeid"),
            "name": name.split("-")[0].upper() if name else None,
            "event_name": name,
            "is_current": (item.findtext(G + "iscurrent") or "").lower() == "true",
            "from_date": _rfc822(item.findtext(G + "fromdate")),
            "to_date": _rfc822(item.findtext(G + "todate")),
            "modified": _rfc822(item.findtext(G + "datemodified")),
            "alert_level": item.findtext(G + "alertlevel"),
            "lat": lat,
            "lon": lon,
            "peak_wind_kmh": round(_num(severity_el.get("value"))) if severity_el is not None and _num(severity_el.get("value")) else None,
            "latest_wind_kmh": round(float(latest.group(1))) if latest else None,
            "latest_class": severity_text.split("(")[0].strip() or None,
            "population_text": (population_el.text or "").strip() if population_el is not None else None,
            "countries": (item.findtext(G + "country") or "").strip() or None,
            "report_url": item.findtext("link"),
            "cap_url": item.findtext(G + "cap"),
            "thumbnail": (item.find("enclosure").get("url") if item.find("enclosure") is not None else None),
            "description": (item.findtext("description") or "").strip(),
        })
    return events


def cached_track(eventid: str, episodeid: str, is_current: bool) -> Optional[List[Dict[str, Any]]]:
    """Track from cache if still fresh, else None (caller schedules fetch_track)."""
    import time
    cached = _track_cache.get(f"{eventid}-{episodeid}")
    if cached and cached[1] is not None and (not is_current or time.time() - cached[0] < LIVE_TRACK_TTL):
        return cached[1]
    return None


def fetch_track(eventid: str, episodeid: str, last_advisory: Optional[datetime], is_current: bool) -> Optional[List[Dict[str, Any]]]:
    """Track points (observed + forecast) from GDACS geometry, or None if unreachable."""
    import time
    key = f"{eventid}-{episodeid}"
    cached = _track_cache.get(key)
    if cached:
        age = time.time() - cached[0]
        if cached[1] is not None and (not is_current or age < LIVE_TRACK_TTL):
            return cached[1]
        if cached[1] is None and age < FAILED_TRACK_RETRY:
            return None
    try:
        data = fetch_json(GEOMETRY_URL.format(eventid=eventid, episodeid=episodeid), timeout=75)
    except Exception as e:
        logger.warning(f"GDACS geometry {key} unavailable: {e}")
        _track_cache[key] = (time.time(), None)
        return None
    points = []
    for feature in data.get("features", []):
        props = feature.get("properties", {})
        match = re.match(r"Point_Polygon_Point_(\d+)$", props.get("Class", ""))
        if not match:
            continue
        ring = (feature.get("geometry", {}).get("coordinates") or [[]])[0]
        if not ring:
            continue
        lon = sum(p[0] for p in ring) / len(ring)
        lat = sum(p[1] for p in ring) / len(ring)
        label = props.get("polygonlabel") or ""  # "26/10 06:00 UTC"
        when = None
        if last_advisory and label:
            try:
                dm, hm = label.replace(" UTC", "").split(" ")
                day, month = (int(x) for x in dm.split("/"))
                hour, minute = (int(x) for x in hm.split(":"))
                when = last_advisory.replace(month=month, day=day, hour=hour, minute=minute, second=0)
                if when - last_advisory > timedelta(days=180):
                    when = when.replace(year=when.year - 1)
            except (ValueError, TypeError):
                when = None
        points.append({
            "index": int(match.group(1)),
            "time": iso(when),
            "label": label or None,
            "lat": round(lat, 2),
            "lon": round(lon, 2),
            "is_forecast": bool(when and last_advisory and when > last_advisory),
            "wind_kmh": None,
            "source": "gdacs",
        })
    points.sort(key=lambda p: p["index"])
    _track_cache[key] = (time.time(), points)
    return points


def nio_events(events: List[Dict[str, Any]], recent_days: int = 60) -> List[Dict[str, Any]]:
    """North Indian Ocean events that are current or ended within `recent_days`."""
    now = utc_now()
    keep = []
    for e in events:
        if not in_nio(e["lat"], e["lon"]):
            continue
        if e["is_current"] or (e["to_date"] and now - e["to_date"] <= timedelta(days=recent_days)):
            keep.append(e)
    return keep


EVENTLIST_URL = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC&fromdate={fromdate}&todate={todate}"


def fetch_season_events(days: int = 120) -> List[Dict[str, Any]]:
    """Recent cyclones (including ended ones) from the GDACS event API. Slow, so refreshed rarely."""
    now = utc_now()
    url = EVENTLIST_URL.format(fromdate=(now - timedelta(days=days)).strftime("%Y-%m-%d"), todate=now.strftime("%Y-%m-%d"))
    data = fetch_json(url, timeout=90)
    events = []
    for f in data.get("features", []):
        p = f.get("properties", {})
        coords = (f.get("geometry") or {}).get("coordinates") or [None, None]
        lon, lat = coords[0], coords[1]
        parse = lambda v: datetime.fromisoformat(v).replace(tzinfo=timezone.utc) if v else None
        sev = (p.get("severitydata") or {})
        name = (p.get("eventname") or p.get("name") or "").strip()
        events.append({
            "eventid": str(p.get("eventid")), "episodeid": str(p.get("episodeid")),
            "name": name.split("-")[0].upper() if name else None, "event_name": name,
            "is_current": str(p.get("iscurrent")).lower() == "true",
            "from_date": parse(p.get("fromdate")), "to_date": parse(p.get("todate")), "modified": None,
            "alert_level": p.get("alertlevel"), "lat": lat, "lon": lon,
            "peak_wind_kmh": round(sev["severity"]) if sev.get("severity") else None,
            "latest_wind_kmh": None, "latest_class": sev.get("severitytext"),
            "population_text": None, "countries": p.get("country") or None,
            "report_url": (p.get("url") or {}).get("report"), "cap_url": None, "thumbnail": None, "description": "",
        })
    return events


def merge_events(rss: List[Dict[str, Any]], season: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = {e["eventid"] for e in rss}
    return list(rss) + [e for e in season if e["eventid"] not in seen]
