"""Small HTTP helper shared by the live sources (stdlib only)."""
import json
import urllib.request
from typing import Any, Optional

USER_AGENT = "VAYU-Cyclone-Intelligence/5.0 (+https://vayusat.live)"


def fetch_bytes(url: str, timeout: float = 30.0, accept: Optional[str] = None, retries: int = 1) -> bytes:
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    last_error: Optional[Exception] = None
    for _ in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:  # network errors are reported by the caller
            last_error = e
    raise last_error  # type: ignore[misc]


def fetch_text(url: str, timeout: float = 30.0, **kwargs: Any) -> str:
    return fetch_bytes(url, timeout=timeout, **kwargs).decode("utf-8", errors="replace")


def fetch_json(url: str, timeout: float = 30.0, **kwargs: Any) -> Any:
    return json.loads(fetch_bytes(url, timeout=timeout, accept="application/json", **kwargs).decode("utf-8"))
