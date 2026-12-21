import { useState } from "react";
import { View } from "react-native";
import { Action, ConfirmAction, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import DateField from "@/components/DateField";
import { AttendanceLine } from "@/components/Results";
import { CachedReport } from "@/components/GradeSummary";
import { useOwnRegister, useRoster } from "@/data/useRegister";
import { attendanceOptions, DayRegister, Mark, Member, memberLabel } from "@/data/register";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { dayKey } from "@/utils/schoolDates";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("register." + key);

function PersonalAttendance() {
    const query = useOwnRegister("attendance");
    return (
        <Section title={t("attendance")} icon="calendar-outline">
            <Action label={i18n.t("commonActions.refresh")} disabled={query.loading} icon="refresh-outline" onPress={query.reload} />
            <QueryStatus query={query} />
            {query.cached && <CachedReport captured={query.captured} />}
            {!query.rows.length && !query.loading && !query.error && <Note>{t("noMarks")}</Note>}
            {query.rows.map(row => <AttendanceLine key={row.date} entry={row} />)}
        </Section>
    );
}

function Register({ classid, students }: { classid: string; students: Member[] }) {
    const [day, setDay] = useState(() => new Date());
    const [search, setSearch] = useState("");
    const [changes, setChanges] = useState<Record<string, Mark>>({});
    const [revision, setRevision] = useState<number>();
    const [saved, setSaved] = useState(false);
    const date = dayKey(day);
    const query = useSchoolQuery<{ data: DayRegister }>("classes/attendance/get", { classid, date });
    const { run, request, error, busy, clear } = useSchoolAction();
    const sheet = query.data?.data;
    const pending = Object.keys(changes).length;
    const conflict = pending > 0 && !!sheet && revision !== sheet._revision;
    const visible = students.filter(person => memberLabel(person).toLowerCase().includes(search.trim().toLowerCase()));

    const update = (id: string, value: Mark) => {
        if (!sheet || conflict) return;
        setSaved(false);
        setRevision(sheet._revision);
        setChanges(previous => {
            const next = { ...previous };
            if (value === sheet.marks[id] || value === previous[id]) delete next[id];
            else next[id] = value;
            return next;
        });
    };
    const reset = () => {
        clear();
        setChanges({});
        setRevision(undefined);
        query.reload();
    };
    const submit = () => run(async () => {
        if (!sheet || conflict || !pending) return;
        await request("classes/attendance/update", { classid, date, marks: changes, _revision: revision });
        setSaved(true);
        reset();
    }, cause => cause.status === 409 ? t("conflict") : undefined);

    return (
        <>
            <Section title={t("attendance")} icon="calendar-outline">
                {pending > 0 ? <Note strong>{day.toLocaleDateString(i18n.locale, { dateStyle: "long" })}</Note>
                    : <DateField mode="date" value={day} onChange={value => { setDay(value); setSaved(false); clear(); }} />}
                {students.length > 8 && <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />}
                <Note>{t("markInfo")}</Note>
                <QueryStatus query={query} />
                {!!error && <Note alert>{error}</Note>}
                {conflict && <Note alert>{t("conflict")}</Note>}
                {saved && <Note strong>{i18n.t("commonActions.saved")}</Note>}
                {!visible.length && <Note>{students.length ? i18n.t("commonActions.noResults") : t("noStudents")}</Note>}
            </Section>
            {sheet && visible.map(person => {
                const mark = changes[person._id] || sheet.marks[person._id];
                return (
                    <Section key={person._id} title={memberLabel(person)} icon="person-outline">
                        {!mark && <Note>{t("unmarked")}</Note>}
                        <Row>
                            {attendanceOptions.map(value => (
                                <Action key={value} label={t(value)} selected={mark === value} disabled={busy || conflict}
                                    icon={mark === value ? "checkmark-circle" : "ellipse-outline"}
                                    onPress={() => update(person._id, value)} />
                            ))}
                        </Row>
                    </Section>
                );
            })}
            {pending > 0 && (
                <View style={{ gap: 12 }}>
                    <ConfirmAction label={i18n.t("register.saveMarks", { count: pending })} prompt={t("marksPrompt")}
                        primary busy={busy} disabled={conflict || !sheet || query.loading} icon="checkmark-outline" onPress={submit} />
                    <ConfirmAction label={t("discard")} prompt={t("discardPrompt")} disabled={busy} onPress={reset} />
                </View>
            )}
        </>
    );
}

export default function Attendance() {
    const roster = useRoster();
    return (
        <Page title={t("attendance")}>
            {!!roster.name && <Note strong>{roster.name}</Note>}
            {roster.teacher ? <Register key={roster.classid + roster.self} {...roster} /> : roster.student ? <PersonalAttendance />
                : <Note>{roster.loading ? i18n.t("commonActions.loading") : t("managed")}</Note>}
        </Page>
    );
}
