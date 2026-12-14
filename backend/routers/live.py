"""
/api/live/*   real-time cyclone intelligence from public sources (IMD, JTWC, GDACS, NDMA SACHET, Open-Meteo)
/api/ledger/* tamper-evident warning ledger
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..services.live import environment, hub, ledger
from ..services.operator_auth import require_operator

router = APIRouter(tags=["Live Intelligence"])


@router.get("/api/live/overview")
def live_overview():
    return hub.overview()


@router.get("/api/live/storms")
def live_storms():
    return {"updated_at": hub._state["updated_at"], "syncing": hub._state["updated_at"] is None, "storms": hub.storms()}


@router.get("/api/live/storms/{storm_id}")
def live_storm(storm_id: str):
    s = hub.storm(storm_id)
    if not s:
        raise HTTPException(status_code=404, detail=f"No storm '{storm_id}' in the live feed")
    return s


@router.get("/api/live/bulletins")
def live_bulletins():
    return hub.bulletins()


@router.get("/api/live/alerts")
def live_alerts(cyclone_only: bool = False, limit: int = Query(50, ge=1, le=200)):
    items = hub.alerts(cyclone_only=cyclone_only)
    return {"count": len(items), "items": items[:limit], "source": hub.SOURCES["sachet"]}


@router.get("/api/live/news")
def live_news():
    return {"items": hub.headlines(), "source": hub.SOURCES["news"]}


@router.get("/api/live/sources")
def live_sources():
    return {"updated_at": hub._state["updated_at"], "sources": hub.sources()}


@router.get("/api/live/ocean")
def live_ocean():
    return {"points": hub.basin(), "source": hub.SOURCES["open-meteo"]}


@router.get("/api/live/environment")
def live_environment(lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)):
    try:
        return environment.point(lat, lon)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Open-Meteo unavailable: {e}")


@router.post("/api/live/refresh")
def live_refresh(operator: dict = Depends(require_operator)):
    hub.trigger(force=True)
    return {"queued": True}


# ---------------------------------------------------------------- ledger

@router.get("/api/ledger")
def ledger_blocks(limit: int = Query(50, ge=1, le=500), before: Optional[int] = None):
    try:
        return {"blocks": ledger.blocks(limit=limit, before=before)}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Ledger storage unavailable: {e}")


@router.get("/api/ledger/verify")
def ledger_verify():
    try:
        return ledger.verify()
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Ledger storage unavailable: {e}")


@router.get("/api/ledger/{height}")
def ledger_block(height: int):
    block = ledger.get(height)
    if not block:
        raise HTTPException(status_code=404, detail="No such block")
    return block


class OperatorWarning(BaseModel):
    storm: str = Field(..., min_length=1, max_length=60)
    level: str = Field(..., pattern="^(WATCH|ALERT|WARNING|EVACUATE)$")
    area: str = Field(..., min_length=2, max_length=200)
    message: str = Field(..., min_length=10, max_length=2000)
    issued_by: str = Field(..., min_length=2, max_length=80)


@router.post("/api/ledger/warnings")
def issue_warning(w: OperatorWarning, operator: dict = Depends(require_operator)):
    """An operator-issued VAYU warning. It is sealed into the ledger so it cannot be altered later."""
    import uuid
    ref = f"vayu:{uuid.uuid4()}"
    payload = {**w.model_dump(), "operator_id": operator["sub"], "operator_verified": operator["verified"]}
    try:
        return ledger.record("VAYU_WARNING", "vayu-operator", ref, f"{w.level}: {w.storm} – {w.area}", payload)
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Ledger storage unavailable: {e}")


# ---------------------------------------------------------------- AI hindcast

_TRACKS_PATH = __import__("pathlib").Path(__file__).resolve().parents[1] / "data" / "datasets" / "tracks" / "processed" / "landmark_tracks_processed.json"


def _historical_tracks():
    import json
    return json.loads(_TRACKS_PATH.read_text())


@router.get("/api/ai/historical-storms")
def historical_storms():
    out = []
    for sid, s in _historical_tracks().items():
        t = s["trajectory"]
        out.append({"sid": sid, "name": s["name"], "start": t[0]["iso_time"], "end": t[-1]["iso_time"],
                    "fixes": len(t), "peak_wind_kt": max((p.get("wind_kts") or 0) for p in t),
                    "track": [{"time": p["iso_time"], "lat": p["lat"], "lon": p["lon"], "wind_kt": p.get("wind_kts")} for p in t]})
    out.sort(key=lambda s: s["start"], reverse=True)
    return {"storms": out, "source": "NOAA NCEI IBTrACS v04r01 (RSMC New Delhi / JTWC best track)"}


@router.get("/api/ai/hindcast")
def hindcast(sid: str, index: int = Query(..., ge=3)):
    """Run the VAYU track model from fix `index` of a past storm and score it against what really happened."""
    import math
    from datetime import datetime
    from ..models.track_lstm import cyclone_forecast_engine

    storm_data = _historical_tracks().get(sid)
    if not storm_data:
        raise HTTPException(status_code=404, detail="Unknown storm")
    track = storm_data["trajectory"]
    if index >= len(track) - 1:
        raise HTTPException(status_code=400, detail="Pick a start point before the storm's last fix")
    past = track[: index + 1]
    now = past[-1]
    result = cyclone_forecast_engine.predict_trajectory(
        current_lat=now["lat"], current_lon=now["lon"], current_wind=now.get("wind_kts") or 30,
        current_mslp=now.get("pres_hpa") or 1000, basin="Arabian Sea" if now["lon"] < 78 else "Bay of Bengal",
        past_track=past, storm_id=None,
    )
    if not result.get("success"):
        raise HTTPException(status_code=422, detail=result.get("message", "Forecast failed"))

    def parse(t):
        return datetime.strptime(t.replace(" UTC", ""), "%Y-%m-%d %H:%M:%S")

    def actual_at(when):
        for a, b in zip(track, track[1:]):
            ta, tb = parse(a["iso_time"]), parse(b["iso_time"])
            if ta <= when <= tb:
                f = 0 if tb == ta else (when - ta).total_seconds() / (tb - ta).total_seconds()
                return a["lat"] + f * (b["lat"] - a["lat"]), a["lon"] + f * (b["lon"] - a["lon"])
        return None

    def km(lat1, lon1, lat2, lon2):
        p1, p2 = math.radians(lat1), math.radians(lat2)
        dp, dl = p2 - p1, math.radians(lon2 - lon1)
        h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        return 6371 * 2 * math.asin(math.sqrt(h))

    scored = []
    for step in result["trajectory_forecast"]:
        if not step.get("lead_hours"):
            continue
        actual = actual_at(parse(step["target_timestamp"]))
        scored.append({
            "lead_hours": step["lead_hours"], "time": step["target_timestamp"],
            "lat": step["lat"], "lon": step["lon"], "wind_kt": step.get("wind"),
            "uncertainty_km": step.get("uncertainty_radius_km"),
            "actual_lat": round(actual[0], 2) if actual else None, "actual_lon": round(actual[1], 2) if actual else None,
            "error_km": round(km(step["lat"], step["lon"], *actual), 1) if actual else None,
        })
    return {
        "storm": storm_data["name"], "sid": sid, "start": now["iso_time"], "index": index,
        "start_fix": {"lat": now["lat"], "lon": now["lon"], "wind_kt": now.get("wind_kts"), "pressure_hpa": now.get("pres_hpa")},
        "forecast": scored, "cone": result.get("cone_polygon"),
        "model": result.get("architecture"), "model_version": result.get("model_version"),
        "inference_ms": result.get("inference_time_ms"),
        "note": "Hindcast: the model sees only fixes up to the start time. Errors are great-circle distances to the IBTrACS best track.",
    }
