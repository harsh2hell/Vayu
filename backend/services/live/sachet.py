"""
NDMA SACHET, India's Common Alerting Protocol (CAP) platform. IMD, the state
disaster management authorities and INCOIS publish their public warnings here.

The "RSS" endpoint serves an HTML list of the latest alerts; each links to the
full CAP 1.2 XML. We keep the list, and read the CAP XML for alerts relevant
to cyclones, coasts and the sea.
"""
import html as htmllib
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional

from .common import iso
from .http import fetch_bytes, fetch_text

logger = logging.getLogger(__name__)

LIST_URL = "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml"
SOURCE = {"id": "sachet", "name": "NDMA SACHET CAP alerts (Govt. of India)", "url": "https://sachet.ndma.gov.in"}
CAP = "{urn:oasis:names:tc:emergency:cap:1.2}"

CYCLONE_KEYWORDS = ("cyclon", "depression", "low pressure", "storm surge", "tidal", "sea condition",
                    "fishermen", "squally", "high wave", "swell", "rough sea", "coastal", "gale")
MAX_CAP_DETAILS = 12
_cap_cache: Dict[str, Dict[str, Any]] = {}


def _is_cyclone_related(text: str) -> bool:
    t = text.lower()
    return any(k in t for k in CYCLONE_KEYWORDS)


def _parse_cap(xml_bytes: bytes) -> Dict[str, Any]:
    root = ET.fromstring(xml_bytes)
    info = root.find(CAP + "info")
    area = info.find(CAP + "area") if info is not None else None
    get = lambda el, tag: (el.findtext(CAP + tag) or "").strip() if el is not None else ""
    return {
        "identifier": get(root, "identifier"),
        "sender": get(root, "sender"),
        "sent": get(root, "sent"),
        "msg_type": get(root, "msgType"),
        "event": get(info, "event"),
        "urgency": get(info, "urgency"),
        "severity": get(info, "severity"),
        "certainty": get(info, "certainty"),
        "effective": get(info, "effective"),
        "expires": get(info, "expires"),
        "headline": get(info, "headline"),
        "description": get(info, "description"),
        "instruction": get(info, "instruction"),
        "area": get(area, "areaDesc"),
    }


def fetch() -> Dict[str, Any]:
    page = fetch_text(LIST_URL, timeout=30)
    items: List[Dict[str, Any]] = []
    for m in re.finditer(r'<a href="(https://sachet\.ndma\.gov\.in/cap_public_website/FetchXMLFile\?identifier=(\d+))">(.*?)</a>.*?<span class="comments">(.*?)</span>', page, flags=re.S):
        url, ident, title, when = m.groups()
        title = re.sub(r"\s+", " ", htmllib.unescape(title)).strip()
        try:
            sent = iso(parsedate_to_datetime(when.strip()).astimezone(timezone.utc))
        except (TypeError, ValueError):
            sent = None
        items.append({"id": ident, "title": title, "sent": sent, "cap_url": url, "cyclone_related": _is_cyclone_related(title)})

    relevant = [i for i in items if i["cyclone_related"]]
    for item in relevant[:MAX_CAP_DETAILS]:
        detail = _cap_cache.get(item["id"])
        if detail is None:
            try:
                detail = _parse_cap(fetch_bytes(item["cap_url"], timeout=20))
                _cap_cache[item["id"]] = detail
            except Exception as e:
                logger.warning(f"SACHET CAP {item['id']} unreadable: {e}")
                continue
        item["cap"] = detail
    return {"items": items, "cyclone_related": relevant}
