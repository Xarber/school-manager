import { apiFetch } from "@/utils/apiFetch";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput } from "react-native";
import { Stack } from "expo-router";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import DashboardItem from "@/components/dashboardItem";

type School = { id: string; name: string; domain: string; city: string };

export default function SchoolPage() {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const network = useNetworkContext();
    const account = useAccountData();
    const [schools, setSchools] = useState<School[]>([]);
    const [selected, setSelected] = useState<School>();
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    useEffect(() => {
        let active = true;
        if (!account.data.xcenter || !account.data.token || !network.serverPath) return;
        apiFetch(network.serverPath + "/api/schools", { headers: { Authorization: "Bearer " + account.data.token } })
            .then(async response => {
                if (!response.ok) throw new Error("Schools are unavailable.");
                const body = await response.json();
                if (active) setSchools(body.schools);
            })
            .catch(error => { if (active) setMessage(error.message); });
        return () => { active = false; };
    }, [network.serverPath, account.data.token, account.data.xcenter]);

    const join = async () => {
        if (!selected || !network.serverPath || busy) return;
        setBusy(true);
        try {
            const response = await apiFetch(network.serverPath + "/api/schools/join", {
                method: "POST",
                headers: { Authorization: "Bearer " + account.data.token, "Content-Type": "application/json" },
                body: JSON.stringify({ schoolId: selected.id, code: code.trim() }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error ?? "Could not join school.");
            setMessage("School affiliation verified.");
            setCode("");
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Verification failed.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
            <Stack.Screen options={{ title: "Schools" }} />
            {!account.data.xcenter || !account.data.active ? <Text style={style.text}>Sign in with X-Center ID first.</Text> : (
                <>
                    <DashboardItem title="Schools" items={schools.map(school => ({
                        title: school.name, description: school.city + " · " + school.domain,
                        onPress: () => { setSelected(school); setMessage(""); },
                    }))} />
                    {selected && <>
                        <Text style={style.headerText}>{selected.name}</Text>
                        <Text style={style.text}>Your X-Center ID must use a verified @{selected.domain} address. Ask the school administrator for a current one-time verification code.</Text>
                        <TextInput accessibilityLabel="School verification code" value={code} onChangeText={setCode}
                            autoCapitalize="none" autoCorrect={false} maxLength={24}
                            style={[style.text, { borderWidth: 1, borderColor: theme.disabled, borderRadius: 12, padding: 12 }]} />
                        <Pressable style={style.button} disabled={busy || code.trim().length !== 24} onPress={join}>
                            {busy ? <ActivityIndicator /> : <Text style={style.buttonText}>Verify and join</Text>}
                        </Pressable>
                    </>}
                </>
            )}
            {!!message && <Text accessibilityRole="alert" style={style.text}>{message}</Text>}
        </ScrollView>
    );
}
