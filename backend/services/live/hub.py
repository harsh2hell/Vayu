"""
Live intelligence hub: refreshes every public source on its own schedule in a
background thread, fuses them into one storm picture, records new official
products on the ledger, and serves everything from memory.

Source precedence for a storm: IMD (official RSMC for the region) > JTWC > GDACS.
Every value keeps the source it came from.
"""
import json
import logging
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from . import environment, gdacs, imd, jtwc, ledger, news, sachet
from .common import IMD_SCALE, basin_of, imd_category, iso, utc_now

IMD_CLASSES = [{"code": code, "name": name, "hindi": hindi} for _, code, name, hindi in IMD_SCALE]

logger = logging.getLogger(__name__)

SNAPSHOT_FILE = Path(__file__).resolve().parents[2] / "data" / "live_snapshot.json"

# seconds between refreshes, per source
SCHEDULE = {"gdacs": 600, "gdacs_season": 21600, "jtwc": 600, "imd": 900, "sachet": 300, "news": 900, "basin": 3600}
RETRY_AFTER = 120
ENV_TTL = 1800

IMD_STAGES = [
    "Super Cyclonic Storm", "Extremely Severe Cyclonic Storm", "Very Severe Cyclonic Storm",
    "Severe Cyclonic Storm", "Cyclonic Storm", "Deep Depression", "Depression",
    "Well Marked Low Pressure Area", "Well Marked Low Pressure", "Low Pressure Area",
]

SOURCES = {s["id"]: s for s in (gdacs.SOURCE, jtwc.SOURCE, imd.SOURCE, sachet.SOURCE, environment.SOURCE, news.SOURCE)}

_state: Dict[str, Any] = {
    "raw": {},          # source id -> last good payload
    "status": {},       # source id -> {ok, last_attempt, last_success, error, latency_ms}
    "storms": [],
    "env_cache": {},    # "lat,lon" -> (fetched_ts, data)
    "updated_at": None,
}
_forecast_cache: Dict[Any, Dict[str, Any]] = {}
_lock = threading.Lock()
_thread: Optional[threading.Thread] = None
_wake = threading.Event()


# ---------------------------------------------------------------- refresh

PRIMARY = ("gdacs", "jtwc", "imd")


def _run_source(source_id: str, fn: Callable[[], Any]) -> None:
    started = time.time()
    status = _state["status"].setdefault(source_id, {})
    status["last_attempt"] = iso(utc_now())
    try:
        data = fn()
        with _lock:
            _state["raw"][source_id] = data
        status.update(ok=True, error=None, last_success=iso(utc_now()), latency_ms=round((time.time() - started) * 1000))
    except Exception as e:
        status.update(ok=False, error=f"{type(e).__name__}: {e}"[:300], latency_ms=round((time.time() - started) * 1000))
        logger.warning(f"[live] {source_id} failed: {e}")
    status["completed"] = True


def _due(source_id: str, now: float) -> bool:
    st = _state["status"].get(source_id)
    if not st or not st.get("last_attempt_ts"):
        return True
    interval = SCHEDULE[source_id] if st.get("ok") else RETRY_AFTER
    return now - st["last_attempt_ts"] >= interval


FETCHERS: Dict[str, Callable[[], Any]] = {
    "gdacs": gdacs.fetch_events,
    "gdacs_season": gdacs.fetch_season_events,
    "jtwc": jtwc.fetch,
    "imd": imd.fetch,
    "sachet": sachet.fetch,
    "news": news.fetch,
    "basin": environment.basin_sst,
}


_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="vayu-live")
_running: set = set()


def _submit(key: str, fn: Callable[[], Any]) -> None:
    """Run a fetch in the background; when it finishes, wake the loop to rebuild."""
    if key in _running:
        return
    _running.add(key)

    def job():
        try:
            fn()
        finally:
            _running.discard(key)
            _wake.set()
    _pool.submit(job)


def refresh(force: bool = False) -> None:
    now = time.time()
    for sid in FETCHERS:
        if force or _due(sid, now):
            _state["status"].setdefault(sid, {})["last_attempt_ts"] = now
            _submit(sid, lambda sid=sid: _run_source(sid, FETCHERS[sid]))
    # Until each primary source has answered (or failed) once in this process, keep serving
    # the saved snapshot rather than a partial picture.
    if not all(_state["status"].get(sid, {}).get("completed") for sid in PRIMARY):
        return
    _build_storms()
    _record_ledger()
    _state["updated_at"] = iso(utc_now())
    _save_snapshot()


def _loop() -> None:
    while True:
        try:
            refresh()
        except Exception as e:
            logger.exception(f"[live] refresh cycle failed: {e}")
        _wake.wait(60)
        _wake.clear()
        time.sleep(1)  # coalesce bursts of completions


def start() -> None:
    global _thread
    if _thread and _thread.is_alive():
        return
    _load_snapshot()
    _thread = threading.Thread(target=_loop, name="vayu-live-hub", daemon=True)
    _thread.start()


def trigger(force: bool = True) -> None:
    if force:
        for st in _state["status"].values():
            st["last_attempt_ts"] = 0
    _wake.set()


# ---------------------------------------------------------------- fusion

def _imd_stage(text: Optional[str]) -> Optional[str]:
    """Latest IMD stage named in a bulletin subject ('... weakened into a Well Marked Low')."""
    if not text:
        return None
    after = re.split(r"\b(?:into|as)\b", text)
    for chunk in reversed(after):
        for stage in IMD_STAGES:
            if stage.lower() in chunk.lower():
                return "Well Marked Low Pressure Area" if stage == "Well Marked Low Pressure" else stage
    return None


def _env_for(lat: Optional[float], lon: Optional[float]) -> Optional[Dict[str, Any]]:
    if lat is None or lon is None:
        return None
    key = f"{round(lat, 1)},{round(lon, 1)}"
    cached = _state["env_cache"].get(key)
    if cached and time.time() - cached[0] < ENV_TTL:
        return cached[1]
    try:
        data = environment.point(lat, lon)
        _state["env_cache"][key] = (time.time(), data)
        _state["status"]["open-meteo"] = {"ok": True, "last_success": iso(utc_now()), "error": None}
        return data
    except Exception as e:
        _state["status"]["open-meteo"] = {"ok": False, "error": str(e)[:300], "last_attempt": iso(utc_now())}
        return cached[1] if cached else None


def _ai_forecast(storm: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """VAYU GRU forecast, only for active storms with >= 4 observed fixes and a known intensity."""
    observed = [p for p in storm["track"] if not p["is_forecast"] and p.get("time")]
    if storm["status"] != "ACTIVE" or len(observed) < 4 or storm["intensity"]["wind_kmh"] is None:
        return None
    cache_key = (storm["id"], observed[-1]["time"], storm["intensity"]["wind_kmh"])
    if cache_key in _forecast_cache:
        return _forecast_cache[cache_key]
    try:
        from ...models.track_lstm import cyclone_forecast_engine
        env = storm.get("environment") or {}
        past = [{"lat": p["lat"], "lon": p["lon"], "time": p["time"].replace("Z", ""),
                 "wind_kmh": p.get("wind_kmh") or storm["intensity"]["wind_kmh"],
                 "pressure": storm["intensity"].get("pressure_hpa") or 1000} for p in observed]
        result = cyclone_forecast_engine.predict_trajectory(
            current_lat=past[-1]["lat"], current_lon=past[-1]["lon"],
            current_wind=storm["intensity"]["wind_kmh"] / 1.852,
            current_mslp=storm["intensity"].get("pressure_hpa") or 1000,
            sst=env.get("sst_c") or 28.5, vertical_shear_knots=env.get("shear_kt") or 15,
            basin=storm["basin"] or "Bay of Bengal", past_track=past, storm_id=storm["name"],
        )
        if not result.get("success"):
            return None
        _forecast_cache[cache_key] = forecast = {
            "model": result.get("architecture"),
            "model_version": result.get("model_version"),
            "issued_at": iso(utc_now()),
            "forecast": result.get("trajectory_forecast"),
            "cone": result.get("cone_polygon"),
            "landfall": result.get("landfall_prediction"),
            "strike_probabilities": result.get("coastal_strike_probabilities"),
            "rapid_intensification": result.get("rapid_intensification"),
            "inputs": {"track": "GDACS/JTWC observed fixes", "intensity": storm["intensity"]["source"],
                       "sst": "Open-Meteo" if env.get("sst_c") is not None else "climatology default 28.5 C",
                       "shear": "Open-Meteo 200-850 hPa" if env.get("shear_kt") is not None else "default 15 kt"},
            "disclaimer": "Experimental VAYU AI guidance. Official forecasts are issued only by IMD.",
        }
        return forecast
    except Exception as e:
        logger.warning(f"[live] AI forecast for {storm['name']} failed: {e}")
        return None


def _build_storms() -> None:
    raw = _state["raw"]
    now = utc_now()
    storms: Dict[str, Dict[str, Any]] = {}

    def storm(name: str) -> Dict[str, Any]:
        key = name.upper()
        if key not in storms:
            storms[key] = {
                "id": key.lower(), "name": key, "status": None, "official_stage": None, "basin": None,
                "position": {"lat": None, "lon": None, "time": None, "source": None},
                "intensity": {"wind_kmh": None, "gust_kmh": None, "pressure_hpa": None, "dvorak_t": None,
                              "peak_wind_kmh": None, "category": imd_category(None), "source": None},
                "movement": None, "alert_level": None, "affected": None, "active_from": None, "active_to": None,
                "track": [], "official": {}, "links": [], "sources": [], "environment": None, "ai_forecast": None,
            }
        return storms[key]

    # GDACS: North Indian Ocean events (current or ended in the last 60 days)
    for e in gdacs.nio_events(gdacs.merge_events(raw.get("gdacs") or [], raw.get("gdacs_season") or [])):
        s = storm(e["name"])
        s["sources"].append("gdacs")
        s["alert_level"] = e["alert_level"]
        s["affected"] = e["countries"]
        s["active_from"], s["active_to"] = iso(e["from_date"]), iso(e["to_date"])
        s["position"] = {"lat": e["lat"], "lon": e["lon"], "time": iso(e["to_date"]), "source": "gdacs"}
        s["intensity"].update(wind_kmh=e["latest_wind_kmh"], peak_wind_kmh=e["peak_wind_kmh"], source="gdacs")
        s["gdacs"] = {"eventid": e["eventid"], "episodeid": e["episodeid"], "is_current": e["is_current"], "class": e["latest_class"]}
        s["links"].append({"label": "GDACS event report", "url": e["report_url"]})
        if e.get("cap_url"):
            s["links"].append({"label": "GDACS CAP alert", "url": e["cap_url"]})
        track = gdacs.cached_track(e["eventid"], e["episodeid"], e["is_current"])
        if track is None:
            previous = next((p for p in _state["storms"] if p["id"] == e["name"].lower()), None)
            track = previous["track"] if previous and previous.get("track") else None
            _submit(f"track:{e['eventid']}:{e['episodeid']}",
                    lambda e=e: gdacs.fetch_track(e["eventid"], e["episodeid"], e["to_date"], e["is_current"]))
        if track:
            s["track"] = track

    # JTWC: active warnings overwrite position/intensity (6-hourly, has winds and forecast)
    for w in (raw.get("jtwc") or {}).get("warnings", []):
        s = storm(w["name"] or w["designation"])
        s["sources"].append("jtwc")
        c = w["current"]
        s["position"] = {"lat": c["lat"], "lon": c["lon"], "time": c["time"], "source": "jtwc"}
        s["intensity"].update(wind_kmh=c["wind_kmh"], gust_kmh=c["gust_kmh"], source="jtwc")
        if c.get("movement_deg") is not None:
            s["movement"] = {"direction_deg": c["movement_deg"], "speed_kmh": c["movement_kmh"], "source": "jtwc"}
        s["jtwc"] = {"designation": w["designation"], "warning_number": w["warning_number"], "forecast": w["forecast"]}
        s["links"].append({"label": f"JTWC warning #{w['warning_number']}", "url": w["url"]})

    # IMD: the official word. Bulletins name the system; their numbers take precedence.
    imd_raw = raw.get("imd") or {}
    for b in imd_raw.get("parsed", []):
        for name in b.get("system_names") or []:
            s = storm(name)
            if "imd" not in s["sources"]:
                s["sources"].append("imd")
            s["official"][b["label"]] = {k: b.get(k) for k in (
                "bulletin_number", "issued_ist", "issued_utc", "subject", "warnings", "url", "sha256")}
            stage = _imd_stage(b.get("subject"))
            if stage:
                s["official_stage"] = stage
            # "Remnant of Severe Cyclonic Storm “Kaani”" states IMD's own peak class.
            peak = re.search(r"Remnant of ([A-Za-z ]*?Storm)\s*[“\"]" + re.escape(name), b.get("subject") or "", flags=re.I)
            if peak:
                s["official_peak_stage"] = peak.group(1).strip()
            if b.get("max_wind_kmh") is not None:
                s["intensity"].update(wind_kmh=b["max_wind_kmh"], gust_kmh=b.get("gust_kmh"), source="imd")
            if b.get("central_pressure_hpa"):
                s["intensity"]["pressure_hpa"] = b["central_pressure_hpa"]
            if b.get("dvorak_t"):
                s["intensity"]["dvorak_t"] = b["dvorak_t"]
            if b.get("lat") is not None:
                s["position"] = {"lat": b["lat"], "lon": b["lon"], "time": None, "source": "imd"}
            s["links"].append({"label": f"IMD {b['label']}", "url": b["url"]})

    out = []
    for s in storms.values():
        lat, lon = s["position"]["lat"], s["position"]["lon"]
        s["basin"] = basin_of(lat, lon) or ("North Indian Ocean" if lat is not None else None)
        s["intensity"]["category"] = imd_category(s["intensity"]["wind_kmh"])
        s["intensity"]["peak_category"] = imd_category(s["intensity"]["peak_wind_kmh"])
        official_peak = s.get("official_peak_stage") or (s["official_stage"] if s["status"] == "ACTIVE" else None)
        if official_peak:
            match = next((c for c in IMD_CLASSES if c["name"].lower() == official_peak.lower()), None)
            if match and (s["intensity"]["peak_category"]["code"] is None or s.get("official_peak_stage")):
                s["intensity"]["peak_category"] = {**match, "source": "imd"}
        # Status: an IMD stage of "low" or a remnant means the cyclone itself is over.
        stage = (s["official_stage"] or "").lower()
        subject = " ".join(o.get("subject") or "" for o in s["official"].values()).lower()
        recently_active = s["active_to"] and (now - _parse_iso(s["active_to"])) < timedelta(hours=36)
        if "jtwc" in s["sources"] or (stage and "low" not in stage and "remnant" not in subject) or (
                not s["official"] and s.get("gdacs", {}).get("is_current") and recently_active):
            s["status"] = "ACTIVE"
        elif "imd" in s["sources"]:
            s["status"] = "WEAKENING"  # IMD still tracking it as a low / remnant
        else:
            s["status"] = "ENDED"
        s["environment"] = _env_for(lat, lon) if s["status"] != "ENDED" else None
        s["ai_forecast"] = _ai_forecast(s)
        out.append(s)

    order = {"ACTIVE": 0, "WEAKENING": 1, "ENDED": 2}
    out.sort(key=lambda s: (order[s["status"]], -(_parse_iso(s["active_to"]).timestamp() if s["active_to"] else 0)))
    with _lock:
        _state["storms"] = out


def _parse_iso(value: str):
    from datetime import datetime, timezone
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


# ---------------------------------------------------------------- ledger

def _record_ledger() -> None:
    raw = _state["raw"]
    for b in (raw.get("imd") or {}).get("parsed", []):
        if b.get("sha256"):
            ledger.safe_record("OFFICIAL_BULLETIN", "imd", f"imd:{b['sha256']}",
                               b.get("bulletin_number") or f"IMD {b['label']} {b.get('issued_utc') or ''}".strip(),
                               {k: b.get(k) for k in ("label", "url", "bulletin_number", "issued_ist", "issued_utc", "subject",
                                                       "system_names", "max_wind_kmh", "central_pressure_hpa", "dvorak_t", "sha256")})
    for e in gdacs.nio_events(raw.get("gdacs") or []):
        ledger.safe_record("GDACS_ALERT", "gdacs", f"gdacs:{e['eventid']}:{e['episodeid']}",
                           f"GDACS {e['alert_level']} alert: {e['event_name']} (episode {e['episodeid']})",
                           {k: (iso(v) if hasattr(v, "isoformat") else v) for k, v in e.items() if k != "description"})
    for w in (raw.get("jtwc") or {}).get("warnings", []):
        ledger.safe_record("JTWC_WARNING", "jtwc", f"jtwc:{w['designation']}:{w['warning_number']}",
                           f"JTWC TC {w['designation']} {w['name'] or ''} warning #{w['warning_number']}",
                           {"designation": w["designation"], "name": w["name"], "current": w["current"], "url": w["url"]})
    for item in (raw.get("sachet") or {}).get("cyclone_related", []):
        if item.get("cap"):
            ledger.safe_record("CAP_ALERT", "sachet", f"sachet:{item['cap']['identifier']}",
                               item["title"][:200], {"cap_url": item["cap_url"], **item["cap"]})


# ---------------------------------------------------------------- persistence

def _db_snapshot(write: Optional[str] = None) -> Optional[str]:
    """Keep the snapshot in the database too: hosts like Render wipe local disk on every restart."""
    from ...database.db_manager import db
    with db._cursor() as cur:
        cur.execute("CREATE TABLE IF NOT EXISTS live_snapshot (id INTEGER PRIMARY KEY, saved_at TEXT NOT NULL, snapshot_json TEXT NOT NULL)")
        if write is not None:
            cur.execute(db._format_sql(
                "INSERT INTO live_snapshot (id, saved_at, snapshot_json) VALUES (1, %s, %s) "
                "ON CONFLICT (id) DO UPDATE SET saved_at = EXCLUDED.saved_at, snapshot_json = EXCLUDED.snapshot_json"),
                (iso(utc_now()), write))
            return None
        cur.execute("SELECT snapshot_json FROM live_snapshot WHERE id = 1")
        row = cur.fetchone()
        if not row:
            return None
        return row["snapshot_json"] if not isinstance(row, (tuple, list)) else row[0]


def _save_snapshot() -> None:
    with _lock:
        snap = {"raw": _state["raw"], "status": _state["status"], "storms": _state["storms"], "updated_at": _state["updated_at"]}
    text = json.dumps(snap, default=str)
    try:
        SNAPSHOT_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = SNAPSHOT_FILE.with_suffix(".tmp")
        tmp.write_text(text)
        tmp.replace(SNAPSHOT_FILE)
    except Exception as e:
        logger.warning(f"[live] snapshot file save failed: {e}")
    try:
        _db_snapshot(write=text)
    except Exception as e:
        logger.warning(f"[live] snapshot database save failed: {e}")


def _load_snapshot() -> None:
    if _state["storms"]:
        return
    text = None
    try:
        if SNAPSHOT_FILE.exists():
            text = SNAPSHOT_FILE.read_text()
    except Exception as e:
        logger.warning(f"[live] snapshot file load failed: {e}")
    if text is None:
        try:
            text = _db_snapshot()
        except Exception as e:
            logger.warning(f"[live] snapshot database load failed: {e}")
    if not text:
        return
    try:
        snap = json.loads(text)
        _state["storms"] = snap.get("storms", [])
        _state["updated_at"] = snap.get("updated_at")
        for sid, st in (snap.get("status") or {}).items():
            st.pop("last_attempt_ts", None)
            st.pop("completed", None)
            _state["status"][sid] = {**st, "from_snapshot": True}
        # GDACS events hold datetimes; they are rebuilt on the first refresh, so only keep the rest.
        _state["raw"] = {k: v for k, v in (snap.get("raw") or {}).items() if k not in ("gdacs", "gdacs_season")}
        logger.info(f"[live] restored snapshot from {snap.get('updated_at')}")
    except Exception as e:
        logger.warning(f"[live] snapshot load failed: {e}")


# ---------------------------------------------------------------- public API

def sources() -> List[Dict[str, Any]]:
    out = []
    for sid, meta in SOURCES.items():
        st = {k: v for k, v in _state["status"].get(sid, {}).items() if k != "last_attempt_ts"}
        out.append({**meta, "status": "ONLINE" if st.get("ok") else ("PENDING" if not st else "ERROR"), **st})
    return out


def storms() -> List[Dict[str, Any]]:
    with _lock:
        return list(_state["storms"])


def storm(storm_id: str) -> Optional[Dict[str, Any]]:
    return next((s for s in storms() if s["id"] == storm_id.lower()), None)


def bulletins() -> Dict[str, Any]:
    raw = _state["raw"].get("imd") or {}
    return {"links": raw.get("bulletins", []), "latest": raw.get("parsed", []), "jtwc_advisory": (_state["raw"].get("jtwc") or {}).get("advisory")}


def alerts(cyclone_only: bool = False) -> List[Dict[str, Any]]:
    raw = _state["raw"].get("sachet") or {}
    return raw.get("cyclone_related", []) if cyclone_only else raw.get("items", [])


def headlines() -> List[Dict[str, Any]]:
    return _state["raw"].get("news") or []


def basin() -> List[Dict[str, Any]]:
    return _state["raw"].get("basin") or []


def overview() -> Dict[str, Any]:
    all_storms = storms()
    active = [s for s in all_storms if s["status"] == "ACTIVE"]
    advisory = (_state["raw"].get("jtwc") or {}).get("advisory") or {}
    statuses = [s["status"] for s in sources()]
    return {
        "updated_at": _state["updated_at"],
        "syncing": _state["updated_at"] is None,
        "headline_status": "CYCLONE ACTIVE" if active else ("SYSTEM WEAKENING" if any(s["status"] == "WEAKENING" for s in all_storms) else "NO ACTIVE CYCLONE"),
        "storms": [{k: s[k] for k in ("id", "name", "status", "official_stage", "basin", "position", "intensity", "alert_level", "active_from", "active_to", "sources")} for s in all_storms],
        "active_count": len(active),
        "cyclone_alerts": len(alerts(cyclone_only=True)),
        "disturbance_watch": advisory.get("has_disturbance"),
        "sources_online": statuses.count("ONLINE"),
        "sources_total": len(statuses),
    }
