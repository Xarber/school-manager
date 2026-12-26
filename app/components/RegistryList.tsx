import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";
import { Activity, filterActivities } from "@/data/agenda";
import { useAgenda } from "@/data/useAgenda";
import { dayKey } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";
import { Action, Note, Page, Row, Section } from "./SchoolControls";
import { AgendaRow, AgendaStatus, Filters, formatDay, useFilters } from "./Agenda";
import { openPlan } from "./PersonalEditor";
import { Choice } from "./OptionList";

const t = (key: string) => i18n.t("agenda." + key);
type Mode = "all" | "active" | "completed" | "missed" | "exam" | "lesson" | "scheduled" | "booked";
function label(mode: Mode) {
    if (mode === "booked") return i18n.t("examTools.mine");
    if (mode === "scheduled") return i18n.t("booking.oral");
    return t(mode);
}

function matches(item: Activity, mode: Mode, now: number) {
    if (mode === "booked") return !!item.booked;
    if (mode === "scheduled") return !!item.scheduled;
    if (mode === "active") return !item.completed && item.date.getTime() >= now;
    if (mode === "completed") return item.completed;
    if (mode === "missed") return !item.completed && item.date.getTime() < now;
    return mode === "all" || mode === item.kind;
}

export default function RegistryList({ kind }: { kind: "homework" | "lessons" }) {
    const agenda = useAgenda(kind);
    const now = useClock();
    const filters = useFilters(now);
    const network = useNetworkContext();
    const { view } = useLocalSearchParams<{ view?: string }>();
    const [mode, setMode] = useState<Mode>(view === "scheduled" && kind === "lessons" ? "scheduled" : "all");
    const [limit, setLimit] = useState(40);
    const homework = kind === "homework";
    const choices: Mode[] = homework ? ["all", "active", "completed", "missed"] : ["all", "lesson", "exam"];
    if (!homework && !agenda.local) {
        choices.push("scheduled");
        if (!agenda.teacher) choices.push("booked");
    }
    const items = agenda.items.filter(item => (homework ? item.kind === "homework" : ["lesson", "exam"].includes(item.kind))
        && matches(item, mode, now));
    const visible = filterActivities(items, filters.filter, new Date(now));
    const today = dayKey(new Date(now));
    const upcoming = visible.filter(item => dayKey(item.date) >= today);
    const previous = visible.filter(item => dayKey(item.date) < today).reverse();
    const grouped = new Map<string, Activity[]>();
    for (const item of [...upcoming, ...previous].slice(0, limit)) {
        const key = dayKey(item.date);
        const group = grouped.get(key) || [];
        group.push(item);
        grouped.set(key, group);
    }
    const subject = agenda.subjects.find(entry => entry._id === filters.filter.subjectid);
    const add = () => {
        const params = { action: "create", classid: agenda.classid, subjectid: subject?._id };
        if (homework) router.push({ pathname: "/modal/homework/[action]", params });
        else router.push({ pathname: "/modal/lesson/[action]", params: {
            ...params, ...(mode === "exam" || mode === "scheduled" ? { mode } : {}),
        } });
    };
    return (
        <Page title={i18n.t("registry." + kind + ".stack.title")} refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            <Section title={agenda.group.name || i18n.t("profile.class.offlineclass.name")} icon={homework ? "book-outline" : "easel-outline"}>
                <Row>
                    {agenda.canEdit && <Action label={mode === "scheduled" ? i18n.t("booking.scheduled")
                        : t(homework ? "addHomework" : mode === "exam" ? "addExam" : "addLesson")} icon="add-circle-outline"
                        primary onPress={add} disabled={!agenda.local && !network.serverReachable} />}
                    <Action label={t(homework ? "ownHomework" : "ownExam")} icon="lock-closed-outline"
                        onPress={() => openPlan({ add: homework ? "homework" : "exam", subjectid: subject?._id })} />
                </Row>
                <Filters {...filters} now={now} subject={subject?.name} selection={mode !== "all" ? label(mode) : undefined}
                    reset={() => setMode("all")}>
                    <Choice<Mode> title={i18n.t("booking.type")} icon="list-outline" value={mode} change={setMode}
                        options={choices.map(value => ({ value, title: label(value) }))} />
                </Filters>
            </Section>
            {!agenda.loading && !visible.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
            {[...grouped].map(([key, entries]) => (
                <Section key={key} title={formatDay(entries[0].date)} icon="calendar-outline">
                    {entries.map(item => <AgendaRow key={item.id} item={item} />)}
                </Section>
            ))}
            {visible.length > limit && <Action label={i18n.t("management.more")} onPress={() => setLimit(limit + 40)} />}
        </Page>
    );
}
