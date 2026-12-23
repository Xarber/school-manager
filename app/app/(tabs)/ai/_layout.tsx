import { Stack } from "expo-router";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";

export const unstable_settings = { anchor: "index" };

export default function StudyLayout() {
    const theme = useTheme();
    return (
        <Stack screenOptions={{
            headerStyle: { backgroundColor: theme.opaqueCard },
            headerTintColor: theme.text, contentStyle: { backgroundColor: theme.background },
        }}>
            <Stack.Screen name="index" options={{ title: i18n.t("root.tabs.ai.label") }} />
            <Stack.Screen name="chat/[id]" options={{ title: i18n.t("study.workspace") }} />
            <Stack.Screen name="history" options={{ title: i18n.t("study.progress") }} />
        </Stack>
    );
}
