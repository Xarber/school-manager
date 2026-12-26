// SPDX-License-Identifier: AGPL-3.0-only
// This module is reachable only from the isolated Simulator preview.
import { useEffect, useRef } from "react";
import { AppState, Text } from "react-native";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { iconName } from "@/constants/appearance";

async function checkIcon(progress: File) {
    if (Device.isDevice) throw new Error("Simulator required");
    const report = new File(Paths.document, "launcher.txt");
    const selected = iconName("exams");

    // Load on the foreground transition, just like LauncherIcons. Progress
    // stays separate from the result so an interrupted request cannot pass.
    try {
        progress.write("loading module");
        const icons = await import("expo-alternate-app-icons");
        progress.write("reading default");
        const current = icons.getAppIconName();
        if (!selected || !icons.supportsAlternateIcons || (current != null && current !== "IconDefault")) {
            report.write("Unavailable or unexpected initial icon");
            return;
        }

        progress.write("waiting for UIKit");
        const applied = await icons.setAlternateAppIcon(selected);
        progress.write("checking result");
        report.write(applied === selected && icons.getAppIconName() === selected ? selected : "Unexpected icon");
    } catch {
        report.write("Icon change failed");
    }
}

export default function LauncherProbe() {
    const started = useRef(false);
    useEffect(() => {
        const progress = new File(Paths.document, "launcher-step.txt");
        const start = () => {
            if (started.current) return;
            if (AppState.currentState !== "active") {
                progress.write("awaiting foreground");
                return;
            }
            started.current = true;
            void checkIcon(progress);
        };
        const subscription = AppState.addEventListener("change", start);
        start();
        return () => subscription.remove();
    }, []);

    return <Text>Capture complete</Text>;
}
