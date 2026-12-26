import { useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import type { ClassData, SubjectData } from "@/data/datamanager";
import { useSubjectData } from "@/data/SubjectMapContext";
import {
    assign, Assignments, newPeriod, occupied, ordered, periodKey, planWeek, readPeriods, slotKey, Weekday, weekdays,
} from "@/data/weekPlan";
import { recordIds } from "@/data/linkedRecords";
import { useAlert } from "./alert/AlertContext";
import { Choice, Disclosure, OptionLine } from "./OptionList";
import { Action, Note, Page, Section } from "./SchoolControls";
import StandardPeriodForm from "./StandardPeriodForm";
import SubjectChoices from "./SubjectChoices";

const t = (key: string) => i18n.t("weekPlan." + key);
const signature = (group: ClassData) => JSON.stringify([group.schedule, group.standardPeriods ?? []]);

export default function WeekPlanner({ initialDay }: { initialDay: Weekday }) {
    const cls = useClassData();
    const group: ClassData = cls.data;
    const { subjects, subjectMap }: { subjects: SubjectData[]; subjectMap: Record<string, SubjectData> } = useSubjectData();
    const alert = useAlert();
    const [baseline] = useState(() => signature(group));
    const [periods, setPeriods] = useState(group.standardPeriods ?? []);
    const [editing, setEditing] = useState<number | null>(null);
    const [chosen, setChosen] = useState("");
    const [day, setDay] = useState(initialDay);
    const [draft, setDraft] = useState<Assignments>({});
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const busy = useRef(false);
    const names = i18n.t("components.calendar.localeconfig.dayNames") as unknown as string[];
    const short = i18n.t("components.calendar.localeconfig.dayNamesShort") as unknown as string[];
    const [leaving, setLeaving] = useState(false);
    const entries = periods.flatMap(row => row.days.map(value => ({
        key: slotKey(value, row), title: names[value] + " · " + periodKey(row),
    }))).filter(entry => draft[entry.key]);
    const subject = subjectMap[chosen] || subjects[0];
    const available = weekdays.filter(value => periods.some(row => row.days.includes(value)));
    const current = available.includes(day) ? day : available[0];
    const stale = baseline !== signature(group);
    const changed = !!entries.length || JSON.stringify(periods) !== JSON.stringify(group.standardPeriods ?? []);
    const leave = usePreventRemove(!leaving && (changed || editing !== null || saving), ({ repeat }) => {
        if (busy.current) return;
        alert.show({
            title: t("discardTitle"), message: t("discardHint"),
            actions: [
                { title: i18n.t("commonActions.cancel"), onPress: alert.hide },
                { title: t("discard"), onPress: () => { alert.hide(); setLeaving(true); repeat(); } },
            ],
        });
    });

    const save = async () => {
        if (busy.current || !changed || stale) return;
        const result = planWeek(group.schedule, periods, draft, recordIds(group.subjects));
        if (!result.schedule) return setError(t(result.error || "changed"));
        busy.current = true;
        setSaving(true);
        try {
            const saved = await cls.save({ ...group, ...result });
            if (!saved) return setError(i18n.t("commonActions.saveFailed"));
            setLeaving(true);
            leave();
            if (router.canGoBack()) router.back();
            else router.replace("/registry/schedule");
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    if (editing !== null) {
        const other = periods.filter((_, index) => index !== editing);
        return (
            <Page title={t("title")}>
                <StandardPeriodForm initial={periods[editing] || newPeriod(periods)} other={other}
                    editing={!!periods[editing]} cancel={() => setEditing(null)}
                    apply={period => {
                        setPeriods(period ? ordered([...other, period]) : other);
                        setEditing(null);
                        setError("");
                    }} />
            </Page>
        );
    }

    return (
        <Page title={t("title")}>
            <Section icon="school-outline" title={group.name}>
                <Disclosure title={t("periods")} detail={String(periods.length)} icon="time-outline" initial={!periods.length}>
                    {periods.map((row, index) => (
                        <OptionLine key={periodKey(row)} title={periodKey(row)} icon="create-outline"
                            detail={row.days.map(value => short[value]).join(" · ")} disabled={saving}
                            onPress={() => {
                                if (row.days.some(value => draft[slotKey(value, row)])) return setError(t("locked"));
                                setEditing(index);
                            }} />
                    ))}
                    {!periods.length && group.schedule.some(entry => entry.hours.length > 0) && (
                        <OptionLine title={t("copy")} icon="copy-outline" detail={t("timesOnly")} disabled={saving}
                            onPress={() => setPeriods(readPeriods(group.schedule))} />
                    )}
                    <Action label={t("add")} icon="add-circle-outline" disabled={saving} onPress={() => setEditing(-1)} />
                </Disclosure>
            </Section>

            {!!periods.length && (
                <Section icon="grid-outline" title={t("fill")}>
                    <SubjectChoices selected={subject ? [subject._id] : []} choose={setChosen} classid={group._id} />
                    {subject && <>
                        <Choice title={t("day")} icon="calendar-outline" value={String(current)}
                            options={available.map(value => ({ value: String(value), title: names[value] }))}
                            change={value => setDay(Number(value) as Weekday)} />
                        <Note>{t("hint")}</Note>
                        {periods.filter(row => row.days.includes(current)).map(row => {
                            const key = slotKey(current, row);
                            const existing = occupied(group.schedule, current, row);
                            const pending = draft[key];
                            const assigned = recordIds(existing?.subjects).map(id => subjectMap[id]?.name).filter(Boolean);
                            return existing ? (
                                <View key={key} style={{ gap: 4, paddingVertical: 8 }}>
                                    <Note strong>{periodKey(row)} · {assigned.join(", ") || t("saved")}</Note>
                                    <Note>{t("saved")} · {periodKey(existing)}</Note>
                                </View>
                            ) : (
                                <OptionLine key={key} title={periodKey(row)} icon="time-outline"
                                    detail={pending ? subjectMap[pending]?.name || t("changed") : t("free")}
                                    checked={!!pending} disabled={saving} onPress={() => {
                                        setDraft(value => assign(value, key, subject._id));
                                        setError("");
                                    }} />
                            );
                        })}
                    </>}
                </Section>
            )}

            {!!entries.length && (
                <Section>
                    <Disclosure title={i18n.t("weekPlan.changes", { count: entries.length })} icon="list-outline">
                        {entries.map(({ key, title }) => (
                            <OptionLine key={key} title={title}
                                detail={subjectMap[draft[key]]?.name || t("changed")} checked disabled={saving}
                                onPress={() => { setDraft(value => assign(value, key, "")); setError(""); }} />
                        ))}
                    </Disclosure>
                </Section>
            )}
            {(stale || !!error) && <Note alert>{stale ? t("changed") : error}</Note>}
            <Action label={t("save")} icon="checkmark-outline" primary busy={saving}
                disabled={!changed || stale} onPress={save} />
        </Page>
    );
}
