import { useState } from "react";
import { useClock } from "@/utils/useClock";
import DateField from "./DateField";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import i18n from "@/constants/i18n";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { useRoster } from "@/data/useRegister";
import { Member, memberLabel } from "@/data/register";
import { assignSeat, capacity, remainingSeats, Schedule, Slot, slotTime } from "@/data/examSeats";
import { DataManager } from "@/data/datamanager";
import { refreshData } from "@/data/sync";

const t = (key: string) => i18n.t("examSchedule." + key);
const when = (day: string) => slotTime(day, i18n.locale);
const root = "classes/scheduled/";

type Props = { schedule: Schedule; disabled: boolean; save: (value: Schedule) => void };

function NewSlot({ schedule, disabled, save, now }: Props & { now: number }) {
    const [date, setDate] = useState(() => {
        const next = new Date();
        next.setMinutes(0, 0, 0);
        next.setHours(next.getHours() + 1);
        return next;
    });
    const [limit, setLimit] = useState("");
    const seats = capacity(limit);
    const duplicate = schedule.dates.some(slot => Date.parse(slot.day) === date.getTime());
    const invalid = seats === null || date.getTime() <= now;
    const add = () => {
        if (duplicate || invalid) return;
        const slot = { day: date.toISOString(), availability: seats, students: [] };
        const dates = [...schedule.dates, slot].sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
        save({ ...schedule, dates });
    };
    return (
        <Section title={t("add")} icon="calendar-outline">
            <DateField label={t("date")} value={date} onChange={setDate} />
            <Field label={t("capacity")} value={limit} keyboardType="number-pad" maxLength={3}
                onChangeText={setLimit} placeholder={t("unlimited")} editable={!disabled} />
            {invalid ? <Note alert>{t("invalid")}</Note> : duplicate && <Note>{t("duplicate")}</Note>}
            <Action label={t("add")} icon="add-circle-outline" primary onPress={add}
                disabled={disabled || duplicate || invalid || schedule.dates.length >= 150} />
        </Section>
    );
}

function Roster({ slot, students, schedule, disabled, save }: Props & { slot: Slot; students: Member[] }) {
    const [select, setSelect] = useState(false);
    const [search, setSearch] = useState("");
    const move = (id: string, day: string | null) => {
        const next = assignSeat(schedule, id, day);
        if (next) save(next);
        setSelect(false);
    };
    const available = students.filter(person => !slot.students.includes(person._id)
        && !schedule.exclude.includes(person._id) && memberLabel(person).toLowerCase().includes(search.trim().toLowerCase()));
    return (
        <>
            {slot.students.map(id => {
                if (typeof id !== "string") return null;
                const person = students.find(item => item._id === id);
                const label = person ? memberLabel(person) : t("former");
                return (
                    <Row key={id}>
                        <Note>{label}</Note>
                        <ConfirmAction label={i18n.t("commonActions.remove")} danger icon="person-remove-outline"
                            prompt={i18n.t("examSchedule.removePerson", { name: label })}
                            disabled={disabled} onPress={() => move(id, null)} />
                    </Row>
                );
            })}
            <Row>
                {remainingSeats(slot) > 0 && (
                    <Action label={select ? i18n.t("commonActions.cancel") : t("assign")} icon="people-outline"
                        disabled={disabled} onPress={() => setSelect(!select)} />
                )}
                {!slot.students.length && (
                    <ConfirmAction label={t("delete")} prompt={t("deletePrompt")} danger disabled={disabled}
                        icon="trash-outline" onPress={() => save({ ...schedule,
                            dates: schedule.dates.filter(entry => entry.day !== slot.day) })} />
                )}
            </Row>
            {select && (
                <>
                    <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
                    {!available.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
                    {available.map(person => {
                        const previous = schedule.dates.find(entry => entry.students.includes(person._id));
                        const prompt = previous
                            ? i18n.t("examSchedule.moveFrom", { date: when(previous.day) }) : t("assignPrompt");
                        return <ConfirmAction key={person._id} label={memberLabel(person)} icon="person-add-outline"
                            prompt={prompt} disabled={disabled} onPress={() => move(person._id, slot.day)} />;
                    })}
                </>
            )}
        </>
    );
}

type ExamProps = { lessonid: string; audience?: string[] };

export default function ExamSchedule({ lessonid, audience }: ExamProps) {
    const now = useClock();
    const { self, teacher, students } = useRoster();
    const query = useSchoolQuery<{ data: Schedule }>(root + "get", { lessonid });
    const { run, request, busy, error, clear } = useSchoolAction();
    const schedule = query.data?.data;
    const eligible = students.filter(person => !audience?.length || audience.includes(person._id));
    const current = schedule?.dates.find(slot => slot.students.includes(self));
    const closed = schedule?.lock || schedule?.exclude.includes(self) || (current && Date.parse(current.day) <= now);
    const disabled = busy || query.loading;

    const change = (route: "add" | "update", fields: object) => run(async () => {
        await request(root + route, { lessonid, ...fields });
        refreshData(DataManager.lessonScheduleData.app + ":" + lessonid);
        refreshData(DataManager.lessonData.app + ":" + lessonid);
        query.reload();
    }, cause => {
        query.reload();
        if (cause.status === 409) return t("conflict");
        if (cause.status === 403) return t("locked");
        return undefined;
    });
    const save = (next: Schedule) => change("add", next);
    const book = (day: string | null) => change("update", { day, previousDay: current?.day });

    return (
        <>
            <Section title={t("title")} icon="calendar-outline">
                <QueryStatus query={query} />
                {!!error && <Note alert>{error}</Note>}
                {schedule && (
                    <>
                        <Note>{t(closed ? "locked" : teacher ? "teacherOpen" : "open")}</Note>
                        {!schedule.dates.length && <Note>{t("empty")}</Note>}
                        {teacher && !!audience?.length && <Note>{i18n.t("examSchedule.limited", { count: eligible.length })}</Note>}
                        <Row>
                            <Action label={i18n.t("commonActions.refresh")} disabled={disabled} icon="refresh-outline"
                                onPress={() => { clear(); query.reload(); }} />
                            {teacher && <Action label={t(schedule.lock ? "unlock" : "lock")} disabled={disabled}
                                icon={schedule.lock ? "lock-open-outline" : "lock-closed-outline"}
                                onPress={() => save({ ...schedule, lock: !schedule.lock })} />}
                        </Row>
                    </>
                )}
            </Section>
            {schedule?.dates.map(slot => {
                const mine = current?.day === slot.day;
                return (
                    <Section key={slot.day} title={when(slot.day)} icon={mine ? "checkmark-circle" : "time-outline"}>
                        <Note>{t("seats")} · {slot.students.length} / {slot.availability < 0 ? t("unlimited") : slot.availability}</Note>
                        {mine && <Note strong>{t("booked")}</Note>}
                        {teacher ? (
                            <Roster schedule={schedule} save={save} disabled={disabled} slot={slot} students={eligible} />
                        ) : !closed && Date.parse(slot.day) > now && (
                            mine ? <ConfirmAction label={t("cancel")} prompt={t("cancelPrompt")} disabled={disabled}
                                onPress={() => book(null)} danger icon="close-circle-outline" />
                                : remainingSeats(slot) > 0 ? (
                                    <ConfirmAction label={t(current ? "move" : "book")} icon="calendar-outline"
                                        prompt={current ? i18n.t("examSchedule.moveFrom", { date: when(current.day) }) : t("bookPrompt")}
                                        onPress={() => book(slot.day)} disabled={disabled} primary />
                                ) : <Note>{t("full")}</Note>
                        )}
                    </Section>
                );
            })}
            {teacher && schedule && <NewSlot now={now} schedule={schedule} disabled={disabled} save={save} />}
        </>
    );
}
