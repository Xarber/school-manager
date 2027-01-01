import { useState } from "react";
import i18n from "@/constants/i18n";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { useUserData } from "@/data/UserDataContext";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import { SchoolList } from "./SchoolDirectory";
import { schoolPerson, type SchoolDirectory, type SchoolPerson, type SchoolReport } from "@/data/school";

const t = (key: string) => i18n.t("school." + key);
type Member = {
    id: string;
    revision: number;
    name: { _id: string; name: string; surname: string; username?: string };
    administrator: boolean;
    disabled: boolean;
};

export function CreateSchool({ close, created, suggestedDomain = "" }: {
    close: () => void;
    created: (id: string) => void;
    suggestedDomain?: string;
}) {
    const [name, setName] = useState("");
    const [city, setCity] = useState("");
    const [domain, setDomain] = useState(suggestedDomain);
    const { request, run, error, busy } = useSchoolAction();
    const create = () => run(async () => {
        const result = await request<{ id: string }>("schools/create", { name, city, domain: domain.trim() });
        created(result.id);
    }, cause => cause.status === 409 ? t("exists") : undefined);
    return (
        <Section icon="school-outline" title={t("create")}>
            <Field label={t("name")} value={name} onChangeText={setName} maxLength={100} />
            <Field label={t("city")} value={city} onChangeText={setCity} maxLength={100} />
            <Field label={t("domain")} value={domain} onChangeText={setDomain}
                maxLength={253} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Note>{t("domainInfo")}</Note>
            {!!error && <Note alert>{error}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={close} disabled={busy} />
                <Action label={t("create")} icon="add-outline" primary busy={busy} onPress={create}
                    disabled={!name.trim() || !domain.trim().includes(".") || /[\s/@:]/.test(domain.trim())} />
            </Row>
        </Section>
    );
}

type DirectoryProps = {
    directory: SchoolDirectory;
    close: () => void;
    reload: () => void;
    add: (domain: string) => void;
    open: (id: string) => void;
};

export function ManageSchools({ directory, close, reload, add, open }: DirectoryProps) {
    const [query, setQuery] = useState("");
    const { request, run, error, busy } = useSchoolAction();
    const dismiss = ({ id, requestId, revision }: SchoolReport) => run(async () => {
        await request("schools/dismiss-domain", { id, requestId, revision });
        reload();
    }, cause => {
        if (cause.status === 404 || cause.status === 409) {
            reload();
            return t("reportChanged");
        }
    });
    const schools = directory.schools.filter(item =>
        [item.name, item.city, item.domain].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    ).sort((a, b) => a.name.localeCompare(b.name));

    return (
        <>
            <Section icon="settings-outline" title={t("manage")}>
                <Row>
                    <Action label={t("all")} icon="chevron-back" plain onPress={close} />
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={reload} />
                </Row>
                <Action label={t("create")} icon="add-circle-outline" primary onPress={() => add("")} />
                {!!error && <Note alert>{error}</Note>}
            </Section>
            {!!directory.reports?.length && (
                <Section icon="mail-unread-outline" title={t("domainRequests")}>
                    <Note>{t("checkDomain")}</Note>
                    {directory.reports.map(report => (
                        <Row key={report.requestId}>
                            <Action label={report.domain} icon="add-outline" disabled={busy}
                                onPress={() => add(report.domain)} />
                            <ConfirmAction icon="close-outline" label={t("dismissDomain")} plain
                                prompt={i18n.t("school.dismissNotice", { domain: report.domain })}
                                onPress={() => dismiss(report)} disabled={busy} />
                        </Row>
                    ))}
                </Section>
            )}
            {!!directory.schools.length && (
                <Section>
                    <Field label={t("find")} value={query} onChangeText={setQuery} autoCorrect={false} />
                    {schools.length ? <SchoolList schools={schools} open={open} /> : <Note>{t("noSchool")}</Note>}
                </Section>
            )}
        </>
    );
}

type Transfer = {
    id: string;
    requestId: string;
    revision: number;
    approved: boolean;
    email: string;
    from: SchoolPerson;
    to: SchoolPerson;
};

function EmailTransfers({ schoolId, close }: { schoolId: string; close: () => void }) {
    const reviews = useSchoolQuery<{ data: Transfer[] }>("schools/transfers", { schoolId });
    const { request, run, error, busy } = useSchoolAction();
    const decide = (review: Transfer, approve: boolean) => run(async () => {
        const { id, requestId, revision } = review;
        await request("schools/transfer", { schoolId, id, requestId, revision, approve });
        reviews.reload();
    }, cause => cause.status === 409 ? t("transferChanged") : undefined);

    return (
        <>
            <Section icon="swap-horizontal-outline" title={t("transfers")}>
                <Action label={t("members")} icon="chevron-back" plain onPress={close} disabled={busy} />
                <QueryStatus query={reviews} />
                {!!error && <Note alert>{error}</Note>}
                {reviews.data?.data.length === 0 && <Note>{t("noTransfers")}</Note>}
                <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={reviews.reload}
                    disabled={busy || reviews.loading} />
            </Section>
            {reviews.data?.data.map(review => (
                <Section key={review.requestId + ":" + review.revision} icon="mail-outline" title={review.email}>
                    <Note>{i18n.t("school.currentOwner", { person: schoolPerson(review.from) })}</Note>
                    <Note strong>{i18n.t("school.nextOwner", { person: schoolPerson(review.to) })}</Note>
                    <Note>{t(review.approved ? "alreadyApproved" : "transferInfo")}</Note>
                    <ConfirmAction label={t(review.approved ? "finishTransfer" : "approveTransfer")}
                        icon="swap-horizontal-outline" prompt={t("approveInfo")} disabled={busy || reviews.loading}
                        danger onPress={() => decide(review, true)} />
                    {!review.approved && (
                        <ConfirmAction label={t("denyTransfer")} icon="close-circle-outline" prompt={t("denyInfo")}
                            disabled={busy || reviews.loading} onPress={() => decide(review, false)} />
                    )}
                </Section>
            ))}
        </>
    );
}

export function SchoolOffice({ schoolId, admin }: { schoolId: string; admin: boolean }) {
    const { data: user } = useUserData();
    const [reviewing, setReviewing] = useState(false);
    const members = useSchoolQuery<{ data: Member[] }>("schools/members", { schoolId }, !reviewing);
    const [filter, setFilter] = useState("");
    const { request, run, error, busy } = useSchoolAction();
    const change = (member: Member, action: string) => run(async () => {
        await request("schools/member", { schoolId, id: member.id, revision: member.revision, action });
        members.reload();
    });

    if (reviewing) return <EmailTransfers schoolId={schoolId} close={() => setReviewing(false)} />;
    return (
        <>
            <Section icon="people-outline" title={t("members")}>
                <Action label={t("transfers")} icon="swap-horizontal-outline" disabled={busy} onPress={() => setReviewing(true)} />
                <Field label={i18n.t("commonActions.search")} value={filter} onChangeText={setFilter} />
                <QueryStatus query={members} />
                {!!error && <Note alert>{error}</Note>}
                {members.data?.data.length === 0 && <Note>{t("noMembers")}</Note>}
            </Section>
            {members.data?.data.map(member => {
                const label = schoolPerson(member.name);
                if (!label.toLowerCase().includes(filter.trim().toLowerCase())) return null;
                const self = member.name._id === user.userInfo._id;
                const access = member.disabled ? "enable" : "disable";
                const role = member.administrator ? "demote" : "appoint";
                return (
                    <Section key={member.id} icon="person-outline" title={label}>
                        <Note>{t(member.disabled ? "disabled" : member.administrator ? "administrator" : "verified")}</Note>
                        <Row>
                            {!self && !member.administrator && (
                                <ConfirmAction label={t(access)} prompt={t(access + "Info")} disabled={busy}
                                    onPress={() => change(member, access)} danger={!member.disabled} />
                            )}
                            {admin && !self && !member.disabled && (
                                <ConfirmAction label={t(role)} prompt={t(role + "Info")} disabled={busy}
                                    onPress={() => change(member, member.administrator ? "remove" : "appoint")} />
                            )}
                        </Row>
                    </Section>
                );
            })}
        </>
    );
}
