"""Manual local launcher; future freezer entrypoint, not a sidecar supervisor."""

import argparse

import uvicorn

from app.core.config import Settings
from app.main import create_app


def local_port(value: str) -> int:
    port = int(value)
    if not 1024 <= port <= 65535:
        raise argparse.ArgumentTypeError("Use a port between 1024 and 65535")
    return port


def main() -> None:
    parser = argparse.ArgumentParser(description="LocalLens local desktop API")
    parser.add_argument("--port", type=local_port, default=8000)
    args = parser.parse_args()
    # Loopback is fixed. No reload, process spawning, bundled env files or secrets.
    uvicorn.run(
        create_app(Settings(app_env="desktop")),
        host="127.0.0.1",
        port=args.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
