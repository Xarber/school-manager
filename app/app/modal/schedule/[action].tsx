import { useRef, useState } from "react";
import Loading from "@/components/Loading";
import { router, useLocalSearchParams } from "expo-router";
import DateField from "@/components/DateField";
import { Action, ConfirmAction, Note, Page, Section } from "@/components/SchoolControls";
import SubjectChoices from "@/components/SubjectChoices";
import { Disclosure, OptionLine } from "@/components/OptionList";
import Timeline from "@/components/timeline";
import WeekPlanner from "@/components/WeekPlanner";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import type { ScheduleHour, WeekSchedule } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { useSubjectData } from "@/data/SubjectMapContext";
import { useRoster } from "@/data/useRegister";
import { addPeriods, amendWeek, familiarTimes, nextPeriod, samePeriod } from "@/utils/periods";
import { atTime, timeKey } from "@/utils/schoolDates";

type Period = Pick<ScheduleHour, "startTime" | "endTime">;

function EditSchedule({ day, original }: { day: WeekSchedule["day"]; original?: Period }) {
    const cls = useClassData();
    const { subjectMap } = useSubjectData();
    const week: WeekSchedule[] = cls.data.schedule;
    const hours = week.find(entry => entry.day === day)?.hours ?? [];
    const existing = hours.find(hour => samePeriod(hour, original));
    const available = original ? [] : familiarTimes(week, day, cls.data.standardPeriods);
    const [initial] = useState(() => original || available[0] || nextPeriod(hours));
    const [repeat, setRepeat] = useState<WeekSchedule["day"][]>([]);
    const dayNames = i18n.t("components.calendar.localeconfig.dayNames") as unknown as string[];
    const [baseline] = useState(() => JSON.stringify(existing));
    const submitting = useRef(false);
    const [subjects, setSubjects] = useState(() => recordIds(existing?.subjects ?? []));
    // A weekly time is independent of today's possible daylight saving transition.
    const [start, setStart] = useState(() => atTime(new Date(2024, 0, 15), initial.startTime.slice(0, 5))!);
    const [end, setEnd] = useState(() => atTime(new Date(2024, 0, 15), initial.endTime.slice(0, 5))!);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const name = dayNames[day];
    const mode = original ? "edit" : "create";

    if (!name || !start || !end || (original && !existing)) return <Note alert>{i18n.t("components.periodChanged")}</Note>;
    const period = { startTime: timeKey(start), endTime: timeKey(end), subjects };
    const preview = subjects.map(id => ({ title: subjectMap[id]?.data?.name || subjectMap[id]?.name })).filter(item => item.title);
    const save = async (remove = false) => {
        if (submitting.current) return;
        if (JSON.stringify(existing) !== baseline) return setError(i18n.t("components.periodChanged"));
        const result = original ? amendWeek(week, day, remove ? null : period, original)
            : addPeriods(week, [day, ...repeat], period);
        if (!result.schedule) {
            const conflict = "conflict" in result && typeof result.conflict === "number" ? dayNames[result.conflict] : "";
            return setError((conflict ? conflict + " · " : "") + i18n.t("components." + result.error));
        }
        submitting.current = true;
        setLoading(true);
        try {
            const saved = await cls.save({ ...cls.data, schedule: result.schedule });
            if (!saved) setError(i18n.t("commonActions.saveFailed"));
            else if (router.canGoBack()) router.back();
            else router.replace("/registry/schedule");
        } finally {
            submitting.current = false;
            setLoading(false);
        }
    };
    return (
        <Page title={i18n.t("modal.schedule." + mode + ".stack.title")}>
            <Section icon="time-outline" title={name}>
                {preview.length > 0 && <Timeline periods={[{ ...period, items: preview }]} />}
                {available.length > 0 && (
                    <Disclosure title={i18n.t("booking.usualTimes")} icon="time-outline">
                        {available.map(slot => (
                            <OptionLine key={slot.startTime + slot.endTime} title={slot.startTime + " – " + slot.endTime}
                                checked={timeKey(start) === slot.startTime && timeKey(end) === slot.endTime} radio
                                onPress={() => {
                                    setError("");
                                    setStart(atTime(start, slot.startTime) || start);
                                    setEnd(atTime(end, slot.endTime) || end);
                                }} />
                        ))}
                    </Disclosure>
                )}
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.startTitle")} value={start}
                    onChange={date => { setError(""); setStart(date); }} />
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.endTitle")} value={end}
                    onChange={date => { setError(""); setEnd(date); }} />
                {!original && (
                    <Disclosure title={i18n.t("booking.repeat")} icon="repeat-outline"
                        detail={repeat.map(value => dayNames[value]).join(", ")}>
                        {([1, 2, 3, 4, 5, 6, 0] as const).filter(value => value !== day).map(value => (
                            <OptionLine key={value} title={dayNames[value]} checked={repeat.includes(value)}
                                onPress={() => {
                                    setError("");
                                    setRepeat(current => current.includes(value)
                                        ? current.filter(item => item !== value) : [...current, value]);
                                }} />
                        ))}
                    </Disclosure>
                )}
            </Section>
            <Section icon="book-outline" title={i18n.t("modal.schedule.create.subjects.title")}>
                <SubjectChoices multiple selected={subjects} classid={cls.data._id}
                    choose={id => setSubjects(current => current.includes(id)
                        ? current.filter(item => item !== id) : [...current, id])} />
            </Section>
            {!!error && <Note alert>{error}</Note>}
            <Action label={i18n.t("modal.schedule." + mode + ".confirm")} primary icon="checkmark-outline"
                disabled={!subjects.length} busy={loading} onPress={() => save()} />
            {original && <ConfirmAction icon="trash-outline" danger prompt={i18n.t("components.removePeriod")}
                label={i18n.t("modal.schedule.edit.delete")} disabled={loading} onPress={() => save(true)} />}
        </Page>
    );
}

export default function ScheduleModal() {
    const params = useLocalSearchParams<{ action: string; day: string; classid?: string; startTime?: string; endTime?: string }>();
    const cls = useClassData();
    const roster = useRoster();
    const day = Number(params.day) as WeekSchedule["day"];
    if (cls.loading) return <Loading />;
    const original = params.action === "edit" && params.startTime && params.endTime
        ? { startTime: params.startTime, endTime: params.endTime } : undefined;
    const planner = params.action === "week" && (roster.local || Array.isArray(cls.data.standardPeriods));
    if ((!roster.teacher && !roster.local) || (params.classid && params.classid !== roster.classid)
        || !/^[0-6]$/.test(params.day) || (!planner && params.action !== "create" && !original)) {
        return <Note alert>{i18n.t("components.periodChanged")}</Note>;
    }
    if (planner) return <WeekPlanner key={cls.data._id} initialDay={day} />;
    return <EditSchedule day={day} original={original} key={cls.data._id} />;
}
