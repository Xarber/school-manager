import { WhatsNew } from "@/components/ReleaseNotes";
import i18n from '@/constants/i18n';
import { getContentBackgroundColor } from '@/constants/colors';
import { useTheme } from "@/constants/useThemes";
import { Feather, FontAwesome } from "@expo/vector-icons";
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

function NativeTabsLayout() {
  const theme = useTheme();
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: getContentBackgroundColor(theme) }}
      edges={["top"]}
    >
      <NativeTabs
        backgroundColor={theme.opaqueCard}
        blurEffect={theme.type === "dark" ? "systemMaterialDark" : "systemMaterialLight"}
        iconColor={{ default: theme.text, selected: theme.primary }}
        labelStyle={{ default: { color: theme.text }, selected: { color: theme.primary } }}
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
        {/*
          <NativeTabs.Trigger name="ai">
            <NativeTabs.Trigger.Label>{i18n.t("root.tabs.ai.label")}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon sf="cpu" drawable="smart_toy" />
          </NativeTabs.Trigger>
        */}
        </NativeTabs>
    </SafeAreaView>
  );
}

function StandardTabsLayout() {
  const theme = useTheme();
  return (
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: theme.opaqueCard },
          tabBarHideOnKeyboard: true
        }}
      >
        <Tabs.Screen name="home" options={{ title: i18n.t("root.tabs.home.label"), tabBarIcon: ({ color, size }) => (
          <FontAwesome name="home" size={size} color={typeof color === "string" ? color : theme.text} />
        ), }} />
        <Tabs.Screen name="calendar" options={{ title: i18n.t("root.tabs.calendar.label"), tabBarIcon: ({ color, size }) => (
          <Feather name="calendar" size={size} color={typeof color === "string" ? color : theme.text} />
        ), }} />
        <Tabs.Screen name="registry" options={{ title: i18n.t("root.tabs.registry.label"), tabBarIcon: ({ color, size }) => (
          <Feather name="book" size={size} color={typeof color === "string" ? color : theme.text} />
        ), }} />
        <Tabs.Screen name="profile" options={{ title: i18n.t("root.tabs.profile.label"), tabBarIcon: ({ color, size }) => (
          <Feather name="user" size={size} color={typeof color === "string" ? color : theme.text} />
        ), }} />
        <Tabs.Screen name="ai" options={{ href: null }} />
        {/*
          <Tabs.Screen name="ai" options={{ title: i18n.t("root.tabs.ai.label"), href: null, tabBarIcon: ({ color, size }) => (
            <Feather name="cpu" size={size} color={color} />
          ), }} />
        */}
        <Tabs.Screen name="index" options={{ href: null }} />
      </Tabs>
  )
}

export default function TabLayout() {
  const isWeb = Platform.OS === "web";
  const renderMode = !isWeb ? "native" : "standard";

  return (
    <>
      {renderMode === "native" ? <NativeTabsLayout /> : <StandardTabsLayout />}
      <WhatsNew />
    </>
  );
}