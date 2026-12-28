// SPDX-License-Identifier: AGPL-3.0-only
// This module is reachable only from the isolated Simulator preview.
import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, Text } from "react-native";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { iconName } from "@/constants/appearance";
import { selectAppleIcon } from "@/utils/appleIcon";

async function checkIcon(progress: File) {
    if (Device.isDevice) throw new Error("Simulator required");
    const report = new File(Paths.document, "launcher.txt");
    const selected = iconName("exams");

    // Load on the foreground transition, just like LauncherIcons. Progress
    // stays separate from the result so an interrupted request cannot pass.
    try {
        progress.writeSync("loading module");
        const icons = await import("expo-alternate-app-icons");
        progress.writeSync("reading default");
        const current = icons.getAppIconName();
        if (!selected || !icons.supportsAlternateIcons || (current != null && current !== "IconDefault")) {
            report.writeSync("Unavailable or unexpected initial icon");
            return;
        }

        progress.writeSync("waiting for UIKit");
        await selectAppleIcon(icons, selected);
        progress.writeSync("checking result");
        report.writeSync(icons.getAppIconName() === selected ? selected : "Unexpected icon");
    } catch {
        report.writeSync("Icon change failed");
    }
}

export default function LauncherProbe() {
    const [requested, setRequested] = useState(false);
    const started = useRef(false);

    useEffect(() => {
        if (!requested) return;
        const progress = new File(Paths.document, "launcher-step.txt");
        const start = () => {
            if (started.current) return;
            if (AppState.currentState !== "active") {
                progress.writeSync("awaiting foreground");
                return;
            }
            started.current = true;
            void checkIcon(progress);
        };
        const subscription = AppState.addEventListener("change", start);
        start();
        return () => subscription.remove();
    }, [requested]);

    // Give the simulator time to attach XCTest so the system alert can
    // be acknowledged without bypassing iOS or interrupting a capture.
    return <Pressable
        accessibilityRole="button"
        accessibilityLabel="Check launcher icon"
        disabled={requested}
        onPress={() => setRequested(true)}
        style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
    >
        <Text>Check launcher icon</Text>
    </Pressable>;
}
