import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type ReactNode, useState } from "react";
import { router, useIsFocused } from "expo-router";
import { BottomTabBar, BottomTabBarProps, Tabs } from "expo-router/js-tabs";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";
import { isDesktop } from "@/utils/desktop";
import { themeIcon } from "@/constants/themeIcons";

const sections = [
    ["home", "home-outline", "home"],
    ["calendar", "calendar-outline", "calendar"],
    ["registry", "book-outline", "book"],
    ["profile", "person-outline", "person"],
    ["ai", "search-outline", "search"],
] as const;

// Expo's web fallback stacks mounted tabs with z-index alone. Keep each
// stack alive for drafts and scroll position, but remove the covered tabs
// from keyboard navigation, hit testing and the accessibility tree.
function TabScene({ children }: { children: ReactNode }) {
    const focused = useIsFocused();
    return <View style={focused ? styles.active : styles.inactive}>{children}</View>;
}

// The rail protects the logo, tabs and appearance action together.
const insideRail = { top: 0, bottom: 0, left: 0, right: 0 };

function Sidebar(props: BottomTabBarProps) {
    const theme = useTheme();
    const [hovered, setHovered] = useState(false);
    const logo = (
        <View style={styles.logo}>
            <Image source={themeIcon(theme)} accessible={false} style={{ width: 35, height: 35, borderRadius: 9 }} />
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700", flexShrink: 1 }}>School Manager</Text>
        </View>
    );
    return (
        <SafeAreaView testID="web-sidebar" edges={["top", "left", "bottom"]}
            style={[styles.sidebar, {
                minWidth: 232 + props.insets.left,
                maxWidth: 272 + props.insets.left,
                backgroundColor: railColor(theme.type),
                borderColor: theme.card,
            }]}>
            {isDesktop ? logo : (
                <Pressable accessibilityRole="button" accessibilityLabel={i18n.t("introduction.landing.return")}
                    onPress={() => router.push({ pathname: "/", params: { landing: "1" } })}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                    {logo}
                </Pressable>
            )}
            <BottomTabBar {...props} insets={insideRail} />
            <Pressable accessibilityRole="button" accessibilityLabel={i18n.t("searchActions.appearance")}
                onPress={() => router.navigate("/profile/settings/appearance", { withAnchor: true })}
                onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
                style={({ pressed }) => [styles.appearance, {
                    backgroundColor: pressed || hovered ? theme.card : "transparent",
                }]}>
                <Ionicons name="contrast-outline" size={21} color={theme.text} aria-hidden />
                <Text style={{ color: theme.text, flexShrink: 1, fontSize: 15, fontWeight: "500" }}>
                    {i18n.t("profile.settings.general.appearance.title")}
                </Text>
            </Pressable>
        </SafeAreaView>
    );
}

const railColor = (mode: string) => mode === "dark" ? "#111824" : "#f4f6fb";

export default function MainTabs() {
    const theme = useTheme();
    useLanguage();
    const { width, height, fontScale } = useWindowDimensions();
    const { left, right, top, bottom } = useSafeAreaInsets();
    const sidebar = (width - left - right) / fontScale >= 1060 && (height - top - bottom) / fontScale >= 500;
    return (
        <Tabs tabBar={sidebar ? props => <Sidebar {...props} /> : undefined}
            screenLayout={({ children }) => <TabScene>{children}</TabScene>}
            screenOptions={{
                headerShown: false,
                tabBarPosition: sidebar ? "left" : "bottom",
                tabBarLabelPosition: sidebar ? "beside-icon" : "below-icon",
                tabBarStyle: sidebar ? styles.rail : { backgroundColor: railColor(theme.type), minHeight: 58 },
                tabBarItemStyle: sidebar ? styles.item : undefined,
                tabBarActiveTintColor: theme.link,
                tabBarInactiveTintColor: theme.text,
                tabBarActiveBackgroundColor: sidebar ? theme.card : undefined,
                tabBarLabelStyle: sidebar ? styles.label : undefined,
                tabBarHideOnKeyboard: true,
            }}>
            {sections.map(([name, outline, filled]) => (
                <Tabs.Screen key={name} name={name} options={{
                    title: i18n.t("root.tabs." + name + ".label"),
                    tabBarAccessibilityLabel: i18n.t("root.tabs." + name + ".label"),
                    tabBarIcon: ({ focused, color }) => (
                        <Ionicons accessible={false} name={focused ? filled : outline} size={22} color={typeof color === "string" ? color : theme.text} />
                    ),
                }} />
            ))}
        </Tabs>
    );
}

const styles = StyleSheet.create({
    active: { flex: 1 },
    inactive: { display: "none" },
    // Text-only zoom can enlarge Calendario without changing the viewport.
    // Leave room for the label while keeping the main column usable.
    sidebar: { padding: 12, borderRightWidth: 1 },
    logo: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 16 },
    appearance: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 14, borderRadius: 12 },
    // Expo sizes a standalone rail against the entire window. In this layout
    // the logo and the tabs share a narrower column with its own inset.
    rail: {
        flex: 1, width: "100%", minWidth: 0, paddingStart: 0, paddingEnd: 0,
        backgroundColor: "transparent", borderRightWidth: 0,
    },
    item: { marginBottom: 4 },
    label: { fontSize: 16, fontWeight: "500", lineHeight: 34 },
});
