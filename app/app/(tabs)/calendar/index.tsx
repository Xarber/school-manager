import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Calendar } from "react-native-calendars";
import { useLocalSearchParams } from "expo-router";
import { AgendaRow, AgendaStatus, formatDay, PeriodList } from "@/components/Agenda";
import { openPlan } from "@/components/PersonalEditor";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";
import { useAgenda } from "@/data/useAgenda";
import { dayEvents } from "@/data/calendarExport";
import CalendarExport from "@/components/CalendarExport";
import { Disclosure } from "@/components/OptionList";
import { periodsOn } from "@/data/agenda";
import { addDays, dayKey, onDay } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";

const t = (key: string) => i18n.t("agenda." + key);
type Marked = Record<string, { dots?: { key: string; color: string }[]; selected?: boolean; selectedColor?: string }>;

function Month({ initial }: { initial?: string }) {
    const theme = useTheme();
    const { width, fontScale } = useWindowDimensions();
    const agenda = useAgenda();
    const { locale } = useLanguage();
    const now = useClock();
    const [day, select] = useState(() => {
        const requested = initial && onDay(new Date(2000, 0, 1, 12), initial);
        return requested || addDays(new Date(now), 1);
    });
    const date = dayKey(day);
    const marked: Marked = {};
    const colors = theme.type === "light"
        ? { exam: "#b22939", homework: "#145aa4", lesson: "#167556", personal: "#6d43b0" }
        : { exam: "#ff939f", homework: "#9cc9ff", lesson: "#8ce0b8", personal: "#d8baff" };
    for (const item of agenda.items) {
        const key = dayKey(item.date);
        const kind = item.personal || item.kind === "goal" || item.kind === "session" ? "personal" : item.kind;
        const dots = marked[key]?.dots || [];
        if (!dots.some(dot => dot.key === kind)) dots.push({ key: kind, color: colors[kind] });
        marked[key] = { dots };
    }
    marked[date] = { ...marked[date], selected: true, selectedColor: "#135bb6" };
    const entries = agenda.items.filter(item => dayKey(item.date) === date);
    const periods = periodsOn(date, agenda.group.schedule, agenda.subjects);
    const wide = width / fontScale >= 820;
    const [calendarId, setCalendarId] = useState(0);

    return (
        <Page title={i18n.t("calendar.stack.title")} wide refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: wide ? "flex-start" : "stretch" }}>
                <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
                    <Section>
                        <Calendar key={[theme.type, locale, calendarId].join("-")} markingType="multi-dot"
                            firstDay={1} current={date} enableSwipeMonths markedDates={marked}
                            theme={{
                                calendarBackground: "transparent", selectedDayTextColor: "#fff",
                                monthTextColor: theme.text, dayTextColor: theme.text, textSectionTitleColor: theme.text,
                                todayTextColor: colors.homework, arrowColor: colors.homework, textDisabledColor: theme.disabled,
                            }} onDayPress={choice => {
                                const next = onDay(day, choice.dateString);
                                if (next) select(next);
                            }} />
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
                        <PeriodList day={date} agenda={agenda} />
                        {!agenda.loading && !agenda.incomplete && !entries.length && !periods.length && <Note>{t("clear")}</Note>}
                        {entries.map(item => <AgendaRow key={item.id} item={item} />)}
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
    const { day } = useLocalSearchParams<{ day?: string }>();
    return <Month key={day} initial={day} />;
}
