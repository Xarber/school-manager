import { addDays, dayKey, schoolDate } from "@/utils/schoolDates";
import DashboardItem from "@/components/dashboardItem";
import UserGrades from "@/components/gradesComponent";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { BlurView } from "expo-blur";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import findToday from "@/components/findToday";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useClassData } from "@/data/ClassContext";
import { HomeworkData, LessonData, SubjectData, UserData, WeekSchedule } from "@/data/datamanager";
import { useHomeworkData } from "@/data/HomeworkMapContext";
import { useLessonData } from "@/data/LessonMapContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { useUserData } from "@/data/UserDataContext";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { filterExamsDate, filterLessonsFromExams } from "../calendar";
import { regroupHomework, stringToColor } from "../registry/homework";
import { regroupLessonsByDate } from "../registry/lessons/[id]";
import { useAlert } from "@/components/alert/AlertContext";

function HomeScreen({userData}: {userData: UserData}) {
    const language = useLanguage();
    const theme = useTheme();
    const router = useRouter();
    const [refreshing, setRefreshing] = useState(false);
    const HomeScreenStyle = createStyling.createHomeScreenStyles(theme);
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const alert = useAlert();

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;
    
    const activeClassId = userData.settings.activeClassId;

    const classData = useClassData();

    let subjects = useSubjectData().subjects;
    const lessonsData = useLessonData().lessons;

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

    const homeworksData = useHomeworkData().homework;
    const homeworkData = [] as {subjectid: string, data: HomeworkData[]}[];
    homeworksData.forEach((e: HomeworkData)=>{
        let subject = subjects.find((s: SubjectData)=>(s.homework as string[]).includes(e._id))?._id;

        if (homeworkData.find((hmw: any) => hmw.subjectid === subject)) {
            homeworkData.find((hmw: any) => hmw.subjectid === subject)?.data.push(e);
        } else {
            homeworkData.push({subjectid: subject, data: [e]});
            return;
        }
    });

    const reload = async () => {
        setRefreshing(true);
        //await Promise.all([userData.load()]);
        await Promise.all([]);
        setRefreshing(false);
    };
    
    useFocusEffect(
        useCallback(()=>{
            //reload();
        }, [])
    )

    if (activeClassId == "") return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={40} color={theme.text} />
            <Text style={commonStyle.text}>{i18n.t("registry.lessons.warn.noclass.text")}</Text>
            <Pressable style={commonStyle.button} onPress={()=>router.replace("/profile/class/all", {withAnchor: true})}>
                <Text style={commonStyle.buttonText}>{i18n.t("registry.lessons.warn.noclass.button")}</Text>
            </Pressable>
        </View>
    );
    
    const allClassHomework = regroupHomework(homeworkData);
    const allClassLessons = regroupLessonsByDate(lessonData);
    const lessons = filterLessonsFromExams(false, allClassLessons);
    const exams = filterLessonsFromExams(true, allClassLessons);

    const tomorrow = addDays(new Date(), 1);
    const tomorrowKey = dayKey(tomorrow);
    const lessonDay = (item: LessonData) => dayKey(new Date(item.date + "T" + item.time));
    const upcomingExams = filterExamsDate(3, exams).filter((item: LessonData) => lessonDay(item) > tomorrowKey);
    const tomorrowExams = filterExamsDate(1, exams).filter((item: LessonData) => lessonDay(item) === tomorrowKey);
    const tomorrowLessons = filterExamsDate(1, lessons).filter((item: LessonData) => lessonDay(item) === tomorrowKey);
    const tomorrowHomework = allClassHomework.filter(item => dayKey(schoolDate(item.dueDate)) === tomorrowKey);

    const tomorrowHours = classData.data.schedule.find((e: WeekSchedule) => e.day === tomorrow.getDay())?.hours ?? [];
    const tomorrowSubjects = [] as {subject: string, hours: string[]}[];
    tomorrowHours.forEach((s: any) => {
        s.subjects.forEach((e: string) => {
            let subIndex = tomorrowSubjects.find((e2: any) => e2.subject === e);
            if (!subIndex) tomorrowSubjects.push({subject: e, hours: [s.startTime + " - " + s.endTime]});
            else subIndex.hours.push(s.startTime + " - " + s.endTime);
        });
    });

    const tomorrowDay = tomorrow.toLocaleDateString(i18n.locale, {
        weekday: "long",
    });
    
    let tomorrowSection: any[] = [];
    if (tomorrowExams.length > 0) tomorrowSection = [...tomorrowSection, ...tomorrowExams];
    if (tomorrowHomework.length > 0) tomorrowSection = [...tomorrowSection, ...tomorrowHomework];
    if (tomorrowLessons.length > 0) tomorrowSection = [...tomorrowSection, ...tomorrowLessons];
    if (tomorrowSubjects.length > 0) {
        tomorrowSubjects.forEach((subject: {subject: string, hours: string[]}) => {
            if (tomorrowSection.find((e: any) => e.subjectid === subject.subject)) return;
            tomorrowSection.push({
                isSchedule: true,
                subjectid: subject.subject,
                title: subjects.find((e: SubjectData) => e._id === subject.subject)?.name,
                description: subject.hours.join(", ")
            });
        })
    }

    let homescreenPageData = {
        homework: allClassHomework,
        grades: userData.grades ?? [],
        subjects: subjects,
        tomorrow: tomorrowSection,
        exams: exams,
        userdata: userData
    };

    const today = findToday(language);

    return (
        <>
            <Stack.Screen options={{ headerTitle: today }} />
            {
                ((classData.loading) && !refreshing) ? (
                    <View style={{flex: 1, alignItems: "center", justifyContent: "center"}}>
                        <ActivityIndicator size="small" color={theme.text} />
                    </View>
                ) : (
                    <ScrollView style={commonStyle.mainView} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} stickyHeaderIndices={[0]} contentContainerStyle={{paddingBottom: bottomInset}} refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.text} />
                    }>
                        <BlurView style={[HomeScreenStyle.dashboardSectionHeader, {display: "none"}]}>
                            <Text style={HomeScreenStyle.welcomeText}>{today}</Text>
                        </BlurView>
                        <View style={[HomeScreenStyle.dashboard, optimizationStyle.container]}>
                            {/* todo - Schedule, Exams, Quick Homework */}
                            <View style={optimizationStyle.item}>
                                <DashboardItem title={i18n.t("home.tomorrow.title")} items={homescreenPageData.tomorrow.map((e: any, i: number)=>{
                                    let subject = subjects.find((s: any)=>s._id === e.subjectid)?.name;
                                    let data = {
                                        title: e.title,
                                        description: e.description,
                                        subtitle: (e.isExam ? i18n.t("home.tomorrow.exam") : 
                                            (!!e.dueDate ? i18n.t("home.tomorrow.homework") : 
                                            (!!e.isSchedule ? i18n.t("home.tomorrow.schedule") : 
                                            i18n.t("home.tomorrow.lesson")
                                            ))),
                                        onPress: () => {
                                            //router.push(`/calendar/${e.date}`);
                                        }
                                    } as any;
                                    if (subject && !e.isSchedule) data.badge = {
                                        text: subject,
                                        color: stringToColor(e.subjectid)
                                    };
                                    return data;
                                })} />
                            </View>
                            <View style={optimizationStyle.item}>
                                <UserGrades items={[]} maxItems={3} expand={() => {
                                    router.push("/registry/grades", {withAnchor: true});
                                }}/>
                                <DashboardItem title={i18n.t("home.upcoming.title")} items={upcomingExams.map((e: any, i: number)=>{
                                    let subject = subjects.find((s: any)=>s._id === e.subjectid)?.name;
                                    let data = {
                                        title: e.title,
                                        description: e.description,
                                        subtitle: e.date,
                                        onPress: () => {
                                            //router.push(`/calendar/${e.date}`);
                                        }
                                    } as any;
                                    if (subject) data.badge = {
                                        text: subject,
                                        color: stringToColor(e.subjectid)
                                    }
                                    return data;
                                })} maxItems={3} expand={() => {
                                    router.push("/registry/lessons/all", {withAnchor: true});
                                }}/>
                            </View>
                        </View>
                    </ScrollView>
                )
            }
        </>
    );
}

export default function HomeScreenHandler() {
    const userData = useUserData();
    const theme = useTheme();

    return (
        <>
            {
                userData.loading ? (
                    <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                        <ActivityIndicator size="small" color={theme.text} />
                    </View>
                ) : (
                    <HomeScreen userData={userData.data} />
                )
            }
        </>
    )
}