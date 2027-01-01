import { useCallback, useState } from "react";
import { useClock } from "@/utils/useClock";
import { useFocusEffect } from "expo-router";
import { AppState, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { BookingWindow, SlotSelection, useSlotSelection } from "./ExamOptions";
import { Disclosure, OptionLine, OptionsList } from "./OptionList";
import ExamRosterTools from "./ExamRosterTools";
import ExamCalendar from "./ExamCalendar";
import { Priority, StudentChoices } from "./PriorityRoster";
import { validCampaign } from "@/data/examSlots";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import i18n from "@/constants/i18n";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { useOfflineDelivery } from "@/utils/useSchoolApi";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useLessonScheduleData } from "@/data/LessonScheduleContext";
import { bookingPath } from "@/data/outbox";
import { usePendingSubmission } from "@/data/usePendingChanges";
import { PendingRequest } from "./QueuedWork";
import { useRoster } from "@/data/useRegister";
import { Member, memberLabel } from "@/data/register";
import { assignedSlots, assignSeat, canRequest, capacity, remainingSeats, requestedSeat, Schedule, Slot, slotTime } from "@/data/examSeats";
import { DataManager, LessonData } from "@/data/datamanager";
import { refreshData } from "@/data/sync";

const t = (key: string) => i18n.t("examSchedule." + key);
const when = (day: string) => slotTime(day, i18n.locale);
const root = "classes/scheduled/";

type Props = { schedule: Schedule; disabled: boolean; save: (value: Schedule) => void };

const b = (key: string) => i18n.t("booking." + key);

function NewSlots({ schedule, disabled, save, subjectid }: Props & { subjectid: string }) {
    const selection = useSlotSelection(subjectid, true, schedule.dates);
    return (
        <>
            <SlotSelection value={selection} />
            <Action label={i18n.t("booking.slotCount", { count: selection.chosen.length })} primary
                onPress={() => save({ ...schedule, dates: selection.dates })} disabled={disabled || !selection.valid} />
        </>
    );
}

function Rules({ schedule, disabled, save, students, exclusive }: Props & { students: Member[]; exclusive?: boolean }) {
    const [campaign, setCampaign] = useState(schedule.campaign || null);
    const [exclude, setExclude] = useState(schedule.exclude);
    const assigned = new Set(schedule.dates.flatMap(slot => slot.students));
    const valid = validCampaign(campaign, schedule.dates);
    return (
        <>
            <BookingWindow value={campaign} change={setCampaign} exclusive={exclusive} />
            {!valid && <Note alert>{b("badWindow")}</Note>}
            <Disclosure title={b("exclude")} icon="person-remove-outline">
                <Note>{b("excludeHint")}</Note>
                <StudentChoices students={students.filter(person => !assigned.has(person._id))}
                    value={exclude} change={setExclude} disabled={disabled} />
            </Disclosure>
            <Action label={i18n.t("commonActions.save")} primary disabled={disabled || !valid}
                onPress={() => save({ ...schedule, campaign, exclude })} />
        </>
    );
}

function AssignStudent({ names, slot, schedule, disabled, assign }: {
    names: Map<string, string>; slot: Slot; schedule: Schedule; disabled: boolean; assign: (id: string) => void;
}) {
    const [selected, setSelected] = useState("");
    const assignments = assignedSlots(schedule.dates);
    const excluded = new Set(schedule.exclude);
    const available = [...names].filter(([id]) => assignments.get(id) !== slot && !excluded.has(id))
        .map(([value, title]) => ({ value, title }));
    const student = available.find(item => item.value === selected);
    const previous = assignments.get(selected);

    if (!student) return <OptionsList options={available} radio selected={[]} change={setSelected} disabled={disabled} />;
    return (
        <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
            <Note strong>{student.title}</Note>
            <Note>{previous ? i18n.t("examSchedule.moveFrom", { date: when(previous.day) }) : t("assignPrompt")}</Note>
            <Row>
                <Action label={i18n.t("commonActions.cancel")} disabled={disabled} onPress={() => setSelected("")} />
                <Action label={i18n.t("commonActions.save")} primary icon="checkmark"
                    disabled={disabled} onPress={() => assign(student.value)} />
            </Row>
        </View>
    );
}

function Roster({ slot, students, schedule, disabled, save }: Props & { slot: Slot; students: Member[] }) {
    const [limit, setLimit] = useState(slot.availability < 0 ? "" : String(slot.availability));
    const places = capacity(limit);
    const valid = places !== null && (places === -1 || places >= slot.students.length);
    const remaining = schedule.dates.filter(entry => entry.day !== slot.day);
    const removable = validCampaign(schedule.campaign || null, remaining);
    const move = (id: string, day: string | null) => {
        const next = assignSeat(schedule, id, day);
        if (next) save(next);
    };
    const names = new Map(students.map(person => [person._id, memberLabel(person)]));
    return (
        <>
            {slot.students.map(id => {
                if (typeof id !== "string") return null;
                const label = names.get(id) || t("former");
                const prompt = i18n.t("examSchedule.removePerson", { name: label });
                return (
                    <ConfirmAction key={id} label={i18n.t("commonActions.remove")} danger icon="person-remove-outline"
                        beside={{ content: <Note>{label}</Note>, label: prompt }} prompt={prompt}
                        disabled={disabled} onPress={() => move(id, null)} />
                );
            })}
            <Disclosure title={b("capacity")} icon="options-outline">
                <Field label={t("capacity")} keyboardType="number-pad" maxLength={3}
                    value={limit} onChangeText={setLimit} placeholder={t("unlimited")} />
                {!valid && <Note alert>{b("capacityError")}</Note>}
                <Action label={i18n.t("commonActions.save")} disabled={disabled || !valid || places === slot.availability}
                    onPress={() => {
                        if (places === null || !valid) return;
                        const dates = schedule.dates.map(entry => entry === slot ? { ...slot, availability: places } : entry);
                        save({ ...schedule, dates });
                    }} />
            </Disclosure>
            {remainingSeats(slot) > 0 && (
                <Disclosure title={t("assign")} icon="person-add-outline" disabled={disabled}>
                    <AssignStudent {...{ names, slot, schedule, disabled }} assign={id => move(id, slot.day)} />
                </Disclosure>
            )}
            {!slot.students.length && (
                <ConfirmAction label={t("delete")} prompt={t("deletePrompt")} danger disabled={disabled || !removable}
                    icon="trash-outline" onPress={() => save({ ...schedule, dates: remaining })} />
            )}
            {!slot.students.length && !removable && <Note>{b("lastSlot")}</Note>}
        </>
    );
}

function seats(slot: Slot) {
    return t("seats") + " · " + slot.students.length + " / " + (slot.availability < 0 ? t("unlimited") : slot.availability);
}

export function ChooseSlot({ schedule, self, disabled, now, book, offline }: {
    schedule: Schedule; self: string; disabled: boolean; now: number; book: (value: string | null) => void; offline?: boolean;
}) {
    const [selected, select] = useState("");
    const current = schedule.dates.find(slot => slot.students.includes(self));
    const available = schedule.dates.filter(slot => Date.parse(slot.day) > now && slot !== current);
    const closed = schedule.allowed === false || schedule.lock || schedule.exclude.includes(self)
        || Boolean(current && Date.parse(current.day) <= now);
    const hasSpace = available.some(slot => remainingSeats(slot) > 0);
    const chosen = available.find(slot => slot.day === selected && remainingSeats(slot) > 0);
    return (
        <>
            {offline && <Note>{t("offline")}</Note>}
            {current && <Note strong>{t(offline ? "lastBooking" : "booked")} · {when(current.day)}</Note>}
            {!schedule.dates.length ? null : closed ? (
                <Note>{schedule.next && !schedule.exclude.includes(self)
                    ? i18n.t("booking.waiting", { date: when(new Date(schedule.next).toISOString()) })
                    : t("locked")}</Note>
            ) : (
                <>
                    {available.length ? <Note>{b(hasSpace ? "pick" : "noSpace")}</Note>
                        : !current && <Note>{b("phase.ended")}</Note>}
                    <ExamCalendar dates={schedule.dates} self={self} now={now} onSelectDay={() => select("")}>
                        {slot => slot === current ? <Note strong>{when(slot.day)} · {seats(slot)}</Note> : (
                            <View style={{ gap: 6 }}>
                                <OptionLine title={when(slot.day)} detail={remainingSeats(slot) ? seats(slot) : t("full")}
                                    checked={slot === chosen} radio disabled={disabled || !remainingSeats(slot)}
                                    onPress={() => select(slot.day)} />
                                {slot === chosen && (
                                    <Action label={offline ? t("request") : i18n.t("booking.confirmTime", { date: when(slot.day) })}
                                        primary icon={offline ? "cloud-upload-outline" : "checkmark"} disabled={disabled}
                                        onPress={() => book(slot.day)} />
                                )}
                            </View>
                        )}
                    </ExamCalendar>
                    {current && <ConfirmAction label={t(offline ? "requestCancel" : "cancel")}
                        prompt={t(offline ? "offlineCancel" : "cancelPrompt")} disabled={disabled}
                        onPress={() => book(null)} danger icon="close-circle-outline" />}
                </>
            )}
        </>
    );
}

type ExamProps = { lesson: LessonData; subjectid: string };

export default function ExamSchedule({ lesson, subjectid }: ExamProps) {
    const now = useClock();
    const lessonid = lesson._id;
    const { self, teacher, student, students, classid } = useRoster();
    const { serverReachable } = useNetworkContext();
    const { lessonScheduleMap } = useLessonScheduleData(false);
    const cached: Schedule | undefined = lessonScheduleMap[lessonid];
    const offline = serverReachable === false && !teacher && student && canRequest(cached, lesson._revision);
    const query = useSchoolQuery<{ data: Schedule }>(root + "get", { lessonid }, !offline);
    const queue = useOfflineDelivery();
    const pending = usePendingSubmission(bookingPath, "lessonid", lessonid, query.reload);
    const priority = useSchoolQuery<Priority>("classes/priority/get", { classid }, teacher && !!lesson.priorityOnly);
    const { run, request, busy, error, clear } = useSchoolAction();
    const schedule = offline ? cached : query.data?.data;
    const eligible = students.filter(person => lesson.priorityOnly ? priority.data?.students.includes(person._id)
        : !lesson.audience?.length || lesson.audience.includes(person._id));
    const disabled = busy || query.loading || (!teacher && !pending.ready);
    const refresh = query.reload;
    const deadline = offline ? undefined : schedule?.next;

    // Recheck early opening and the deadline for students and teacher draws.
    // The server independently decides every booking.
    useFocusEffect(useCallback(() => {
        if (!deadline || busy) return;
        const timer = setInterval(() => {
            if (AppState.currentState === "active") refresh();
        }, 30_000);
        const delay = Math.min(1_800_000, Math.max(1000, deadline - Date.now() + 200));
        const wake = setTimeout(() => {
            if (AppState.currentState === "active") refresh();
        }, delay);
        const listener = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
        return () => { clearInterval(timer); clearTimeout(wake); listener.remove(); };
    }, [deadline, busy, refresh]));

    const change = (route: string, fields: object, choice?: ReturnType<typeof requestedSeat>) => run(async () => {
        try {
            await request(route, { lessonid, ...fields });
        } catch (cause) {
            if (!choice) throw cause;
            await queue(cause, bookingPath.slice(5), choice, randomUUID());
            return;
        }
        refreshData(DataManager.lessonScheduleData.app + ":" + lessonid);
        refreshData(DataManager.lessonData.app + ":" + lessonid);
        if (route !== root + "delete") refresh();
    }, cause => {
        refresh();
        if (cause.status === 409) return t("conflict");
        if (cause.status === 403) return t("locked");
        return undefined;
    });
    const save = (next: Schedule) => change(root + "add", next);
    const current = schedule?.dates.find(slot => slot.students.includes(self));
    const book = (day: string | null) => {
        if (!schedule || pending.item || disabled) return;
        const choice = requestedSeat(schedule, lessonid, lesson._revision, self, day);
        return change(root + "update", { day, previousDay: current?.day }, choice);
    };
    const queued = !teacher && pending.item;
    return (
        <>
            <Section title={t("title")} icon="calendar-outline">
                {!queued && <QueryStatus query={query} />}
                {!teacher && pending.failed && <Note alert>{i18n.t("commonActions.error")}</Note>}
                {!!error && <Note alert>{error}</Note>}
                {queued && (
                    <>
                        <PendingRequest item={queued} conflict={t("conflict")}
                            description={t(queued.body.day ? "request" : "requestCancel") + " · " +
                                when(String(queued.body.day ?? queued.body.previousDay))} />
                        {!queued.issue && <Note>{t("pending")}</Note>}
                    </>
                )}
                {!queued && schedule && (
                    <>
                        {!schedule.dates.length && <Note>{t("empty")}</Note>}
                        {!teacher ? (
                            <ChooseSlot key={schedule._revision} {...{ schedule, disabled, self, now, book, offline }} />
                        ) : (
                            <>
                                <QueryStatus query={priority} />
                                {!!schedule.phase && <Note strong>{b("phase." + schedule.phase)}</Note>}
                                {schedule.total !== undefined && <Note>{i18n.t("booking.progress", {
                                    count: schedule.total - (schedule.awaiting || 0), total: schedule.total,
                                })}</Note>}
                                <Disclosure title={b("manage")} icon="options-outline">
                                    {!!schedule.dates.length && schedule.classRevision !== undefined && (
                                        <Disclosure title={i18n.t("examTools.title")} icon="people-outline">
                                            <ExamRosterTools
                                                key={[schedule._revision, schedule.classRevision, schedule.lessonRevision, schedule.phase].join(":")}
                                                title={lesson.title} students={eligible} {...{ subjectid, schedule, now, save }}
                                                disabled={disabled || !!query.error || !!priority.error || priority.loading} />
                                        </Disclosure>
                                    )}
                                    <Disclosure title={t("add")} icon="calendar-outline" initial={!schedule.dates.length}>
                                        <NewSlots key={schedule._revision} {...{ schedule, disabled, save, subjectid }} />
                                    </Disclosure>
                                    <Disclosure title={b("window")} icon="time-outline">
                                        <Rules key={schedule._revision} {...{ schedule, disabled, save }}
                                            students={eligible} exclusive={lesson.priorityOnly} />
                                    </Disclosure>
                                    <ConfirmAction label={t(schedule.lock ? "unlock" : "lock")} disabled={disabled}
                                        prompt={b(schedule.lock ? "resume" : "pause")}
                                        icon={schedule.lock ? "lock-open-outline" : "lock-closed-outline"}
                                        onPress={() => save({ ...schedule, lock: !schedule.lock })} />
                                    <ConfirmAction label={b(lesson.hidden ? "show" : "hide")} disabled={disabled}
                                        prompt={b(lesson.hidden ? "showPrompt" : "hidePrompt")}
                                        icon={lesson.hidden ? "eye-outline" : "eye-off-outline"}
                                        onPress={() => change("classes/lessons/update", {
                                            _revision: lesson._revision, hidden: !lesson.hidden,
                                        })} />
                                    {!!lesson.schedule && (schedule.dates.some(slot => slot.students.length) ? (
                                        <Note>{i18n.t("trash.seats")}</Note>
                                    ) : (
                                        <ConfirmAction label={i18n.t("trash.close")} prompt={i18n.t("trash.closePrompt")}
                                            icon="trash-outline" danger disabled={disabled}
                                            onPress={() => change(root + "delete", { _revision: schedule._revision })} />
                                    ))}
                                </Disclosure>
                            </>
                        )}
                    </>
                )}
                {!offline && (!queued || queued.issue) && (
                    <Action label={i18n.t("commonActions.refresh")} disabled={disabled} icon="refresh-outline"
                        onPress={() => { clear(); refresh(); priority.reload(); }} />
                )}
            </Section>
            {teacher && schedule && schedule.dates.length > 0 && (
                <Section title={b("details")} icon="people-outline">
                    <ExamCalendar dates={schedule.dates} now={now} students={eligible}>
                        {slot => (
                            <Disclosure title={when(slot.day)} detail={seats(slot)}>
                                <Roster key={schedule._revision} schedule={schedule} save={save}
                                    disabled={disabled} slot={slot} students={eligible} />
                            </Disclosure>
                        )}
                    </ExamCalendar>
                </Section>
            )}
        </>
    );
}
