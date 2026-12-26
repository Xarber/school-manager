// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import * as Clipboard from "expo-clipboard";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import { Schedule, slotTime } from "@/data/examSeats";
import { timetableSlots } from "@/data/examSlots";
import { bookingReport, clearSeats, fillSeats, newAssignments, Proposal, reschedule, Review, swapSeats, upcoming } from "@/data/examRoster";
import { Member, memberLabel } from "@/data/register";
import { addDays } from "@/utils/schoolDates";
import DateField from "./DateField";
import { Action, ConfirmAction, Note } from "./SchoolControls";
import { Choice, Disclosure, OptionLine } from "./OptionList";

type Props = {
    title: string;
    subjectid: string;
    schedule: Schedule;
    students: Member[];
    now: number;
    disabled: boolean;
    save: (proposal: Proposal) => void;
};

const t = (key: string, values?: Record<string, string | number>) => i18n.t("examTools." + key, values);
const when = (day: string) => slotTime(day, i18n.locale);
const tools = {
    fill: "shuffle-outline", swap: "swap-horizontal-outline", reschedule: "calendar-outline",
    clear: "remove-circle-outline", report: "copy-outline",
} as const;

function Draw({ schedule, students, now, disabled, save }: Props) {
    const [draft, setDraft] = useState<Proposal | null>();
    const [round, redraw] = useState(0);
    const draw = () => {
        redraw(previous => previous + 1);
        setDraft(fillSeats(schedule, students.map(member => member._id), now));
    };
    const labels = new Map(students.map(member => [member._id, memberLabel(member)]));
    const label = (id: string) => labels.get(id) || i18n.t("examSchedule.former");
    const assignments = draft && newAssignments(schedule, draft);
    return (
        <>
            <Note>{t("fillRules")}</Note>
            {schedule.phase === "priority" && <Note strong>{t("firstOnly")}</Note>}
            <Action label={t(draft ? "again" : "draw")} icon="shuffle-outline" onPress={draw} disabled={disabled} />
            {draft === null && <Note>{t("noDraw")}</Note>}
            {draft && assignments && (
                <>
                    {assignments.map(entry => (
                        <Note key={entry.day}>{when(entry.day)} · {entry.students.map(label).join(", ")}</Note>
                    ))}
                    <ConfirmAction key={round} label={t("confirmDraw")} prompt={t("drawPrompt")}
                        icon="checkmark" disabled={disabled || assignments.some(row =>
                            Date.parse(row.day) <= now || row.students.some(id => !labels.has(id)))}
                        onPress={() => save(draft)} />
                </>
            )}
        </>
    );
}

function Swap({ schedule, students, now, disabled, save }: Props) {
    const [first, setFirst] = useState("");
    const [second, setSecond] = useState("");
    const future = upcoming(schedule, now);
    const options = students.flatMap(member => {
        const slot = future.find(row => row.students.includes(member._id));
        if (!slot) return [];
        const name = memberLabel(member);
        return [{ value: member._id, title: name + " · " + when(slot.day), day: slot.day, name }];
    });
    const a = options.find(person => person.value === first);
    const others = options.filter(person => person.day !== a?.day);
    const b = others.find(person => person.value === second);
    const draft = a && b && swapSeats(schedule, first, second, now);
    if (new Set(options.map(option => option.day)).size < 2) return <Note>{t("noPair")}</Note>;
    return (
        <>
            <Choice title={t("first")} options={options} value={first} disabled={disabled}
                change={id => { setFirst(id); setSecond(""); }} />
            {a && <Choice title={t("second")} options={others} value={second} change={setSecond} disabled={disabled} />}
            {draft && <ConfirmAction key={second} label={t("swap")} icon={tools.swap} disabled={disabled}
                prompt={t("swapPrompt", { a: a.name, b: b.name })} onPress={() => save(draft)} />}
        </>
    );
}

function Clear({ schedule, now, disabled, save }: Props) {
    const [selection, select] = useState("");
    const filled = upcoming(schedule, now).filter(slot => slot.students.length);
    if (!filled.length) return <Note>{t("noSeats")}</Note>;
    const options = filled.map(slot => ({ value: slot.day, title: when(slot.day) }));
    if (filled.length > 1) options.push({ value: "all", title: t("all") });
    const draft = clearSeats(schedule, selection, now);
    const count = filled.reduce((total, slot) =>
        total + (selection === "all" || selection === slot.day ? slot.students.length : 0), 0);
    return (
        <>
            <Choice title={t("which")} options={options} value={selection} change={select} disabled={disabled} />
            {draft && <ConfirmAction key={selection} label={t("clear")} danger icon={tools.clear}
                disabled={disabled} prompt={t("clearPrompt", { count })} onPress={() => save(draft)} />}
        </>
    );
}

function MoveTime({ subjectid, schedule, now, disabled, save }: Props) {
    const { data: group } = useClassData();
    const [day, select] = useState("");
    const [time, choose] = useState("");
    const [custom, change] = useState<Date>();
    const current = upcoming(schedule, now).map(slot => ({ value: slot.day, title: when(slot.day) }));
    const start = new Date(now);
    const suggestions = timetableSlots(group.schedule, subjectid, start, addDays(start, 90), schedule.dates, now)
        .map(date => ({ value: date, title: when(date) }));
    const replacement = custom?.toISOString() ?? time;
    const draft = reschedule(schedule, day, replacement, now);
    return (
        <>
            <Choice title={t("which")} options={current} value={day} disabled={disabled}
                change={id => { select(id); choose(""); change(undefined); }} />
            {current.some(slot => slot.value === day) && (
                <>
                    {!custom && (suggestions.length ? (
                        <Choice title={t("suggestions")} options={suggestions} value={time} change={choose} disabled={disabled} />
                    ) : <Note>{i18n.t("booking.noPeriods")}</Note>)}
                    <OptionLine title={i18n.t("booking.custom")} checked={!!custom} disabled={disabled}
                        onPress={() => change(custom ? undefined : new Date(time || day))} />
                    {custom && <DateField label={t("newTime")} value={custom} onChange={change} />}
                    {!!replacement && !draft && <Note alert>{t("invalidTime")}</Note>}
                    {draft && <ConfirmAction key={day + replacement} label={t("reschedule")} icon={tools.reschedule}
                        prompt={t("movePrompt", { from: when(day), to: when(replacement) })}
                        disabled={disabled} onPress={() => save(draft)} />}
                </>
            )}
        </>
    );
}

function Report({ schedule, students, title, disabled }: Props) {
    const [named, includeNames] = useState(false);
    const [copied, result] = useState<boolean>();
    const names = new Map(students.map(member => [member._id, [member.name, member.surname].filter(Boolean).join(" ")]));
    const contents = bookingReport(title, schedule, when, named ? names : undefined, i18n.t("examSchedule.former"));
    return (
        <>
            <OptionLine title={t("names")} checked={named} disabled={disabled}
                onPress={() => { includeNames(!named); result(undefined); }} />
            <Note strong={named}>{t(named ? "private" : "counts")}</Note>
            <Disclosure title={t("preview")} icon="document-text-outline"><Note>{contents}</Note></Disclosure>
            <Action label={i18n.t(copied ? "commonActions.copied" : "commonActions.copy")}
                icon={copied ? "checkmark-outline" : tools.report} disabled={disabled}
                onPress={async () => result(await Clipboard.setStringAsync(contents).catch(() => false))} />
            {copied === false && <Note alert>{i18n.t("commonActions.copyFailed")}</Note>}
        </>
    );
}

const actions = { fill: Draw, swap: Swap, reschedule: MoveTime, clear: Clear, report: Report };

export default function ExamRosterTools(props: Props) {
    const [action, select] = useState<Review | "report">();
    const Tool = action && actions[action];
    if (Tool && action) return (
        <>
            <Action label={t("return")} icon="arrow-back-outline" onPress={() => select(undefined)} />
            <Note strong>{t(action)}</Note>
            <Tool {...props} />
        </>
    );

    const future = upcoming(props.schedule, props.now);
    return (
        <>
            {!!future.length && (
                <>
                    <OptionLine title={t("fill")} icon={tools.fill} onPress={() => select("fill")} />
                    <OptionLine title={t("swap")} icon={tools.swap} onPress={() => select("swap")} />
                    <OptionLine title={t("reschedule")} icon={tools.reschedule} onPress={() => select("reschedule")} />
                    <OptionLine title={t("clear")} icon={tools.clear} onPress={() => select("clear")} />
                </>
            )}
            <OptionLine title={t("report")} icon={tools.report} onPress={() => select("report")} />
        </>
    );
}
