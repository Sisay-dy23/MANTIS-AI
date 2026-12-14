"""Start MANTIS AI on a single port: API + built web app from one origin.

Usage (from the mantis-ai folder):

    python serve.py                 # http://127.0.0.1:8000
    python serve.py --port 9000     # another port
    python serve.py --build         # rebuild web/dist first, then serve
    python serve.py --host 0.0.0.0  # reachable from other machines on the LAN

Why this exists: the Vite dev server is great for editing but adds a second process, a websocket
and a proxy in front of the app. For a demo or a competition run you want one URL that cannot
half-fail. The API already serves the built bundle, so this script is just a thin, self-checking
wrapper around it.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SERVER = ROOT / "server"
WEB = ROOT / "web"
DIST_INDEX = WEB / "dist" / "index.html"


def build_frontend() -> None:
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if npm is None:
        sys.exit("npm was not found on PATH; install Node.js, or build web/dist on another machine.")
    print("Building the web app ...", flush=True)
    result = subprocess.run([npm, "run", "build"], cwd=WEB)
    if result.returncode != 0:
        sys.exit("The web build failed; fix the errors above and rerun.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run MANTIS AI on a single port.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port (default 8000)")
    parser.add_argument("--build", action="store_true", help="Rebuild web/dist before serving")
    parser.add_argument("--reload", action="store_true", help="Reload the API on source changes")
    args = parser.parse_args()

    if args.build or not DIST_INDEX.is_file():
        build_frontend()
    if not DIST_INDEX.is_file():
        sys.exit(f"The web build is missing at {DIST_INDEX}")

    # The app reads ./mantis.db and .env relative to the working directory, so run from server/.
    os.chdir(SERVER)
    sys.path.insert(0, str(SERVER))
    os.environ.setdefault("MANTIS_SERVE_FROM", str(SERVER))

    import uvicorn

    print(f"\n  MANTIS AI  ->  http://{'localhost' if args.host == '127.0.0.1' else args.host}:{args.port}\n",
          flush=True)
    uvicorn.run("app.main:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
