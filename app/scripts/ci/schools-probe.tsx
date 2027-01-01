// SPDX-License-Identifier: AGPL-3.0-only
// Only the isolated device-preview entry point imports this file. Render
// the production controls with local callbacks and no account provider.
import { type ComponentRef, type PropsWithChildren, useEffect, useRef, useState } from "react";
import { Keyboard, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { File, Paths } from "expo-file-system";
import { captureRef } from "react-native-view-shot";
import { SurfaceTheme } from "@/constants/ThemeContext";
import { useTheme } from "@/constants/useThemes";
import { SchoolEntry } from "@/components/SchoolDirectory";
import BadgeCodeField from "@/components/BadgeCodeField";
import { TextSizeProvider } from "@/components/Typography";
import { imageBytes } from "@/data/screenshots";
import { type School } from "@/data/school";

const campus = {
    id: "sample", name: "Evergreen Academy", domain: "school.example", city: "Verona",
    joined: true, staff: false, canPublish: false,
};
const schools: School[] = [
    campus,
    { ...campus, id: "absent", name: "Not enrolled", joined: false },
    { ...campus, id: "inactive", name: "Suspended school", suspended: true },
];

function Directory({ done }: { done: () => void }) {
    const theme = useTheme();
    const [email, setEmail] = useState("");
    const [saved, setSaved] = useState(false);
    const [failed, setFailed] = useState(false);
    const view = useRef<ComponentRef<typeof View>>(null);
    const dark = theme.type === "dark";

    useEffect(() => {
        // Wait for font layout and the warning fade. Keep these inspection
        // images out of the tour, and keep test markers outside the frame.
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const image = await captureRef(view, { format: "png", result: "data-uri" });
                if (!active) return;
                await new File(Paths.document, "schools-" + theme.type + ".png").write(imageBytes(image));
                if (active) setSaved(true);
            } catch {
                if (active) setFailed(true);
            }
        }, 700);
        return () => { active = false; clearTimeout(timer); };
    }, [theme.type]);

    const submit = (submitted: string) => {
        if (saved && submitted.toLowerCase() === "alex@campus.example") {
            Keyboard.dismiss();
            done();
        }
    };
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
            <Text style={{ color: theme.text }}>
                {failed ? "School capture failed" : saved ? (dark ? "Schools checked" : "Schools ready") : "Preparing"}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets removeClippedSubviews={false}>
                <View ref={view} collapsable={false} style={{ maxWidth: 740, width: "100%", alignSelf: "center",
                    padding: 16, gap: 16, backgroundColor: theme.background }}>
                    <SchoolEntry email={dark ? "alex@campus.example" : email} onChange={setEmail}
                        missing={dark ? "campus.example" : undefined} send={submit} navigation={{
                            schools,
                            open: id => { if (dark && saved && id === campus.id) done(); },
                            checkBadge: () => {},
                        }} />
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

export default function SchoolsProbe({ children }: PropsWithChildren) {
    const [step, setStep] = useState<"light" | "dark" | "badge" | "done">("light");
    if (step === "done") return children;
    return (
        <SafeAreaProvider>
            <TextSizeProvider>
                <SurfaceTheme scheme={step === "light" ? "light" : "dark"}>
                    {step === "badge" ? (
                        <SafeAreaView style={{ flex: 1, backgroundColor: "#000", padding: 20 }}>
                            <BadgeCodeField busy={false} clear={() => {}} submit={code => {
                                if (code !== "scuola01classe02prova003") return;
                                Keyboard.dismiss();
                                setStep("done");
                            }} />
                        </SafeAreaView>
                    ) : <Directory key={step} done={() => setStep(step === "light" ? "dark" : "badge")} />}
                </SurfaceTheme>
            </TextSizeProvider>
        </SafeAreaProvider>
    );
}
