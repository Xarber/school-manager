import { router, Stack } from "expo-router";
import { Action } from "@/components/SchoolControls";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";

export const unstable_settings = { anchor: "index" };

export default function ProfileLayout() {
    const theme = useTheme();
    return (
        <SchoolStack>
            <Stack.Screen name="index" options={{ title: i18n.t("profile.stack.title") }} />
            <Stack.Screen name="settings/[page]" options={{ title: i18n.t("profile.settings.stack.title") }} />
            <Stack.Screen name="class/[id]" options={{ title: i18n.t("profile.class.stack.title") }} />
            <Stack.Screen name="class/create" options={{
                title: i18n.t("modal.class.create.stack.title"),
                presentation: "modal",
                contentStyle: { backgroundColor: theme.background },
                headerBackVisible: false,
                headerLeft: () => <Action label={i18n.t("modal.stack.cancel")}
                    onPress={() => router.canGoBack() ? router.back() : router.replace("/profile/class/all")} />,
            }} />
            <Stack.Screen name="profiledata" options={{ title: i18n.t("profile.stack.title"),
                presentation: "modal", contentStyle: { backgroundColor: theme.background },
            }} />
        </SchoolStack>
    );
}
