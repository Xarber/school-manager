import { useMemo, useState } from "react";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import { Campaign, Slot, capacity, slotOptions, slotTime } from "@/data/examSeats";
import { addSlots, defaultCampaign, timetableSlots } from "@/data/examSlots";
import { addDays, dayKey } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";
import { Disclosure, OptionLine, OptionsList } from "./OptionList";
import { Action, Field, Note } from "./SchoolControls";
import DateField from "./DateField";

const t = (key: string) => i18n.t("booking." + key);
const when = (day: string) => slotTime(day, i18n.locale);
const noSlots: Slot[] = [];

export function useSlotSelection(subjectid: string, booking: boolean, existing: Slot[] = noSlots) {
    const { data: group } = useClassData();
    const [start, setStart] = useState(() => new Date());
    const [end, setEnd] = useState(() => addDays(new Date(), 27));
    const [omit, setOmit] = useState<string[]>([]);
    const [limit, setLimit] = useState("");
    const [manual, setManual] = useState(false);
    const [date, setDate] = useState(() => {
        const next = new Date();
        next.setMinutes(0, 0, 0);
        next.setHours(next.getHours() + 1);
        return next;
    });
    const now = useClock();
    const seats = capacity(limit);
    // Normal assignments use the first period as a suggested date. Only
    // booking options should disappear mid-edit when a period begins.
    const [opened] = useState(() => new Date());
    const since = booking ? now : opened.getTime();
    const options = useMemo(() => booking ? timetableSlots(group.schedule, subjectid, start, end, existing, since)
        : timetableSlots(group.schedule, subjectid, opened, addDays(opened, 27), noSlots, since),
    [booking, group.schedule, subjectid, start, end, existing, since, opened]);
    const locale = i18n.locale;
    const periods = useMemo(() => slotOptions(options, locale), [options, locale]);
    const duplicate = existing.some(slot => Date.parse(slot.day) === date.getTime());
    const excluded = new Set(omit);
    const chosen = manual ? [date.toISOString()] : options.filter(day => !excluded.has(day));
    const rangeError = dayKey(start) > dayKey(end) || dayKey(end) > dayKey(addDays(start, 90));
    const error = !manual && rangeError ? t("rangeError") : seats === null || (manual && date.getTime() <= now)
        ? i18n.t("examSchedule.invalid") : manual && duplicate ? i18n.t("examSchedule.duplicate")
        : existing.length + chosen.length > 150 ? t("tooMany") : "";
    const dates = addSlots(existing, chosen, seats ?? -1);
    const toggle = (day: string) => setOmit(previous =>
        previous.includes(day) ? previous.filter(value => day !== value) : [...previous, day]);
    return {
        start, setStart, end, setEnd, limit, setLimit, manual, setManual, date, setDate,
        options, periods, chosen, toggle, dates, error, valid: !error && !!chosen.length,
        selectAll: (all: boolean) => setOmit(all ? [] : options),
    };
}

export function SlotSelection({ value }: { value: ReturnType<typeof useSlotSelection> }) {
    const { start, end, setStart, setEnd, manual, setManual, options, chosen } = value;
    return (
        <>
            {!manual && (
                <>
                    <Note strong>{t("timetable")}</Note>
                    <DateField mode="date" label={t("from")} value={start} onChange={next => {
                        setStart(next);
                        if (dayKey(next) > dayKey(end)) setEnd(addDays(next, 27));
                    }} />
                    <DateField mode="date" label={t("through")} value={end} onChange={setEnd} />
                    {!!options.length ? (
                        <Disclosure title={i18n.t("booking.review", { count: chosen.length })}
                            detail={chosen.length ? when(chosen[0]) : t("choose")} icon="calendar-outline">
                            <Action label={t(chosen.length === options.length ? "clearDates" : "allDates")}
                                onPress={() => value.selectAll(chosen.length !== options.length)} />
                            <OptionsList options={value.periods} selected={chosen} change={value.toggle} />
                        </Disclosure>
                    ) : !value.error && <Note>{t("noPeriods")}</Note>}
                </>
            )}
            <OptionLine title={t("custom")} icon="calendar-outline" checked={manual} onPress={() => setManual(!manual)} />
            {manual && <DateField label={i18n.t("examSchedule.date")} value={value.date} onChange={value.setDate} />}
            {(!!options.length || manual) && (
                <Field label={i18n.t("examSchedule.capacity")} value={value.limit} keyboardType="number-pad" maxLength={3}
                    onChangeText={value.setLimit} placeholder={i18n.t("examSchedule.unlimited")} />
            )}
            {!!value.error && <Note alert>{value.error}</Note>}
        </>
    );
}

type WindowProps = { value: Campaign | null; change: (value: Campaign | null) => void; exclusive?: boolean };
const numbers = ["priorityWindowMinutes", "preNoticeMinutes", "priorityReminderMinutes", "regularReminderMinutes"] as const;

export function BookingWindow({ value, change, exclusive }: WindowProps) {
    return (
        <>
            <OptionLine title={t("timed")} checked={!!value} onPress={() => change(value ? null : defaultCampaign(new Date()))} />
            {value && (
                <>
                    <DateField label={t("opens")} value={new Date(value.opensAt)}
                        onChange={date => change({ ...value, opensAt: date.toISOString() })} />
                    <Note>{t(exclusive ? "exclusiveHint" : "earlyHint")}</Note>
                    <Disclosure title={t("intervals")} icon="notifications-outline">
                        {numbers.filter(key => !exclusive || (key !== "priorityWindowMinutes" && key !== "regularReminderMinutes"))
                            .map(key => (
                                <Field key={key} label={t(key)} keyboardType="number-pad" maxLength={5}
                                    value={Number.isFinite(value[key]) ? String(value[key]) : ""}
                                    onChangeText={input => change({ ...value, [key]: /^\d+$/.test(input) ? Number(input) : NaN })} />
                            ))}
                        <Note>{t("minuteHint")}</Note>
                    </Disclosure>
                    <OptionLine title={t("notify")} checked={value.notifyCoordinator}
                        onPress={() => change({ ...value, notifyCoordinator: !value.notifyCoordinator })} />
                </>
            )}
        </>
    );
}
