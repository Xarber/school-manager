import { useEffect, useRef, useState } from "react";
import { Platform, Settings } from "react-native";
import { router, usePathname } from "expo-router";
import * as QuickActions from "expo-quick-actions";
import type { NotificationResponse } from "expo-notifications";
import { useAppLockContext } from "@/constants/AuthContext";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import { assistantAction, canOpenShortcut, schoolActions } from "@/data/shortcuts";
import { notificationAddress, PushStatus, supportsPush } from "@/data/notifications";
import { useSchoolApi } from "@/utils/useSchoolApi";

type PendingAction = { source: "launcher" | "notification"; id: string; expires?: number };

export default function DeviceShortcuts() {
    const { locale } = useLanguage();
    const [pending, setPending] = useState<PendingAction | undefined>(() =>
        QuickActions.initial ? { source: "launcher", id: QuickActions.initial.id } : undefined);
    const handled = useRef("");
    const { isAuthenticated } = useAppLockContext();
    const user = useUserData();
    const account = useAccountData();
    const api = useSchoolApi();
    const pathname = usePathname();

    useEffect(() => {
        const events = QuickActions.addListener(action => setPending({ source: "launcher", id: action.id }));
        return () => events.remove();
    }, []);

    useEffect(() => {
        if (Platform.OS !== "ios") return;
        const key = "SchoolManagerAssistantAction";
        const consume = () => {
            const value = Settings.get(key);
            if (!value) return;
            Settings.set({ [key]: null });
            const action = assistantAction(value);
            if (action) setPending({ source: "launcher", ...action });
        };
        const handle = Settings.watchKeys(key, consume);
        consume();
        return () => Settings.clearWatch(handle);
    }, []);

    useEffect(() => {
        const shortcuts = schoolActions.shortcuts.slice(0, QuickActions.maxCount ?? 4).map(({ id, key, icon }) => ({
            id, title: i18n.t(key, { locale }),
            icon: Platform.OS === "ios" ? icon : undefined,
        }));
        void QuickActions.isSupported().then(supported => supported ? QuickActions.setItems(shortcuts) : undefined)
            .catch(() => undefined);
    }, [locale]);

    useEffect(() => {
        if (!supportsPush() || !account.data.xcenter) return;
        const controller = new AbortController();
        const { signal } = controller;
        const subscriptions: { remove: () => void }[] = [];
        const listen = async () => {
            const notifications = await import("expo-notifications");
            if (signal.aborted) return;
            const respond = (response: NotificationResponse | null) => {
                const notification = response?.notification.request;
                if (!notification || notification.identifier === handled.current
                    || notification.content.data?.screen !== "registry") return;
                handled.current = notification.identifier;
                notifications.clearLastNotificationResponse();
                setPending({ source: "notification", id: "registry" });
            };
            subscriptions.push(notifications.addNotificationResponseReceivedListener(respond));
            respond(notifications.getLastNotificationResponse());
            subscriptions.push(notifications.addPushTokenListener(async token => {
                try {
                    const status = await api<PushStatus>("notifications", null, signal);
                    if (signal.aborted || !status.enabled || !status.subscribed) return;
                    const address = await notificationAddress(null, token);
                    if (!signal.aborted) await api("notifications/subscribe", {
                        address, locale: locale === "it" ? "it" : "en", rotate: true,
                    }, signal);
                } catch {
                    // Revocation and a concurrent sign-out always win over renewal.
                }
            }));
        };
        void listen().catch(() => undefined);
        return () => {
            controller.abort();
            for (const subscription of subscriptions) subscription.remove();
        };
    }, [account.data.xcenter, api, locale]);

    useEffect(() => {
        if (!pending || user.loading || account.loading || !isAuthenticated || !canOpenShortcut(pathname)) return;
        const path = schoolActions.resolve(pending.source, pending.id);
        const frame = requestAnimationFrame(() => {
            setPending(undefined);
            if (path && (!pending.expires || pending.expires > Date.now())) router.push(path);
        });
        return () => cancelAnimationFrame(frame);
    }, [pending, pathname, isAuthenticated, user.loading, account.loading]);

    return null;
}
