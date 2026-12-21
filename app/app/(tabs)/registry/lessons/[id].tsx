import { dayKey } from "@/utils/schoolDates";
import ExamSchedule from "@/components/ExamSchedule";
import { localClassId } from "@/data/localClass";
import ActionButtons from '@/components/actionButtons';
import DashboardItem, { getTextColor } from '@/components/dashboardItem';
import findToday from '@/components/findToday';
import i18n from '@/constants/i18n';
import { useLanguage } from '@/constants/LanguageContext';
import { useNetworkContext } from '@/constants/NetworkContext';
import createStyling, { defaultScreenSizes } from '@/constants/styling';
import { useTheme } from '@/constants/useThemes';
import { useClassData } from '@/data/ClassContext';
import { LessonData, SubjectData, UserData, UserInfo } from '@/data/datamanager';
import { useLessonData } from '@/data/LessonMapContext';
import { useSubjectData } from '@/data/SubjectMapContext';
import { useUserData } from '@/data/UserDataContext';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function regroupLessonsByDate(lessonArray: {subjectid: string, data: LessonData[]}[]) {
    let dateIndex = {};

    for (let i = 0; i < lessonArray.length; i++) {
        lessonArray[i].data.forEach((e) => {
            const localDay = dayKey(new Date(e.date + "T" + e.time));
            (dateIndex as any)[localDay] ??= [];
            (dateIndex as any)[localDay].push({
                subjectid: lessonArray[i].subjectid,
                data: e
            });
        })
    }

    for (let date in dateIndex) {
        // sort individual dates for time
        (dateIndex as any)[date].sort((a: any, b: any) => new Date(`${a.data.date}T${a.data.time}`).getTime() - new Date(`${b.data.date}T${b.data.time}`).getTime());
    }

    // sort dates
    dateIndex = Object.entries(dateIndex).sort((a, b) => new Date(a[0]).getTime() - new Date(b[0]).getTime());

    return dateIndex;
}

function AllLessonsTab({classid, userData}: {classid: string, userData: UserData}) {
    const [now] = useState(Date.now);
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width, height } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    const router = useRouter();
    const [refreshing, setRefreshing] = useState(false);
    const scrollRef = useRef<ScrollViewInstance>(null);
    const sectionRefs = useRef<{ [key: number]: ViewInstance | null}>({});
    const network = useNetworkContext();

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const classData = useClassData();

    let subjects = useSubjectData().subjects;
    const lessonsData = useLessonData().lessons;
    const lessonsLoading = useLessonData().loading;
    const unloadedLessons = useLessonData().unloadedLessons;
    const lessonsReload = useLessonData().reload;

    const lessonData = [] as {subjectid: string, data: LessonData[]}[];
    lessonsData.forEach((e: LessonData)=>{
        let subject = subjects.find((s: SubjectData)=>(s.lessons as string[]).includes(e._id))?._id;

        if (lessonData.find((lsn: any) => lsn.subjectid === subject)) {
            lessonData.find((lsn: any) => lsn.subjectid === subject)?.data.push(e);
        } else {
            lessonData.push({subjectid: subject, data: [e]});
            return;
        }
    });

    const reload = async () => {
        setRefreshing(true);
        await Promise.all([classData.load()]);
        lessonsReload();
        setRefreshing(false);
    };

    useFocusEffect(
        useCallback(() => {
            //reload();
        }, [])
    );

    if (classid === "") return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={40} color={theme.text} />
            <Text style={commonStyle.text}>{i18n.t("registry.lessons.warn.noclass.text")}</Text>
            <Pressable style={commonStyle.button} onPress={()=>router.replace("/profile/class/all", {withAnchor: true})}>
                <Text style={commonStyle.buttonText}>{i18n.t("registry.lessons.warn.noclass.button")}</Text>
            </Pressable>
        </View>
    );

    const lessons = regroupLessonsByDate(lessonData) as any[];

    const closestDate = (!lessonsLoading && lessons.length > 0) ? lessons.reduce(((prev, curr) => {
        return Math.abs(new Date(curr[0]).getTime() - now) < Math.abs(new Date(prev[0]).getTime() - now) ? curr : prev;
    })) : null;

    return (
        <>
            {(classData.loading && !refreshing) ? ( 
                <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                    <ActivityIndicator size="small" color={theme.text} />
                </View>
            ) : (
                    <>
                        <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                            {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, { justifyContent: "center", gap: 5, alignItems: "center", height: "100%" }]}>
                                <Ionicons name="school" size={40} color={theme.text} />
                                <Text style={commonStyle.headerText}>{classData.data.name}</Text>
                                <Text style={commonStyle.text}>{i18n.t("registry.lessons.header.description")}</Text>
                            </View>}
                            <View style={optimizationStyle.item}>
                                <ScrollView ref={scrollRef} style={commonStyle.dashboardSection} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={[{paddingBottom: bottomInset + 70}, (lessons.length === 0 ? { flex: 1} : null)]} refreshControl={
                                    <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.text} />
                                }>
                                    {/* <Text style={commonStyle.headerText}>{i18n.t("registry.lessons.header.text", {class: classData.data.name})}</Text> */}
                                    <View style={(lessons.length === 0 ? { flex: 1} : {})}>
                                        {lessons.length === 0 ? (
                                            <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 10 }}>
                                                <Ionicons name="albums-outline" size={40} color={theme.text} />
                                                <Text style={commonStyle.text}>{i18n.t("registry.lessons.warn.nolessons.text")}</Text>
                                            </View>
                                        ) : null}
                                        {lessons.map((e, i) => (
                                            <View
                                                key={e[0]}
                                                ref={(el) => {sectionRefs.current[new Date(e[0]).getTime()] = el}}
                                                onLayout={() => {
                                                    if (lessonsLoading || !closestDate) return;
                                                    if (e[0] === closestDate[0] && sectionRefs.current[new Date(e[0]).getTime()]) {
                                                        sectionRefs.current[new Date(e[0]).getTime()]?.measureLayout(
                                                            scrollRef.current as any,
                                                            (x, y) => {
                                                                scrollRef.current?.scrollTo({ y, animated: true });
                                                            },
                                                            () => {}
                                                        );
                                                    }
                                                }}
                                            >
                                                <DashboardItem title={new Date(e[0]).toLocaleDateString("en-GB", {
                                                    weekday: "long",
                                                    day: "2-digit",
                                                    month: "2-digit",
                                                    year: "numeric",
                                                })} items={e[1].map((e: any) => {
                                                    let teacher = classData.data.teachers.find((t: UserInfo) => t._id == e.data.teacher) ?? {};
                                                    let data = {
                                                        title: subjects.find((s: SubjectData) => s._id == e.subjectid)?.name,
                                                        subtitle: `${teacher?.surname} ${teacher?.name}`,
                                                        description: `${e.data.description}\n${new Date(`${e.data.date}T${e.data.time}`).toLocaleTimeString(undefined, {hour: "2-digit", minute: "2-digit"})}`,
                                                        onPress: () => {
                                                            router.push({pathname: `/(tabs)/registry/lessons/${e.data._id}` as any, params: {classid}});
                                                        }
                                                    } as any;
                                                    if (e.data.isExam == true) data.badge = {
                                                        text: i18n.t("registry.lessons.exam"),
                                                        color: theme.caution
                                                    }
                                                    if (e.data.scheduled == true) data.subtitle = `${i18n.t("calendar.exams.scheduled")}, ${data.subtitle}`;
                                                    return data;
                                                })} />
                                            </View>
                                        ))}
                                    </View>
                                </ScrollView>
                            </View>
                        </View>
                    <ActionButtons items={[
                        {
                            title: i18n.t("registry.lessons.create.title"),
                            iconName: "add",
                            onPress: () => {
                                router.push({pathname: `/modal/lesson/create` as any, params: {classid}});
                            },
                            display: classid === localClassId || Boolean(classData.data.teachers.find((e: UserInfo) => e._id === (userData as any).userInfo._id)),
                            enabled: classid === localClassId || network.serverReachable === true
                        }
                    ]} align="right" itemStyles={{ borderRadius: 360 }} />
                </>
            )}
        </>
    );
}

function LessonTab() {
    const { id } = useLocalSearchParams();
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const classData = useClassData();
    const user = useUserData();
    const language = useLanguage();
    const { lessons, unloadedLessons } = useLessonData();
    const lesson = (lessons as LessonData[]).find(item => item._id === id);
    const isTeacher = classData.data.teachers.some((member: UserInfo | string) =>
        (typeof member === "string" ? member : member._id) === user.data.userInfo._id);

    if (unloadedLessons.includes(id)) return <ActivityIndicator color={theme.text} />;
    if (!lesson) return (
        <View style={{ padding: 18 }}><Text style={style.text}>{i18n.t("examSchedule.lessonUnavailable")}</Text></View>
    );
    const dateTime = lesson.date + "T" + lesson.time;
    const day = findToday(language, dateTime);
    const time = new Date(dateTime).toLocaleTimeString(i18n.locale, { hour: "2-digit", minute: "2-digit" });

    return (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, width: "100%", maxWidth: 760, alignSelf: "center" }}>
            <View style={[style.card, { padding: 16, gap: 10 }]}>
                <Text accessibilityRole="header" style={style.headerText}>{lesson.title}</Text>
                <Text style={style.text}>{i18n.t("registry.lessons.datestring", { date: day, time })}</Text>
                <Text style={style.text}>{lesson.description}</Text>
                {lesson.isExam && <Text style={style.text}>{i18n.t("registry.lessons.exam")}</Text>}
            </View>
            {lesson.isExam && lesson.scheduled && <ExamSchedule key={lesson._id} lessonid={lesson._id} teacher={isTeacher} />}
        </ScrollView>
    );
}

export default function LessonsWrapper() {
    const userData = useUserData();
    const classid = userData.data.settings.activeClassId;
    const theme = useTheme();
    const params = useLocalSearchParams();
    const id = params.id as string;

    if (userData.loading) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    );

    switch (id) {
        case "all":
            return <AllLessonsTab classid={classid} userData={userData.data} />
        default:
            return <LessonTab />
    }

}