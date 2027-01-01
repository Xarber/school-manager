// SPDX-License-Identifier: AGPL-3.0-only
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { cancelSubmission, Change, ownerScope } from "@/data/outbox";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Note, Section } from "./SchoolControls";

export function useCanQueue() {
    const { data } = useAccountData();
    return !!data.xcenter && !!ownerScope(data);
}

export function PendingRequest({ item, description, conflict }: { item: Change; description: string; conflict: string }) {
    const { data } = useAccountData();
    const { run, busy, error } = useSchoolAction();
    const label = item.issue === "conflict" ? conflict : i18n.t("accountSync." + (item.issue || "waiting"));
    return (
        <>
            <Note strong alert={!!item.issue}>{label}</Note>
            <Note>{description}</Note>
            {!!error && <Note alert>{error}</Note>}
            <ConfirmAction label={i18n.t("accountSync.cancelSend")} prompt={i18n.t("accountSync.cancelWarning")}
                danger busy={busy} onPress={() => run(() => cancelSubmission(data, item.id))} />
        </>
    );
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
