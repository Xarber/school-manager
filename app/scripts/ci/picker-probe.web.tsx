// SPDX-License-Identifier: AGPL-3.0-only
// Only the disposable desktop entry mounts this after the last capture.
// The driver first verifies its isolated browser handler with a reserved URL.
import { useState } from "react";
import { openDesktopLogin } from "@/utils/desktop";

export default function DesktopProbe() {
    const [status, setStatus] = useState("Ready");

    async function check() {
        setStatus("Opening");
        try {
            await openDesktopLogin("https://school.invalid/auth?client_id=xid-preview");
            setStatus("Unexpected provider accepted");
        } catch {
            try {
                await openDesktopLogin("https://id.xcenter.it/auth?client_id=xid-preview");
                setStatus("Opened");
            } catch {
                setStatus("Cannot open browser");
            }
        }
    }

    return (
        <button id="desktop-login" type="button" disabled={status !== "Ready"} onClick={check}>
            {status}
        </button>
    );
}
