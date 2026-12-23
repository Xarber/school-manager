import { Stack } from "expo-router";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";

export const unstable_settings = { anchor: "index" };

export default function CalendarLayout() {
    return (
        <SchoolStack>
            <Stack.Screen name="index" options={{ title: i18n.t("calendar.stack.title") }} />
        </SchoolStack>
    );
}
