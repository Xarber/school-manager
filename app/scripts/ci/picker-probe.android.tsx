// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from "react";
import { Button, NativeModules, Text, View } from "react-native";
import { getDocumentAsync } from "expo-document-picker";
import { openAndroidDatePicker } from "@/utils/androidDatePicker";

export default function PickerProbe() {
    const [result, setResult] = useState("Ready");
    const dismiss = useRef<(() => void) | undefined>(undefined);
    useEffect(() => () => dismiss.current?.(), []);

    function open(mode: "date" | "time") {
        const date = new Date(2027, 3, 12, 8, 15);
        const failure = () => setResult("Picker failed");
        setResult("Opening " + mode);
        dismiss.current = openAndroidDatePicker(date, mode, () => setResult("Selected " + mode), failure);
        // Same-frame double taps must not present a second dialog.
        openAndroidDatePicker(date, mode, failure, failure);
    }

    async function documents() {
        setResult("Opening files");
        const response = await getDocumentAsync({ multiple: false, copyToCacheDirectory: false });
        setResult(response.canceled ? "File cancelled" : "Unexpected file");
    }

    async function icons() {
        const launcher = NativeModules.SchoolLauncher;
        for (const icon of ["IconExams", "IconRedgradient", "IconRainbow", null]) {
            if (await launcher.select(icon) !== icon) throw new Error("Wrong launcher component");
        }
        setResult("Launcher restored");
    }

    return (
        <View style={{ flex: 1, justifyContent: "center", gap: 12, padding: 24 }}>
            <Text>{result}</Text>
            <Button title="Date" accessibilityLabel="Probe date" onPress={() => open("date")} />
            <Button title="Time" accessibilityLabel="Probe time" onPress={() => open("time")} />
            <Button title="Document" accessibilityLabel="Probe document"
                onPress={() => void documents().catch(() => setResult("File picker failed"))} />
            <Button title="Icon" accessibilityLabel="Probe icon"
                onPress={() => void icons().catch(() => setResult("Launcher failed"))} />
        </View>
    );
}
