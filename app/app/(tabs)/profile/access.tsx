import { useState } from "react";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, Field, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import HostControls from "@/components/HostControls";
import Administration from "@/components/Administration";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("management." + key);
type RoleStatus = {
    role: "student" | "teacher" | "admin";
    operator?: boolean;
    request?: { status: "pending" | "rejected" | "approved"; createdAt: number };
};

function Access() {
    const role = useSchoolQuery<RoleStatus>("management/teacher");
    const [reason, setReason] = useState("");
    const { request, run, error, busy } = useSchoolAction();
    const send = () => run(async () => {
        await request("management/teacher", { reason: reason.trim() });
        setReason("");
        role.reload();
    });
    const current = role.data;
    const pending = current?.request?.status === "pending";
    return (
        <>
            <Section title={t("role")} icon="id-card-outline">
                <QueryStatus query={role} />
                {!!current && <Note strong>{t(current.role)}</Note>}
                {current?.role === "student" && (
                    pending ? <Note>{t("pending")}</Note> : (
                        <>
                            {current.request?.status === "rejected" && <Note>{t("rejected")}</Note>}
                            <Note>{t("review")}</Note>
                            <Field label={t("reason")} multiline maxLength={500}
                                value={reason} onChangeText={setReason} editable={!busy} />
                            <Action label={t("apply")} primary icon="paper-plane-outline" onPress={send}
                                disabled={!reason.trim() || role.loading} busy={busy} />
                        </>
                    )
                )}
                {current?.role === "teacher" && <Note>{t("approved")}</Note>}
                {!!error && <Note alert>{error}</Note>}
                <Action label={i18n.t("commonActions.refresh")} onPress={role.reload} disabled={role.loading || busy}
                    icon="refresh-outline" />
            </Section>
            {current?.operator && <HostControls />}
            {current?.role === "admin" && <Administration />}
        </>
    );
}

export default function AccountAccess() {
    return <Page title={t("access")} managed><Access /></Page>;
}
