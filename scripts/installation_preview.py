"""Manage the loopback export for isolated browser installation checks."""
# SPDX-License-Identifier: AGPL-3.0-only
from contextlib import contextmanager
import os
import socket
import subprocess

from device_previews import APP, wait_for

PORT = 19087


def listening():
    with socket.socket() as connection:
        connection.settimeout(1)
        return connection.connect_ex(("127.0.0.1", PORT)) == 0


@contextmanager
def serve(directory="dist"):
    if listening():
        raise RuntimeError("The preview port is already in use")
    with subprocess.Popen(["node", "scripts/ci/preview.js", directory], cwd=APP,
                          env={**os.environ, "PORT": str(PORT)}) as server:
        try:
            def ready():
                code = server.poll()
                if code is not None:
                    raise RuntimeError(f"Local preview exited before starting ({code})")
                return listening()

            # A newly booted simulator can be indexing while Node walks
            # the export. Fail immediately on exit, not on normal contention.
            wait_for(ready, "No local web preview after 90 seconds", 90)
            yield
            if server.poll() is not None:
                raise RuntimeError("The preview stopped before installation finished")
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
    if listening():
        raise RuntimeError("The installation server is still active")
