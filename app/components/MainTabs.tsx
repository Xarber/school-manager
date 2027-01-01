import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";
import { useWindowDimensions } from "@/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";

export default function NativeTabsLayout() {
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const android = Platform.OS === "android";
  const light = theme.type === "light";
  useLanguage();
  // Android clips even the selected label at the largest text settings.
  // Leave the full name on the tab for TalkBack and in the page header.
  const available = width / Math.max(1, fontScale);
  const labels = android && available < 270 ? "unlabeled" : available < 380 ? "selected" : "labeled";
  // On Android the stack toolbar consumes the status inset. A second
  // inset here left an empty bar above every title on a cutout display.
  return (
    <SafeAreaView style={{ flex: 1 }} edges={android ? [] : ["top"]}>
      <NativeTabs
        backgroundColor={android && light ? "#f7f8fb" : theme.opaqueCard}
        blurEffect={theme.type === "dark" ? "systemMaterialDark" : "systemMaterialLight"}
        labelVisibilityMode={labels}
        indicatorColor={theme.link + "1a"}
        iconColor={{ default: theme.text, selected: theme.link }}
        labelStyle={{ default: { color: theme.text }, selected: { color: theme.link } }}
      >
        <NativeTabs.Trigger name="home" accessibilityLabel={i18n.t("root.tabs.home.label")}>
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.home.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="house.fill" md="home"/>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="calendar" accessibilityLabel={i18n.t("root.tabs.calendar.label")}>
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.calendar.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="calendar" md="event" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="registry" accessibilityLabel={i18n.t("root.tabs.registry.label")}>
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.registry.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="book.closed" md="menu_book" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile" accessibilityLabel={i18n.t("root.tabs.profile.label")}>
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.profile.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person" md="person" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="ai" accessibilityLabel={i18n.t("root.tabs.ai.label")}>
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.ai.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </SafeAreaView>
  );
}
