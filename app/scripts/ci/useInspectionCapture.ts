// SPDX-License-Identifier: AGPL-3.0-only
// Only the isolated device-preview entry point imports this file.
import { type ComponentRef, useEffect, useRef, useState } from "react";
import type { View } from "react-native";
import { File, Paths } from "expo-file-system";
import { captureRef } from "react-native-view-shot";
import { imageBytes } from "@/data/screenshots";

type Scene = "light" | "dark" | "feed" | "class-posts" | "notices";

export default function useInspectionCapture(scene?: Scene) {
    const view = useRef<ComponentRef<typeof View>>(null);
    const [saved, setSaved] = useState<Scene>();
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!scene || scene === saved) return;
        // Wait for font layout, keyboard dismissal and the detail fade.
        // Leave the test status outside the captured view.
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const image = await captureRef(view, { format: "png", result: "data-uri" });
                if (!active) return;
                await new File(Paths.document, "schools-" + scene + ".png").write(imageBytes(image));
                if (active) setSaved(scene);
            } catch {
                if (active) setFailed(true);
            }
        }, 800);
        return () => { active = false; clearTimeout(timer); };
    }, [scene, saved]);

    return { view, saved: !!scene && scene === saved, failed };
}
