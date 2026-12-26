import { NativeTabs } from "expo-router/native-tabs";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";

export default function NativeTabsLayout() {
  const theme = useTheme();
  useLanguage();
  // The root already paints the status area and each stack owns its page.
  // Leave the inset wrapper clear to avoid filling the whole screen again.
  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <NativeTabs
        backgroundColor={theme.opaqueCard}
        blurEffect={theme.type === "dark" ? "systemMaterialDark" : "systemMaterialLight"}
        iconColor={{ default: theme.text, selected: theme.link }}
        labelStyle={{ default: { color: theme.text }, selected: { color: theme.link } }}
      >
        <NativeTabs.Trigger name="home">
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.home.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="house.fill" md="home"/>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="calendar">
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.calendar.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="calendar" md="event" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="registry">
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.registry.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="book.closed" md="menu_book" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.profile.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person" md="person" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="ai">
          <NativeTabs.Trigger.Label>{i18n.t("root.tabs.ai.label")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </SafeAreaView>
  );
}
