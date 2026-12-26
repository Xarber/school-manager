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
            wait_for(lambda: server.poll() is None and listening(), "No local web preview", 15)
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
