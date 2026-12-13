"""
Operator authentication for actions that write to the warning ledger.

Clerk session tokens are RS256 JWTs. Set CLERK_ISSUER to your Clerk Frontend
API URL (e.g. https://clerk.vayusat.live or https://xxx.clerk.accounts.dev);
tokens are verified against its public JWKS.

Without CLERK_ISSUER, writes are allowed only outside production, so local
development keeps working; in production they are refused.
"""
import os
from functools import lru_cache
from typing import Any, Dict, Optional

from fastapi import Header, HTTPException


@lru_cache(maxsize=1)
def _jwks_client(issuer: str):
    import jwt
    return jwt.PyJWKClient(f"{issuer.rstrip('/')}/.well-known/jwks.json", cache_keys=True)


def require_operator(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    issuer = os.environ.get("CLERK_ISSUER", "").strip()
    if not issuer:
        if os.environ.get("VAYU_ENV") == "production":
            raise HTTPException(status_code=503, detail="Operator sign-in is not configured on this server (CLERK_ISSUER is missing).")
        return {"sub": "local-dev", "verified": False}

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Sign in as an operator to issue warnings.")
    token = authorization.split(" ", 1)[1]
    try:
        import jwt
        key = _jwks_client(issuer).get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], issuer=issuer.rstrip("/"), options={"require": ["exp", "sub"]})
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Your sign-in could not be verified: {type(e).__name__}")
    return {"sub": claims["sub"], "verified": True}
