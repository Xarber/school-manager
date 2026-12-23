import { useState } from "react";
import { Platform } from "react-native";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { notificationAddress, PushStatus, releaseBrowserSubscription, supportsPush } from "@/data/notifications";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, Note, Page, QueryStatus, Section } from "./SchoolControls";

const t = (key: string) => i18n.t("alerts." + key);

function Preferences() {
    const { locale } = useLanguage();
    const query = useSchoolQuery<PushStatus>("notifications");
    const [changed, setChanged] = useState<boolean>();
    const { request, run, error, busy } = useSchoolAction();
    const subscribed = query.data?.subscribed;
    const supported = supportsPush();
    const available = query.data?.enabled && (Platform.OS !== "web" || !!query.data.publicKey);
    const toggle = () => run(async () => {
        if (!query.data) return;
        setChanged(undefined);
        if (subscribed) {
            await request("notifications/unsubscribe");
            query.reload();
            await releaseBrowserSubscription();
        } else {
            const address = await notificationAddress(query.data.publicKey);
            await request("notifications/subscribe", { address, locale: locale === "it" ? "it" : "en" });
            query.reload();
        }
        setChanged(!subscribed);
    });
    return (
        <Section title={t("title")} icon="notifications-outline">
            <Note>{t("description")}</Note>
            <QueryStatus query={query} />
            {query.data && !query.loading && (
                <>
                    <Note strong>{t(subscribed ? "enabled" : "disabled")}</Note>
                    {!supported ? <Note>{t("unsupported")}</Note> : !available && <Note>{t("unavailable")}</Note>}
                    {((supported && available) || subscribed) && (
                        <Action label={t(subscribed ? "off" : "on")} busy={busy} onPress={toggle} primary={!subscribed}
                            icon={subscribed ? "notifications-off-outline" : "notifications-outline"} />
                    )}
                </>
            )}
            {changed === subscribed && changed !== undefined && !query.loading && <Note>{i18n.t("commonActions.saved")}</Note>}
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

export default function NotificationSettings() {
    return <Page title={t("title")} managed><Preferences /></Page>;
}
