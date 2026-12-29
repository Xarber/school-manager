import { Stack } from "expo-router";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";

export const unstable_settings = { anchor: "index" };

export default function RegistryLayout() {
    return (
        <SchoolStack>
            <Stack.Screen name="index" options={{ title: i18n.t("registry.stack.title") }} />
            <Stack.Screen name="grades" options={{ title: i18n.t("registry.grades.stack.title") }} />
            <Stack.Screen name="resources/[id]" options={{ title: i18n.t("registry.resources.stack.title") }} />
            <Stack.Screen name="schedule" options={{ title: i18n.t("registry.schedule.stack.title") }} />
            <Stack.Screen name="subjects" options={{ title: i18n.t("profile.class.subjects.header.title") }} />
            <Stack.Screen name="homework" options={{ title: i18n.t("registry.homework.stack.title") }} />
            <Stack.Screen name="comunications/[id]" options={{ title: i18n.t("registry.comunications.stack.title") }} />
            <Stack.Screen name="lessons/[id]" options={{ title: i18n.t("registry.lessons.stack.title") }} />
        </SchoolStack>
    );
}
