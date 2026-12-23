import { Stack, useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import { ReactNode } from "react";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import { getContentBackgroundColor } from "@/constants/colors";
import { Action } from "./SchoolControls";

// Keep just one app background under the navigators. Native sheets are
// presented above that view and need a solid surface of their own.
export default function SchoolStack({ children, modal }: { children: ReactNode; modal?: "account" | "editor" }) {
    const theme = useTheme();
    const router = useRouter();
    const reduceMotion = useReducedMotion();
    useLanguage();
    const leave = () => {
        if (router.canGoBack()) router.back();
        else router.replace(modal === "account" ? "/profile" : "/home");
    };

    return (
        <Stack screenOptions={{
            headerStyle: { backgroundColor: theme.type === "light" ? "#f7f8fb" : theme.opaqueCard },
            headerTintColor: theme.text,
            contentStyle: { backgroundColor: modal ? theme.background : getContentBackgroundColor(theme) },
            ...(reduceMotion && { animation: "none" as const }),
            ...(modal && {
                presentation: "modal" as const,
                headerBackVisible: false,
                headerLeft: () => <Action onPress={leave} label={i18n.t(modal === "account"
                    ? "commonActions.close" : "modal.stack.cancel")} />,
            }),
        }}>
            {children}
        </Stack>
    );
}
