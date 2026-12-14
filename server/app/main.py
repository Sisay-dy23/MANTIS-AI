"""MANTIS AI API entry point.

In development the SPA is served by Vite on :5173 and proxies /api here. For demos and
single-command startup this module also serves the built SPA from the same origin, so the whole
platform runs on one port with no build tooling, HMR socket or extra process in the way.
"""
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from sqlalchemy.exc import IntegrityError

from .config import settings
from .db import Base, SessionLocal, engine
from .routers import admin, alerts, analytics, assistant, auth, dashboard, ingest, machines, maintenance, reports
from .seed import seed_if_empty

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("mantis")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if settings.seed_on_start:
        with SessionLocal() as db:
            try:
                if seed_if_empty(db):
                    log.info("Demo fleet seeded")
            except Exception:  # pragma: no cover - startup must not crash on a seeded DB
                log.exception("Seeding skipped")
    yield


app = FastAPI(
    title="MANTIS AI",
    version=settings.app_version,
    description="Predictive maintenance platform for industrial machinery. Demo data is simulated.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Data-Mode", "X-Rows"],
)

for router in (auth.router, machines.router, dashboard.router, analytics.router, alerts.router,
               maintenance.router, reports.router, assistant.router, admin.router, ingest.router):
    app.include_router(router, prefix=settings.api_prefix)


@app.get("/api/health")
def health():
    return {"status": "ok", "app": settings.app_name, "version": settings.app_version,
            "model_version": settings.model_version}


# --------------------------------------------------------------------------------------------
# Single-origin SPA hosting
# --------------------------------------------------------------------------------------------
DIST_DIR = Path(settings.frontend_dist) if settings.frontend_dist else (
    Path(__file__).resolve().parents[2] / "web" / "dist"
)

_MISSING_BUILD = """<!doctype html><html><body style="background:#0B1220;color:#E5EAF2;
font-family:system-ui;padding:48px;line-height:1.6">
<h1 style="color:#22D3EE;font-size:20px">Web build not found</h1>
<p>The API is running, but the front-end bundle is missing at<br><code>{path}</code></p>
<p>Build it once with <code>cd web &amp;&amp; npm run build</code>, then reload this page.</p>
</body></html>"""


def _resolve_dist() -> Path:
    """Allow an override via settings, otherwise use the standard repository layout."""
    return Path(settings.frontend_dist) if settings.frontend_dist else DIST_DIR


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str):
    """Serve built assets, falling back to index.html so deep links survive a refresh."""
    if full_path.startswith("api") or full_path in {"docs", "redoc", "openapi.json"}:
        return JSONResponse(status_code=404, content={"detail": "Not Found"})

    dist = _resolve_dist()
    index = dist / "index.html"
    if not index.is_file():
        return HTMLResponse(_MISSING_BUILD.format(path=dist), status_code=503)

    if full_path:
        candidate = (dist / full_path).resolve()
        # Refuse traversal outside the build directory, then serve the real file if it exists.
        if dist.resolve() in candidate.parents and candidate.is_file():
            return FileResponse(candidate)

    return FileResponse(index, headers={"Cache-Control": "no-cache"})


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_: Request, exc: IntegrityError):
    log.warning("Integrity error: %s", exc)
    return JSONResponse(status_code=409, content={"detail": "The request conflicts with existing data."})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error. See server logs."})
