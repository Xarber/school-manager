import ActionButtons from '@/components/actionButtons';
import Timeline from '@/components/timeline';
import i18n from '@/constants/i18n';
import { localClassId } from '@/data/localClass';
import createStyling, { defaultScreenSizes } from '@/constants/styling';
import { useTheme } from '@/constants/useThemes';
import { useClassData } from '@/data/ClassContext';
import { ScheduleHour, SubjectData, UserInfo, WeekSchedule } from '@/data/datamanager';
import { useSubjectData } from '@/data/SubjectMapContext';
import { useUserData } from '@/data/UserDataContext';
import { Ionicons } from '@expo/vector-icons';
import { TabView, TabBar } from 'react-native-tab-view';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function ScheduleTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    const [refreshing, setRefreshing] = useState(false);
    const userData = useUserData();
    const classData = useClassData();

    const reload = async () => {
        setRefreshing(true);
        await Promise.all([classData.load()]);
        setRefreshing(false);
    };

    const [tabIndex, setTabIndex] = useState(() => (new Date().getDay() + 6) % 7);

    const dayNames = i18n.t('components.calendar.localeconfig.dayNames') as string[];
    const dayNamesShort = i18n.t('components.calendar.localeconfig.dayNamesShort') as string[];

    const tabRoutes = [1, 2, 3, 4, 5, 6, 0].map((day) => ({
        key: String(day),
        title: dayNamesShort[day].slice(0, 1),
        accessibilityLabel: dayNames[day],
    }));

    if ((classData.loading || userData.loading) && !refreshing) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    )

    return (
        <>
            <View style={[optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[commonStyle.dashboardSection, optimizationStyle.item, { justifyContent: "center", gap: 5, alignItems: "center", height: "100%" }]}>
                    <Ionicons name="school" size={40} color={theme.text} />
                    <Text style={commonStyle.headerText}>{classData.data.name}</Text>
                    <Text style={commonStyle.text}>{i18n.t("registry.schedule.header.description")}</Text>
                </View>}
                <View style={[optimizationStyle.item]}>
                    <TabView
                        navigationState={{ index: tabIndex, routes: tabRoutes }}
                        onIndexChange={setTabIndex}
                        initialLayout={{ width }}
                        lazy
                        renderScene={({ route }) => (
                            <ScheduleDay day={Number(route.key)} refreshing={refreshing} reload={reload} />
                        )}
                        renderTabBar={(props) => (
                            <TabBar
                                {...props}
                                scrollEnabled={false}
                                activeColor={theme.text}
                                inactiveColor={theme.text}
                                indicatorStyle={{ backgroundColor: theme.primary }}
                                style={{ backgroundColor: theme.background }}
                                tabStyle={{ paddingHorizontal: 0 }}
                            />
                        )}
                    />
                </View>
            </View>
        </>
    )
}

function ScheduleDay({day, refreshing, reload}: {day: number, refreshing: boolean, reload: ()=>void }) {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const [mode, setMode] = useState<"read" | "write">("read");

    const userData = useUserData();
    const classData = useClassData();
    const subjects = useSubjectData().subjects;
    const canEdit = classData.data._id === localClassId || classData.data.teachers.some(
        (teacher: UserInfo | string) => (typeof teacher === "string" ? teacher : teacher._id) === userData.data.userInfo._id,
    );

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const addPeriod = () => {
        router.push({pathname: `/modal/schedule/create` as any, params: {day}});
    };

    const addItem = ({startTime, endTime}: {startTime: string, endTime: string}) => {
        router.push({pathname: `/modal/schedule/edit` as any, params: {day, startTime, endTime}});
    }

    let dayPeriods = classData.data.schedule.find((e: WeekSchedule)=> {
        return e.day === day;
    })?.hours ?? [];

    const periods = dayPeriods.map((e: ScheduleHour) => {
        return {
            ...e,
            items: e.subjects.map((e: any) => {
                if (!subjects.find((s: SubjectData)=>s._id === e)) return null;
                let sub = subjects.find((s: SubjectData)=>s._id === e);
                return {
                    title: sub.name,
                }
            }).filter((e: any) => e !== null)
        }
    })

    return (
        <>
            <ScrollView showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: bottomInset + 70 }, (periods.length === 0 && { flex: 1 })]} refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={reload} />
            }>
                <View style={{ padding: 20, paddingBottom: 0 }}>
                    <Text style={commonStyle.headerText}>{i18n.t("components.calendar.localeconfig.dayNames")[day]}</Text>
                </View>
                <Timeline edit={{ editing: canEdit && mode === "write", addItem, addPeriod }} periods={periods} />
                {periods.length === 0 && (
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20, gap: 10 }}>
                        <Ionicons name="albums-outline" size={40} color={theme.text} />
                        <Text style={commonStyle.text}>{i18n.t("registry.schedule.noperiods")}</Text>
                    </View>
                )}
            </ScrollView>
            <ActionButtons items={[
                {
                    title: i18n.t("profile.data.actions.edit.title"),
                    iconName: "pencil-sharp",
                    onPress: () => {
                        setMode("write");
                    },
                    display: canEdit && mode === "read",
                    enabled: canEdit
                },
                {
                    title: i18n.t("profile.data.actions.save.title"),
                    iconName: "checkmark",
                    onPress: () => {
                        setMode("read");
                    },
                    display: canEdit && mode === "write",
                    enabled: canEdit
                },
            ]} align="right" itemStyles={{ borderRadius: 360 }} />
        </>
    )
}