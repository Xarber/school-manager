// SPDX-License-Identifier: AGPL-3.0-only
// This module is reachable only from the isolated Simulator preview.
import { useEffect, useRef } from "react";
import { Text } from "react-native";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from "expo-alternate-app-icons";
import { iconName } from "@/constants/appearance";

async function checkIcon() {
    if (Device.isDevice) throw new Error("Simulator required");
    const report = new File(Paths.document, "launcher.txt");
    const selected = iconName("exams");
    if (!selected || !supportsAlternateIcons || getAppIconName() !== null) {
        report.write("Unavailable or unexpected initial icon");
        return;
    }

    // Let iOS present its own notification. The runner can read the
    // result directly without dismissing or suppressing system UI.
    try {
        const applied = await setAlternateAppIcon(selected);
        report.write(applied === selected && getAppIconName() === selected ? selected : "Unexpected icon");
    } catch {
        report.write("Icon change failed");
    }
}

export default function LauncherProbe() {
    const started = useRef(false);
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        void checkIcon();
    }, []);

    return <Text>Capture complete</Text>;
}
