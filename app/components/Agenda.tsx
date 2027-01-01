import Loading from "@/components/Loading";
import { ReactNode, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text, useWindowDimensions } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { Activity, activitiesOn, ActivityFilter, calendarActivities, periods, periodsOn } from "@/data/agenda";
import { useAgenda } from "@/data/useAgenda";
import { useUserData } from "@/data/UserDataContext";
import { usePersonal } from "@/data/PersonalContext";
import { localClassId, setLocalHomeworkDone } from "@/data/localClass";
import { DataManager } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { dayKey, onDay, timeKey } from "@/utils/schoolDates";
import DateField from "./DateField";
import { Action, Field, Note, Row, Section } from "./SchoolControls";
import SubjectChoices from "./SubjectChoices";
import { Choice } from "./OptionList";
import { openPlan } from "./PersonalEditor";

const t = (key: string) => i18n.t("agenda." + key);
export type Agenda = ReturnType<typeof useAgenda>;

export function formatDay(date: Date) {
    return date.toLocaleDateString(i18n.locale, { weekday: "long", day: "numeric", month: "long" });
}

export function useFilters(now: number) {
    const [filter, change] = useState<ActivityFilter>(() => ({
        subjectid: "", period: "all", query: "", day: dayKey(new Date(now)),
    }));
    return { filter, change };
}

export function Filters({ filter, change, now, subject, children, selection, reset }: ReturnType<typeof useFilters> & {
    now: number; subject?: string; children?: ReactNode; selection?: string; reset?: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const active = !!selection || filter.period !== "all" || !!filter.subjectid || !!filter.query;
    const label = [t("filters"), selection, subject, filter.period !== "all" && (filter.period === "date" ? filter.day : t(filter.period))]
        .filter(Boolean).join(" · ");
    return (
        <View style={{ gap: 12 }}>
            <Row>
                <Action label={label} selected={expanded || active} icon="options-outline" onPress={() => setExpanded(!expanded)} />
                {active && <Action label={t("reset")} icon="close-circle-outline"
                    onPress={() => {
                        reset?.();
                        change({ period: "all", query: "", subjectid: "", day: dayKey(new Date(now)) });
                    }} />}
            </Row>
            {expanded && (
                <>
                    <Field label={i18n.t("commonActions.search")} value={filter.query}
                        onChangeText={query => change({ ...filter, query })} />
                    {children}
                    <Choice title={i18n.t("commonActions.date")} icon="calendar-outline" value={filter.period}
                        options={periods.map(value => ({ value, title: t(value) }))}
                        change={period => change({ ...filter, period })} />
                    {filter.period === "date" && (
                        <DateField mode="date" value={onDay(new Date(2000, 0, 1, 12), filter.day) || new Date(now)}
                            onChange={value => change({ ...filter, day: dayKey(value) })} />
                    )}
                    <SubjectChoices selected={filter.subjectid ? [filter.subjectid] : []}
                        choose={id => change({ ...filter, subjectid: filter.subjectid === id ? "" : id })} />
                </>
            )}
        </View>
    );
}

export function openActivity(item: Activity) {
    if (item.personal) return openPlan({ id: item.id });
    if (item.kind === "homework") return router.push({ pathname: "/registry/homework", params: { id: item.id } }, { withAnchor: true });
    router.push({ pathname: "/registry/lessons/[id]", params: { id: item.id } }, { withAnchor: true });
}

const icons = {
    homework: "book-outline", lesson: "easel-outline", exam: "school-outline",
    session: "timer-outline", goal: "flag-outline",
} as const;

export function AgendaRow({ item, withDay, preview }: { item: Activity; withDay?: boolean; preview?: boolean }) {
    const theme = useTheme();
    const meta = [
        item.personal && t("private"), i18n.t("planner." + item.kind), item.subject,
        item.booked ? i18n.t("examSchedule.booked") : item.openSeat ? i18n.t("booking.pick")
            : item.scheduled && i18n.t("calendar.exams.scheduled"),
        item.completed && i18n.t("planner.completed"),
    ].filter(Boolean).join(" · ");
    const { width, fontScale } = useWindowDimensions();
    const stacked = width / fontScale < 320 || fontScale > 1.35;
    const date = withDay ? formatDay(item.date) : undefined;
    const time = timeKey(item.date);
    const label = [date, time, item.title, meta, item.description].filter(Boolean).join(", ");
    const color = theme.link;
    const clock = <Text style={[styles.clock, { color: stacked ? color : theme.text }]}>{time}</Text>;

    return (
        <Pressable disabled={preview} onPress={() => openActivity(item)} accessibilityRole="button"
            accessibilityLabel={Platform.OS === "web" ? undefined : label}
            style={({ pressed }) => [styles.activity, stacked && styles.stacked, pressed && styles.pressed]}>
            <View style={styles.time}>
                <Ionicons aria-hidden accessible={false} color={color} name={item.completed ? "checkmark-circle" : icons[item.kind]} size={20} />
                {!stacked && clock}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
                {date && <Text style={{ color, fontSize: 14, fontWeight: "600" }}>{date}</Text>}
                {stacked && clock}
                <Text numberOfLines={stacked ? undefined : 2} style={[styles.name, { color: theme.text }]}>{item.title}</Text>
                <Text style={{ color: theme.text, fontSize: 14 }}>{meta}</Text>
                {!!item.description && (
                    <Text style={{ color: theme.text, fontSize: 14 }} numberOfLines={2}>{item.description}</Text>
                )}
            </View>
            <Ionicons aria-hidden accessible={false} name="chevron-forward" size={18} color={theme.text} />
        </Pressable>
    );
}

export type DayAgenda = Pick<Agenda, "items" | "loading" | "incomplete"> & {
    subjects: Pick<Agenda["subjects"][number], "_id" | "name">[];
    group: Pick<Agenda["group"], "schedule">;
    calendar?: Activity[];
    highlighted?: Activity[];
};

export function PeriodList({ entries, preview }: { entries: ReturnType<typeof periodsOn>; preview?: boolean }) {
    const theme = useTheme();
    if (!entries.length) return null;
    return (
        <View style={{ gap: 6 }}>
            {entries.map((period, index) => (
                <View key={period.start + index} style={styles.period}>
                    <Text style={{ color: theme.text, fontVariant: ["tabular-nums"] }}>{period.start} – {period.end}</Text>
                    <Note strong>{period.names.join(" · ") || i18n.t("components.unloaded.subject.title")}</Note>
                </View>
            ))}
            {!preview && <Action label={i18n.t("registry.class.schedule.title")} icon="time-outline" onPress={() => router.push("/registry/schedule", { withAnchor: true })} />}
        </View>
    );
}

// A tab can outlive Home. Only an explicit tap should reset its selection,
// including when the same heading was used on the previous visit.
let calendarVisit = 0;

export function AgendaDay({ agenda, day, tomorrow, preview }: {
    agenda: DayAgenda; day: Date; tomorrow?: boolean; preview?: boolean;
}) {
    const theme = useTheme();
    const date = dayKey(day);
    const outstanding = activitiesOn(agenda.calendar ?? calendarActivities(agenda.items), day).filter(item => !item.completed);
    const list = outstanding.filter(item => !agenda.highlighted?.includes(item));
    const periods = periodsOn(date, agenda.group.schedule, agenda.subjects);
    const title = tomorrow ? i18n.t("home.tomorrow.title") : t("today");
    const icon = tomorrow ? "calendar-outline" : "sunny-outline";
    const compact = !agenda.loading && !agenda.incomplete && !list.length && !periods.length;
    const openDay = () => router.push({ pathname: "/calendar", params: { day: date, visit: String(++calendarVisit) } });
    const dateLabel = formatDay(day);
    const action = t("viewDay");
    const detail = compact ? (outstanding.length ? action : t("clear")) : undefined;
    const hint = detail === action ? undefined : action;

    return (
        <Section>
            <Pressable accessibilityRole="button" disabled={preview} onPress={openDay}
                accessibilityLabel={Platform.OS === "web" ? undefined : [title, dateLabel, detail, hint].filter(Boolean).join(", ")}
                style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
                <Ionicons aria-hidden accessible={false} name={icon} size={22} color={theme.link} />
                <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.dayTitle}>
                        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
                        <Text style={{ color: theme.text, fontSize: 15 }}>{dateLabel}</Text>
                    </View>
                    {!!detail && <Text style={{ color: theme.text, fontSize: 15 }}>{detail}</Text>}
                    {/* Let browsers read the visible text in order, even when it wraps. */}
                    {Platform.OS === "web" && hint && (
                        <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
                            {hint}
                        </span>
                    )}
                </View>
                <Ionicons aria-hidden accessible={false} name="chevron-forward" size={18} color={theme.link} />
            </Pressable>
            <PeriodList entries={periods} preview={preview} />
            {list.slice(0, 6).map(item => <AgendaRow key={item.id + ":" + item.date.getTime()} item={item} preview={preview} />)}
            {list.length > 6 && !preview && (
                <Action label={action} icon="calendar-outline" onPress={openDay} />
            )}
        </Section>
    );
}

export function AgendaStatus({ agenda }: { agenda: Agenda }) {
    if (agenda.loading) return <Loading />;
    if (!agenda.classid) return (
        <Section title={t("chooseClass")} icon="school-outline">
            <Note>{t("chooseHint")}</Note>
            <Action label={i18n.t("registry.lessons.warn.noclass.button")} icon="people-outline"
                primary onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
        </Section>
    );
    if (!agenda.group._id || agenda.incomplete) return (
        <Section title={t("incomplete")} icon="cloud-offline-outline">
            <Action label={i18n.t("commonActions.retry")} onPress={agenda.reload} icon="refresh-outline" />
        </Section>
    );
    return null;
}

export function HomeworkCompletion({ item }: { item: Activity }) {
    const user = useUserData();
    const personal = usePersonal(!!item.personal);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const toggle = async () => {
        if (busy) return;
        setBusy(true);
        setError(false);
        try {
            if (item.personal) {
                await personal.save({ ...item.personal, completed: !item.completed });
            } else if (item.id.startsWith(localClassId + "-")) {
                await setLocalHomeworkDone(DataManager, item.id, item.subjectid, !item.completed);
            } else {
                const done = recordIds(user.data.completedhomework);
                const completedhomework = item.completed ? done.filter(id => id !== item.id) : [...done, item.id];
                const saved = await user.save({ ...user.data, completedhomework });
                if (!saved) setError(true);
            }
        } catch { setError(true); }
        finally { setBusy(false); }
    };
    return (
        <>
            <Action label={item.completed ? t("reopen") : i18n.t("planner.done")} icon="checkmark-circle-outline"
                onPress={toggle} busy={busy} primary={!item.completed} />
            {error && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
        </>
    );
}

const styles = StyleSheet.create({
    activity: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
    day: { flexDirection: "row", minHeight: 48, gap: 10, alignItems: "center" },
    dayTitle: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10, rowGap: 3 },
    title: { fontSize: 20, fontWeight: "600", letterSpacing: -0.3 },
    clock: { fontSize: 14, fontVariant: ["tabular-nums"] },
    pressed: { opacity: 0.65 },
    stacked: { gap: 10 },
    name: { fontWeight: "600", fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
    time: { alignItems: "center", gap: 4 },
    period: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, paddingVertical: 6 },
});
