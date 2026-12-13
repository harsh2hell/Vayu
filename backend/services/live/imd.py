"""
IMD RSMC New Delhi (India Meteorological Department), the official WMO
cyclone centre for the North Indian Ocean.

IMD has no data API. Its RSMC home page links the latest National Bulletin and
RSMC Bulletin (Tropical Weather Outlook) as PDFs; we read those and extract the
fields IMD itself states. The PDFs are re-read only when their link changes.
"""
import hashlib
import io
import logging
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin

from .common import kt_to_kmh, utc_now, iso
from .http import fetch_bytes, fetch_text

logger = logging.getLogger(__name__)

HOME_URL = "https://rsmcnewdelhi.imd.gov.in/"
SOURCE = {"id": "imd", "name": "IMD RSMC New Delhi (Govt. of India)", "url": HOME_URL}
BULLETIN_LABELS = ("National Bulletin", "RSMC Bulletin", "TCAC Bulletin", "Quadrant Wind Bulletin", "GMDSS bulletin")

_pdf_cache: Dict[str, Dict[str, Any]] = {}


def _pdf_text(data: bytes) -> str:
    try:
        import pypdf
    except ImportError:
        raise RuntimeError("pypdf is not installed")
    reader = pypdf.PdfReader(io.BytesIO(data))
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def parse_bulletin(text: str) -> Dict[str, Any]:
    flat = _clean(text)
    number = re.search(r"(NATIONAL BULLETIN NO\.?\s*\d+\s*\([^)]+\))", flat)
    issued = re.search(r"TIME OF ISSUE:\s*([\d]{3,4}\s*HOURS IST)\s*DATED:\s*([\d.]+)", flat)
    outlook = re.search(r"ISSUED AT (\d{4} UTC OF [\d.]+)", flat)
    subject = re.search(r"Subject:\s*(.+?)(?=\s(?:The |\(A\) |Warnings|As per)|$)", flat)
    wind = re.search(r"maximum sustained wind speed is (?:about )?(\d+)\s*kt(?:s)? gusting to (\d+)\s*kt", flat, flags=re.I)
    wind_kmph = re.search(r"maximum sustained wind speed (?:is |of )?(\d+)-(\d+) kmph gusting to (\d+) kmph", flat, flags=re.I)
    pressure = re.search(r"central pressure (?:is |of )?(?:about )?(\d{3,4})\s*hPa", flat, flags=re.I)
    t_number = re.search(r"\bT\s?(\d\.\d)\b", flat)
    position = re.search(r"latitude\s*([\d.]+)\s*°?\s*([NS])\s*and longitude\s*([\d.]+)\s*°?\s*([EW])", flat, flags=re.I)
    names = sorted(set(re.findall(r"[“\"]([A-Z][a-zA-Z]+)[”\"]", text)))
    warnings_block = re.search(r"Warnings:(.*?)(?=Cloud distribution:|This is a guidance|$)", text, flags=re.S)

    lat = lon = None
    if position:
        lat = float(position.group(1)) * (-1 if position.group(2).upper() == "S" else 1)
        lon = float(position.group(3)) * (-1 if position.group(4).upper() == "W" else 1)

    return {
        "bulletin_number": number.group(1) if number else None,
        "issued_ist": f"{issued.group(1)}, {issued.group(2)}" if issued else None,
        "issued_utc": outlook.group(1) if outlook else None,
        "subject": subject.group(1).strip() if subject else None,
        "system_names": names,
        "max_wind_kt": int(wind.group(1)) if wind else None,
        "max_wind_kmh": kt_to_kmh(int(wind.group(1))) if wind else (int(wind_kmph.group(2)) if wind_kmph else None),
        "gust_kmh": kt_to_kmh(int(wind.group(2))) if wind else (int(wind_kmph.group(3)) if wind_kmph else None),
        "central_pressure_hpa": int(pressure.group(1)) if pressure else None,
        "dvorak_t": t_number.group(1) if t_number else None,
        "lat": lat,
        "lon": lon,
        "warnings": _clean(warnings_block.group(1))[:1500] if warnings_block else None,
        "no_cyclone": bool(re.search(r"no cyclone|nil", flat[:400], flags=re.I)) and not names,
        "excerpt": flat[:1200],
    }


def fetch() -> Dict[str, Any]:
    html = fetch_text(HOME_URL, timeout=40)
    bulletins: List[Dict[str, Any]] = []
    for label in BULLETIN_LABELS:
        m = re.search(r'<a href="([^"]+)"[^>]*>\s*' + re.escape(label) + r"\s*</a>", html, flags=re.I)
        if not m:
            continue
        url = urljoin(HOME_URL, m.group(1).replace(" ", "%20"))
        bulletins.append({"label": label, "url": url, "no_cyclone": "No%20Cyclone" in url})

    parsed: List[Dict[str, Any]] = []
    for b in bulletins:
        if b["no_cyclone"] or b["label"] not in ("National Bulletin", "RSMC Bulletin"):
            continue
        cached = _pdf_cache.get(b["url"])
        if cached is None:
            try:
                data = fetch_bytes(b["url"], timeout=60)
                cached = parse_bulletin(_pdf_text(data))
                cached["sha256"] = hashlib.sha256(data).hexdigest()
                cached["fetched_at"] = iso(utc_now())
                _pdf_cache[b["url"]] = cached
            except Exception as e:
                logger.warning(f"IMD {b['label']} unreadable: {e}")
                continue
        parsed.append({**b, **cached})

    return {"bulletins": bulletins, "parsed": parsed}
