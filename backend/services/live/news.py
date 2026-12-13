"""Cyclone news headlines from Google News RSS (Indian and regional outlets)."""
import re
import xml.etree.ElementTree as ET
from datetime import timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List
from urllib.parse import quote_plus

from .common import iso
from .http import fetch_bytes

QUERY = "cyclone (IMD OR \"Bay of Bengal\" OR \"Arabian Sea\") when:7d"
SOURCE = {"id": "news", "name": "Google News (aggregated Indian media)", "url": "https://news.google.com"}


def fetch(limit: int = 15) -> List[Dict[str, Any]]:
    url = f"https://news.google.com/rss/search?q={quote_plus(QUERY)}&hl=en-IN&gl=IN&ceid=IN:en"
    root = ET.fromstring(fetch_bytes(url, timeout=20))
    out = []
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        publisher = (item.findtext("source") or "").strip()
        if publisher and title.endswith(" - " + publisher):
            title = title[: -len(publisher) - 3]
        try:
            published = iso(parsedate_to_datetime(item.findtext("pubDate")).astimezone(timezone.utc))
        except (TypeError, ValueError):
            published = None
        out.append({"title": title, "publisher": publisher or None, "url": item.findtext("link"), "published": published})
    out.sort(key=lambda n: n["published"] or "", reverse=True)
    return out[:limit]
