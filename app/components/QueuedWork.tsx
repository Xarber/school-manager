// SPDX-License-Identifier: AGPL-3.0-only
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { ownerScope } from "@/data/outbox";
import { Action, Note, Section } from "./SchoolControls";

export function useCanQueue() {
    const { data } = useAccountData();
    return !!data.xcenter && !!ownerScope(data);
}

export default function QueuedWork() {
    return (
        <Section title={i18n.t("accountSync.waiting")} icon="cloud-upload-outline">
            <Note>{i18n.t("accountSync.queued")}</Note>
            <Action label={i18n.t("commonActions.back")} icon="chevron-back-outline"
                onPress={() => router.canGoBack() ? router.back() : router.replace("/profile")} />
        </Section>
    );
}
