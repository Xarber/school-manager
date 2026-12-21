import { useState, useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";
import { Action, ConfirmAction, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import { ResultLine, AttendanceLine } from "@/components/Results";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Attendance, Member, memberLabel, Result } from "@/data/register";
import { useUserData } from "@/data/UserDataContext";
import i18n from "@/constants/i18n";

type Group = { id: string; name: string };
type Report = Group & { grades: Result[]; attendance: Attendance[] };
type Link = {
    id: string;
    revision: number;
    owner: boolean;
    name: Member;
    status: "pending" | "approved";
    classes: string[];
};
type Directory = { links: Link[]; classes: Group[] };

const t = (key: string) => i18n.t("family." + key);

function Invite() {
    const [ticket, setTicket] = useState<{ code: string; until: number }>();
    const { request, run, busy, error } = useSchoolAction();
    useFocusEffect(useCallback(() => {
        if (!ticket) return;
        const hide = () => setTicket(undefined);
        const timer = setTimeout(hide, Math.max(0, ticket.until - Date.now()));
        const listener = AppState.addEventListener("change", stage => { if (stage !== "active") hide(); });
        return () => { clearTimeout(timer); listener.remove(); };
    }, [ticket]));

    const invite = () => run(async () => {
        const requested = Date.now();
        const { code, expiresIn } = await request<{ code: string; expiresIn: number }>("family/invite");
        setTicket({ code, until: requested + expiresIn * 1000 });
    });
    return (
        <Section title={t("invite")} icon="person-add-outline">
            <Note>{t("inviteInfo")}</Note>
            {ticket && <Note strong>{ticket.code}</Note>}
            <Action label={ticket ? t("hide") : t("generate")} primary={!ticket} busy={busy}
                onPress={ticket ? () => setTicket(undefined) : invite} />
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

function Claim({ reload }: { reload: () => void }) {
    const [code, setCode] = useState("");
    const [sent, setSent] = useState(false);
    const { request, run, busy, error } = useSchoolAction();
    const claim = () => run(async () => {
        await request("family/request", { code: code.trim() });
        setCode("");
        setSent(true);
        reload();
    }, cause => [403, 404].includes(cause.status) ? t("invalid") : undefined);
    return (
        <Section title={t("claim")} icon="people-outline">
            <Note>{t("claimInfo")}</Note>
            <Field label={t("code")} value={code} autoCorrect={false} autoCapitalize="characters"
                onChangeText={value => { setSent(false); setCode(value); }} editable={!busy} />
            <Action label={t("request")} icon="paper-plane-outline" disabled={!/^[A-Fa-f0-9]{24}$/.test(code.trim())}
                busy={busy} onPress={claim} />
            {sent && <Note>{t("sent")}</Note>}
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

function StudentReport({ id }: { id: string }) {
    const query = useSchoolQuery<{ data: Report[] }>("family/report", { id });
    return (
        <>
            <QueryStatus query={query} />
            {!query.loading && query.data?.data.length === 0 && <Note>{t("none")}</Note>}
            {!query.loading && query.data?.data.map(group => (
                <Section key={group.id} title={group.name} icon="school-outline">
                    <Note strong>{i18n.t("register.grades")}</Note>
                    {!group.grades.length && <Note>{i18n.t("register.noGrades")}</Note>}
                    {group.grades.map((result, index) => <ResultLine key={result.addedAt + index} result={result} />)}
                    <Note strong>{i18n.t("register.attendance")}</Note>
                    {!group.attendance.length && <Note>{i18n.t("register.noMarks")}</Note>}
                    {group.attendance.map(entry => <AttendanceLine key={entry.date} entry={entry} />)}
                </Section>
            ))}
            <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={query.reload} disabled={query.loading} />
        </>
    );
}

function Permission({ link, groups, reload }: { link: Link; groups: Group[]; reload: () => void }) {
    const { request, run, busy, error } = useSchoolAction();
    const [view, setView] = useState(false);
    const [classes, setClasses] = useState(link.classes.filter(id => groups.some(group => group.id === id)));
    const approved = link.status === "approved";
    const update = (status: "approved" | "revoked") => run(async () => {
        await request("family/update", { id: link.id, revision: link.revision, status, classes });
        setView(false);
        reload();
    });
    const choose = (id: string) => setClasses(current => current.includes(id)
        ? current.filter(item => item !== id) : [...current, id]);

    return (
        <Section title={memberLabel(link.name)} icon="person-circle-outline">
            <Note>{t(link.owner ? "guardian" : "student")} · {t(link.status)}</Note>
            {link.owner ? (
                <>
                    <Note>{groups.length ? t("choose") : t("none")}</Note>
                    <Row>
                        {groups.map(group => (
                            <Action key={group.id} label={group.name} selected={classes.includes(group.id)} disabled={busy}
                                icon={classes.includes(group.id) ? "checkbox-outline" : "square-outline"} onPress={() => choose(group.id)} />
                        ))}
                    </Row>
                    <ConfirmAction label={t(approved ? "update" : "approve")} icon="checkmark-outline"
                        prompt={i18n.t("family.confirm", { name: memberLabel(link.name) })}
                        disabled={!classes.length} busy={busy} onPress={() => update("approved")} />
                </>
            ) : approved && (
                <>
                    <Action label={t(view ? "hideReport" : "report")} onPress={() => setView(!view)} icon="reader-outline" />
                    {view && <StudentReport id={link.id} />}
                </>
            )}
            <ConfirmAction label={t(approved ? "revoke" : "decline")} danger busy={busy} prompt={t("stop")}
                onPress={() => update("revoked")} icon="close-circle-outline" />
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

function FamilyDirectory() {
    const user = useUserData();
    const directory = useSchoolQuery<Directory>("family/list", {});
    return (
        <>
            <Row>
                <Note strong>{t("links")}</Note>
                <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline"
                    onPress={directory.reload} disabled={directory.loading} />
            </Row>
            <QueryStatus query={directory} />
            {!directory.loading && directory.data?.links.map(link => (
                <Permission key={link.id + link.revision} link={link} groups={directory.data!.classes} reload={directory.reload} />
            ))}
            {directory.data?.links.length === 0 && <Note>{t("empty")}</Note>}
            {user.data.userInfo.role === "student" && <Invite />}
            <Claim reload={directory.reload} />
        </>
    );
}

export default function Family() {
    return <Page title={t("title")} managed><FamilyDirectory /></Page>;
}
