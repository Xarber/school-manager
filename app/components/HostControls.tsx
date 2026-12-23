import { useState } from "react";
import i18n from "@/constants/i18n";
import { ServerDetails } from "@/data/serverTrust";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Note, QueryStatus, Section } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";
import { CopyText } from "./ServerSwitcher";

const t = (key: string) => i18n.t("hosting." + key);
const controls = ["pauseEnrollment", "pauseUploads", "pausePublishing"] as const;
type Policy = Record<typeof controls[number], boolean>;
type Status = {
    identity: ServerDetails;
    code: string;
    revision: number;
    changedAt?: number;
    policy: Policy;
    uptime: number;
    uploadsConfigured: boolean;
    legacy: boolean;
    metrics?: {
        active: number;
        sampled: number;
        failed: number;
        interrupted: number;
        p95Ms: number | null;
        memoryBytes: number;
    };
};

function PolicyEditor({ status, reload }: { status: Status; reload: () => void }) {
    const { request, run, busy, error } = useSchoolAction();
    const [policy, setPolicy] = useState(status.policy);
    const changed = controls.some(key => status.policy[key] !== policy[key]);
    const save = () => run(async () => {
        await request("hosting/policy", { policy, revision: status.revision });
        reload();
    });

    return (
        <Disclosure title={t("policy")} icon="construct-outline">
            {status.changedAt && <Note>{new Date(status.changedAt).toLocaleString(i18n.locale)}</Note>}
            {controls.map(key => <OptionLine key={key} title={t(key)} checked={policy[key]} disabled={busy}
                onPress={() => setPolicy({ ...policy, [key]: !policy[key] })} />)}
            {error && <Note alert>{error}</Note>}
            {changed && <ConfirmAction key={JSON.stringify(policy)} label={t("apply")} prompt={t("consequences")}
                busy={busy} onPress={save} primary icon="save-outline" />}
        </Disclosure>
    );
}

function ServerStatus() {
    const status = useSchoolQuery<Status>("hosting/status");
    const data = status.data;
    return (
        <>
            <QueryStatus query={status} />
            {data && <>
                <Note strong>{data.identity.name} · {t(data.identity.environment)} · v{data.identity.version}</Note>
                <Note>{data.identity.origin}</Note>
                <Disclosure title={t("code")} icon="key-outline">
                    <Note>{data.code}</Note>
                    <CopyText value={data.code} label={i18n.t("commonActions.copy")} />
                </Disclosure>
                <Disclosure title={t("status")} icon="pulse-outline">
                    <Note>{i18n.t("hosting.uptime", { minutes: Math.floor(data.uptime / 60) })}</Note>
                    {!!data.identity.revision && <Note>{data.identity.revision}</Note>}
                    {data.uploadsConfigured && <Note>{t("uploads")}</Note>}
                    {data.legacy && <Note>{t("legacy")}</Note>}
                    {data.metrics && <>
                        <Note>{i18n.t("hosting.process", {
                            active: data.metrics.active, memory: Math.round(data.metrics.memoryBytes / 1024 / 1024),
                        })}</Note>
                        <Note>{i18n.t("hosting.requests", { ...data.metrics })}</Note>
                        {data.metrics.p95Ms !== null && (
                            <Note>{i18n.t("hosting.duration", { ms: data.metrics.p95Ms })}</Note>
                        )}
                    </>}
                </Disclosure>
                <PolicyEditor key={data.revision} status={data} reload={status.reload} />
                <Action label={i18n.t("commonActions.refresh")} disabled={status.loading}
                    icon="refresh-outline" onPress={status.reload} />
            </>}
        </>
    );
}

export default function HostControls() {
    return (
        <Section>
            <Disclosure title={t("management")} icon="server-outline">
                <ServerStatus />
            </Disclosure>
        </Section>
    );
}
