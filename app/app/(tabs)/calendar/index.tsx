import { useMemo, useState } from "react";
import { View } from "react-native";
import { useWindowDimensions } from "@/components/Typography";
import MonthGrid from "@/components/MonthGrid";
import { useLocalSearchParams } from "expo-router";
import { AgendaRow, AgendaStatus, formatDay, PeriodList } from "@/components/Agenda";
import { openPlan } from "@/components/PersonalEditor";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useAgenda } from "@/data/useAgenda";
import { dayEvents } from "@/data/calendarExport";
import CalendarExport from "@/components/CalendarExport";
import { Disclosure } from "@/components/OptionList";
import { activitiesOn, calendarActivities, periodsOn } from "@/data/agenda";
import { addDays, dayKey, onDay } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";

const t = (key: string) => i18n.t("agenda." + key);

type MonthProps = {
    initial?: string;
    now: number;
    agenda: ReturnType<typeof useAgenda>;
};

function Month({ initial, now, agenda }: MonthProps) {
    const { width, fontScale } = useWindowDimensions();
    const [day, select] = useState(() => {
        const requested = initial && onDay(new Date(2000, 0, 1, 12), initial);
        return requested || addDays(new Date(now), 1);
    });
    const date = dayKey(day);
    const items = useMemo(() => calendarActivities(agenda.items), [agenda.items]);
    const entries = activitiesOn(items, day);
    const periods = periodsOn(date, agenda.group.schedule, agenda.subjects);
    const wide = width / fontScale >= 820;
    const [calendarId, setCalendarId] = useState(0);

    return (
        <Page title={i18n.t("calendar.stack.title")} wide refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: wide ? "flex-start" : "stretch" }}>
                <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
                    <Section>
                        <MonthGrid day={day} items={items} select={select} calendarId={calendarId} />
                        <Row>
                            <Action label={t("today")} icon="today-outline" onPress={() => {
                                select(new Date(now));
                                setCalendarId(value => value + 1);
                            }} />
                            <Action label={i18n.t("planner.title")} icon="lock-closed-outline" onPress={() => openPlan()} />
                        </Row>
                    </Section>
                </View>
                <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
                    <Section title={formatDay(day)} icon="calendar-outline">
                        <PeriodList entries={periods} />
                        {!agenda.loading && !agenda.incomplete && !entries.length && !periods.length && <Note>{t("clear")}</Note>}
                        {entries.map(item => <AgendaRow key={item.id + ":" + item.date.getTime()} item={item} />)}
                        <Disclosure title={t("create")} icon="add-circle-outline">
                            <Row>
                                <Action label={t("ownHomework")} icon="lock-closed-outline" onPress={() => openPlan({ add: "homework", day: date })} />
                                <Action label={t("ownExam")} icon="lock-closed-outline" onPress={() => openPlan({ add: "exam", day: date })} />
                            </Row>
                        </Disclosure>
                        <CalendarExport key={date} items={dayEvents(day, entries, agenda.group.schedule, agenda.subjects)} />
                    </Section>
                </View>
            </View>
        </Page>
    );
}

export default function CalendarScreen() {
    const { day, visit } = useLocalSearchParams<{ day?: string; visit?: string }>();
    // Reset the visible month and its details together. Keep the existing
    // record subscriptions when a shortcut returns to this tab.
    const now = useClock();
    const agenda = useAgenda("all", now);
    return <Month key={[day, visit].join(":")} initial={day} now={now} agenda={agenda} />;
}
