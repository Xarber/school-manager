import { useState } from "react";
import i18n from "@/constants/i18n";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { useUserData } from "@/data/UserDataContext";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import { IssueSchoolCode } from "./SchoolAdmission";

const t = (key: string) => i18n.t("school." + key);
type Member = {
    id: string;
    revision: number;
    name: { _id: string; name: string; surname: string; username?: string };
    administrator: boolean;
    disabled: boolean;
};

export function CreateSchool({ close, created }: { close: () => void; created: (id: string) => void }) {
    const [name, setName] = useState("");
    const [city, setCity] = useState("");
    const [domain, setDomain] = useState("");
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

export function SchoolOffice({ schoolId, admin }: { schoolId: string; admin: boolean }) {
    const { data: user } = useUserData();
    const members = useSchoolQuery<{ data: Member[] }>("schools/members", { schoolId });
    const [filter, setFilter] = useState("");
    const { request, run, error, busy } = useSchoolAction();
    const change = (member: Member, action: string) => run(async () => {
        await request("schools/member", { schoolId, id: member.id, revision: member.revision, action });
        members.reload();
    });

    return (
        <>
            <IssueSchoolCode schoolId={schoolId} />
            <Section icon="people-outline" title={t("members")}>
                <Field label={i18n.t("commonActions.search")} value={filter} onChangeText={setFilter} />
                <QueryStatus query={members} />
                {!!error && <Note alert>{error}</Note>}
                {members.data?.data.length === 0 && <Note>{t("noMembers")}</Note>}
            </Section>
            {members.data?.data.map(member => {
                const { name, surname, username, _id } = member.name;
                const label = [name, surname, username && "@" + username].filter(Boolean).join(" ");
                if (!label.toLowerCase().includes(filter.trim().toLowerCase())) return null;
                const self = _id === user.userInfo._id;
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
