import os

DEFAULT_ORIGIN = "http://localhost:3000"  # Next.js dev server


def allowed_origins(raw: str | None = None) -> list[str]:
    """Origins allowed to call the API from a browser.

    Read from CORS_ORIGINS (comma-separated), e.g.
    "http://localhost:3000,https://poseidon.vercel.app".
    Falls back to the local dev origin when the variable is unset or blank.
    """
    if raw is None:
        raw = os.environ.get("CORS_ORIGINS", "")
    # Browsers send the Origin header without a trailing slash, so match that.
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return origins or [DEFAULT_ORIGIN]
