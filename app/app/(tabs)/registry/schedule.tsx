import Loading from "@/components/Loading";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useWindowDimensions } from "@/components/Typography";
import { router, Stack } from "expo-router";
import { TabView, TabBar } from "react-native-tab-view";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { useRoster } from "@/data/useRegister";
import { useClassData } from "@/data/ClassContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import type { WeekSchedule } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { OptionLine } from "@/components/OptionList";
import { Note, Section } from "@/components/SchoolControls";
import Timeline from "@/components/timeline";

const weekdays = [1, 2, 3, 4, 5, 6, 0] as const;
type Day = typeof weekdays[number];

function ScheduleDay({ day, name }: { day: Day; name: string }) {
    const group = useClassData();
    const subjects = useSubjectData();
    const { teacher, local, classid } = useRoster();
    const insets = useSafeAreaInsets();
    const [refreshing, setRefreshing] = useState(false);
    const reload = async () => {
        setRefreshing(true);
        try {
            await group.load(true);
            subjects.reload();
        } finally {
            setRefreshing(false);
        }
    };
    const week: WeekSchedule[] = group.data.schedule;
    const hours = week.find(entry => entry.day === day)?.hours ?? [];
    const periods = hours.map(hour => ({
        ...hour, items: recordIds(hour.subjects).map(id => ({
            title: subjects.subjectMap[id]?.name || i18n.t("components.unloaded.subject.title"),
        })),
    })).sort((a, b) => a.startTime.localeCompare(b.startTime));

    return (
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
            contentContainerStyle={{ padding: 16, paddingBottom: 32 + insets.bottom }}>
            <View style={{ width: "100%", maxWidth: 740, alignSelf: "center" }}>
                <Section title={name} icon="time-outline">
                    {!periods.length && <Note>{i18n.t("registry.schedule.noperiods")}</Note>}
                    <Timeline periods={periods} edit={teacher || local ? {
                        addPeriod: () => router.push({ pathname: "/modal/schedule/[action]",
                            params: { day, action: "create", classid } }),
                        addItem: ({ startTime, endTime }) => router.push({ pathname: "/modal/schedule/[action]",
                            params: { day, action: "edit", classid, startTime, endTime } }),
                    } : undefined} />
                    {(local || (teacher && Array.isArray(group.data.standardPeriods))) && (
                        <OptionLine title={i18n.t("weekPlan.title")} icon="grid-outline"
                            onPress={() => router.push({ pathname: "/modal/schedule/[action]",
                                params: { day, action: "week", classid } })} />
                    )}
                </Section>
            </View>
        </ScrollView>
    );
}

export default function ScheduleTab() {
    const theme = useTheme();
    const { width, fontScale } = useWindowDimensions();
    const reduced = useReducedMotion();
    const { left, right, bottom } = useSafeAreaInsets();
    const roster = useRoster();
    const { data: group } = useClassData();
    const [index, setIndex] = useState(() => (new Date().getDay() + 6) % 7);
    const names = i18n.t("components.calendar.localeconfig.dayNames") as string[];
    const short = i18n.t("components.calendar.localeconfig.dayNamesShort") as string[];
    const routes = weekdays.map(day => ({ key: String(day), day, title: short[day], accessibilityLabel: names[day] }));
    const minWidth = Math.max(56, fontScale * 54);

    return (
        <View style={{ flex: 1, paddingLeft: left, paddingRight: right }}>
            <Stack.Screen options={{ title: i18n.t("registry.schedule.title") }} />
            {roster.loading ? <Loading /> : !roster.classid ? (
                <Section>
                    <OptionLine icon="school-outline" title={i18n.t("commonActions.chooseClass")}
                        onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                </Section>
            ) : width >= 920 ? (
                <View style={{ flex: 1, flexDirection: "row", alignSelf: "center", width: "100%", maxWidth: 1120 }}>
                    <ScrollView style={{ maxWidth: "38%" }} contentContainerStyle={{ padding: 16, paddingBottom: bottom + 32 }}>
                        <Section icon="school-outline" title={roster.name}>
                            {weekdays.map((day, position) => {
                                const hours = (group.schedule as WeekSchedule[]).find(entry => entry.day === day)?.hours ?? [];
                                const span = hours.map(period => period.startTime.slice(0, 5)).sort();
                                const latest = hours.map(period => period.endTime.slice(0, 5)).sort().at(-1);
                                return <OptionLine title={names[day]} key={day} radio checked={position === index}
                                    detail={span.length ? span[0] + " – " + latest : undefined}
                                    onPress={() => setIndex(position)} />;
                            })}
                        </Section>
                    </ScrollView>
                    <View style={{ flex: 1 }}>
                        <ScheduleDay key={index} day={weekdays[index]} name={names[weekdays[index]]} />
                    </View>
                </View>
            ) : (
                <TabView navigationState={{ index, routes }} onIndexChange={setIndex} lazy
                    animationEnabled={!reduced} initialLayout={{ width }}
                    renderScene={({ route }) => <ScheduleDay day={route.day} name={names[route.day]} />}
                    renderTabBar={props => (
                        <TabBar {...props} scrollEnabled={width - left - right < 7 * minWidth}
                            activeColor={theme.link} inactiveColor={theme.text}
                            indicatorStyle={{ backgroundColor: theme.link }} style={{ backgroundColor: theme.background }}
                            tabStyle={{ minWidth, minHeight: 48, paddingHorizontal: 2 }} />
                    )} />
            )}
        </View>
    );
}
