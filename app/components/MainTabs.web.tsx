import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { BottomTabBar, BottomTabBarProps, Tabs } from "expo-router/js-tabs";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";
import { isDesktop } from "@/utils/desktop";
import icon from "@/assets/icons/icon-default/icon-default-light.png";

const sections = [
    ["home", "home-outline", "home"],
    ["calendar", "calendar-outline", "calendar"],
    ["registry", "book-outline", "book"],
    ["profile", "person-outline", "person"],
    ["ai", "search-outline", "search"],
] as const;

function Sidebar(props: BottomTabBarProps) {
    const theme = useTheme();
    const logo = (
        <View style={styles.logo}>
            <Image source={icon} accessible={false} style={{ width: 35, height: 35, borderRadius: 9 }} />
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700", flexShrink: 1 }}>School Manager</Text>
        </View>
    );
    return (
        <View style={[styles.sidebar, { backgroundColor: theme.type === "dark" ? "#111824" : "#f4f6fb",
            borderColor: theme.card }]}>
            {isDesktop ? logo : (
                <Pressable accessibilityRole="button" accessibilityLabel={i18n.t("introduction.landing.return")}
                    onPress={() => router.push({ pathname: "/", params: { landing: "1" } })}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                    {logo}
                </Pressable>
            )}
            <BottomTabBar {...props} />
        </View>
    );
}

export default function MainTabs() {
    const theme = useTheme();
    useLanguage();
    const { width, height, fontScale } = useWindowDimensions();
    const sidebar = width / fontScale >= 1060 && height / fontScale >= 500;
    return (
        <Tabs tabBar={sidebar ? props => <Sidebar {...props} /> : undefined}
            screenOptions={{
                headerShown: false,
                tabBarPosition: sidebar ? "left" : "bottom",
                tabBarLabelPosition: sidebar ? "beside-icon" : "below-icon",
                tabBarStyle: sidebar ? styles.rail : { backgroundColor: theme.opaqueCard, minHeight: 58 },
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
                    tabBarIcon: ({ focused, color }) => (
                        <Ionicons accessible={false} name={focused ? filled : outline} size={22} color={typeof color === "string" ? color : theme.text} />
                    ),
                }} />
            ))}
            <Tabs.Screen name="index" options={{ href: null }} />
        </Tabs>
    );
}

const styles = StyleSheet.create({
    sidebar: { width: 232, padding: 12, borderRightWidth: 1 },
    logo: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 16 },
    rail: { flex: 1, backgroundColor: "transparent", borderRightWidth: 0, paddingHorizontal: 0 },
    item: { minHeight: 48, borderRadius: 12, marginBottom: 4, paddingHorizontal: 8 },
    label: { fontSize: 16, fontWeight: "500" },
});
