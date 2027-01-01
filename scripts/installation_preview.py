"""Manage the loopback export for isolated browser installation checks."""
# SPDX-License-Identifier: AGPL-3.0-only
from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
import json
import os
import socket
import subprocess

from device_previews import APP, wait_for

PORT = 19087


def listening():
    with socket.socket() as connection:
        connection.settimeout(1)
        return connection.connect_ex(("127.0.0.1", PORT)) == 0


def has_manifest():
    connection = HTTPConnection("127.0.0.1", PORT, timeout=10)
    try:
        connection.request("GET", "/manifest.webmanifest", headers={"Connection": "close"})
        response = connection.getresponse()
        if response.status != 200:
            return False
        manifest = json.loads(response.read(64 * 1024))
        return (isinstance(manifest, dict) and manifest.get("name") == "School Manager"
                and manifest.get("start_url") == "/" and manifest.get("display") == "standalone")
    except (HTTPException, OSError, ValueError):
        return False
    finally:
        connection.close()


@contextmanager
def serve(directory="dist"):
    if listening():
        raise RuntimeError("The preview port is already in use")
    with subprocess.Popen(["node", "scripts/ci/preview.js", directory], cwd=APP,
                          env={**os.environ, "PORT": str(PORT)}) as server:
        try:
            def running():
                code = server.poll()
                if code is not None:
                    raise RuntimeError(f"Local preview exited before starting ({code})")
                return True

            wait_for(lambda: running() and listening(), "No local web preview after 90 seconds", 90)

            def confirm():
                # The GET checks the connection too. A separate one-second
                # socket probe can time out during simulator indexing and
                # prevent the manifest from ever being requested.
                wait_for(lambda: running() and has_manifest(), "Missing School Manager preview manifest", 90)
                print("Verified School Manager standalone manifest", flush=True)

            yield confirm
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
