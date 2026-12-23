import Constants, { ExecutionEnvironment } from "expo-constants";
import { isDevice } from "expo-device";
import { Platform } from "react-native";
import type { DevicePushToken } from "expo-notifications";
import i18n from "@/constants/i18n";
import { ApiError } from "@/utils/useSchoolApi";

export type PushStatus = { enabled: boolean; subscribed: boolean; publicKey: string | null };
type Address = { type: "expo"; token: string } | { type: "web"; endpoint: string; keys: Record<string, string> };

export function supportsPush() {
    if (Platform.OS !== "web") return isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
    return typeof window !== "undefined" && window.isSecureContext && "PushManager" in window
        && "Notification" in window && "serviceWorker" in navigator;
}

function permissionDenied() {
    return new ApiError(i18n.t("alerts.denied"), 403);
}

async function browserAddress(publicKey: string | null): Promise<Address> {
    if (!publicKey) throw new ApiError(i18n.t("alerts.unavailable"), 503);
    if (await Notification.requestPermission() !== "granted") throw permissionDenied();
    const worker = await navigator.serviceWorker.getRegistration();
    if (!worker?.active) throw new ApiError(i18n.t("alerts.worker"), 503);
    // The browser checks that a current subscription uses this same public
    // key. Never silently replace a grant from another deployment.
    const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    const { endpoint, keys } = subscription.toJSON();
    if (!keys?.auth || !keys.p256dh || !endpoint) throw permissionDenied();
    return { type: "web", endpoint, keys };
}

export async function notificationAddress(publicKey: string | null, rotated?: DevicePushToken): Promise<Address> {
    if (!supportsPush()) throw new ApiError(i18n.t("alerts.unsupported"), 503);
    if (Platform.OS === "web") return browserAddress(publicKey);
    const notifications = await import("expo-notifications");
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) throw new ApiError(i18n.t("alerts.unavailable"), 503);

    if (Platform.OS === "android") {
        await notifications.setNotificationChannelAsync("school", {
            name: i18n.t("alerts.title"), importance: notifications.AndroidImportance.DEFAULT,
        });
    }
    const permission = await notifications.getPermissionsAsync();
    if (!permission.granted && (rotated || !permission.canAskAgain ||
        !(await notifications.requestPermissionsAsync()).granted)) throw permissionDenied();

    const result = await notifications.getExpoPushTokenAsync({ projectId, devicePushToken: rotated });
    return { type: "expo", token: result.data };
}

export async function releaseBrowserSubscription() {
    if (Platform.OS !== "web" || !supportsPush()) return;
    const worker = await navigator.serviceWorker.getRegistration();
    const subscription = await worker?.pushManager.getSubscription();
    if (subscription && !await subscription.unsubscribe()) throw new ApiError(i18n.t("alerts.browser"), 503);
}
