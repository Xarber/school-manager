import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { router, usePathname } from "expo-router";
import * as QuickActions from "expo-quick-actions";
import type { NotificationResponse } from "expo-notifications";
import { useAppLockContext } from "@/constants/AuthContext";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import { destination, shortcutIds } from "@/data/shortcuts";
import { notificationAddress, PushStatus, supportsPush } from "@/data/notifications";
import { useSchoolApi } from "@/utils/useSchoolApi";

const items = {
    homework: { icon: "compose", key: "agenda.ownHomework" },
    calendar: { icon: "date", key: "root.tabs.calendar.label" },
    study: { icon: "time", key: "study.new" },
    search: { icon: "search", key: "root.tabs.ai.label" },
} as const;

export default function DeviceShortcuts() {
    const { locale } = useLanguage();
    const [pending, setPending] = useState(QuickActions.initial?.id);
    const handled = useRef("");
    const { isAuthenticated } = useAppLockContext();
    const user = useUserData();
    const account = useAccountData();
    const api = useSchoolApi();
    const pathname = usePathname();

    useEffect(() => {
        const events = QuickActions.addListener(action => setPending(action.id));
        return () => events.remove();
    }, []);

    useEffect(() => {
        const shortcuts = shortcutIds.slice(0, QuickActions.maxCount ?? 4).map(id => ({
            id, title: i18n.t(items[id].key, { locale }),
            icon: Platform.OS === "ios" ? items[id].icon : undefined,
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
                setPending("registry");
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
        if (!pending || user.loading || account.loading || !isAuthenticated || pathname === "/"
            || pathname.startsWith("/welcome") || pathname.startsWith("/modal")) return;
        const path = destination(pending);
        const frame = requestAnimationFrame(() => {
            setPending(undefined);
            if (path) router.push(path);
        });
        return () => cancelAnimationFrame(frame);
    }, [pending, pathname, isAuthenticated, user.loading, account.loading]);

    return null;
}
