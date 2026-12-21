import { useState } from "react";
import { ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import DateField from "@/components/DateField";
import { Action, ConfirmAction, Note, Page, Section } from "@/components/SchoolControls";
import SubjectChoices from "@/components/SubjectChoices";
import Timeline from "@/components/timeline";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import type { ScheduleHour, WeekSchedule } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { useSubjectData } from "@/data/SubjectMapContext";
import { amendWeek, samePeriod } from "@/utils/periods";
import { atTime, timeKey } from "@/utils/schoolDates";

type Period = Pick<ScheduleHour, "startTime" | "endTime">;

function EditSchedule({ day, original }: { day: WeekSchedule["day"]; original?: Period }) {
    const cls = useClassData();
    const { subjectMap } = useSubjectData();
    const week: WeekSchedule[] = cls.data.schedule;
    const existing = week.find(entry => entry.day === day)?.hours.find(hour => samePeriod(hour, original));
    const [subjects, setSubjects] = useState(() => recordIds(existing?.subjects ?? []));
    // A weekly time is independent of today's possible daylight saving transition.
    const [start, setStart] = useState(() => atTime(new Date(2024, 0, 15), original?.startTime || "09:00")!);
    const [end, setEnd] = useState(() => atTime(new Date(2024, 0, 15), original?.endTime || "10:00")!);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const name = i18n.t("components.calendar.localeconfig.dayNames")[day];
    const mode = original ? "edit" : "create";

    if (!name || !start || !end || (original && !existing)) return <Note alert>{i18n.t("components.periodChanged")}</Note>;
    const period = { startTime: timeKey(start), endTime: timeKey(end), subjects };
    const preview = subjects.map(id => ({ title: subjectMap[id]?.data?.name || subjectMap[id]?.name })).filter(item => item.title);
    const save = async (remove = false) => {
        if (loading) return;
        const result = amendWeek(week, day, remove ? null : period, original);
        if (!result.schedule) return setError(i18n.t("components." + result.error));
        setLoading(true);
        const saved = await cls.save({ ...cls.data, schedule: result.schedule });
        setLoading(false);
        if (!saved) setError(i18n.t("commonActions.saveFailed"));
        else router.back();
    };
    return (
        <Page title={i18n.t("modal.schedule." + mode + ".stack.title")}>
            <Section icon="time-outline" title={name}>
                {preview.length > 0 && <Timeline periods={[{ ...period, items: preview }]} />}
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.startTitle")} value={start}
                    onChange={date => { setError(""); setStart(date); }} />
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.endTitle")} value={end}
                    onChange={date => { setError(""); setEnd(date); }} />
            </Section>
            <Section icon="book-outline" title={i18n.t("modal.schedule.create.subjects.title")}>
                <SubjectChoices selected={subjects} classid={cls.data._id}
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
    const params = useLocalSearchParams<{ action: string; day: string; startTime?: string; endTime?: string }>();
    const cls = useClassData();
    const day = Number(params.day) as WeekSchedule["day"];
    if (cls.loading) return <ActivityIndicator />;
    const original = params.action === "edit" && params.startTime && params.endTime
        ? { startTime: params.startTime, endTime: params.endTime } : undefined;
    if (!Number.isInteger(day) || day < 0 || day > 6 || (params.action === "edit" && !original)) {
        return <Note alert>{i18n.t("components.periodChanged")}</Note>;
    }
    return <EditSchedule day={day} original={original} key={cls.data._id} />;
}
