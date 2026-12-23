import { Stack } from "expo-router";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";

export default function AccountLayout() {
    return (
        <SchoolStack modal="account">
            <Stack.Screen name="[page]" options={{ headerShown: false }} />
            <Stack.Screen name="account/[action]" options={{ title: i18n.t("welcome.account.stack.title") }} />
        </SchoolStack>
    );
}
