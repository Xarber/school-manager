import { Stack } from "expo-router";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";

export const unstable_settings = { anchor: "index" };

export default function StudyLayout() {
    return (
        <SchoolStack>
            <Stack.Screen name="index" options={{ title: i18n.t("root.tabs.ai.label") }} />
            <Stack.Screen name="chat/[id]" options={{ title: i18n.t("study.workspace") }} />
            <Stack.Screen name="history" options={{ title: i18n.t("study.progress") }} />
        </SchoolStack>
    );
}
