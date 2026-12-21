import { schoolDate } from "@/utils/schoolDates";
import { localClassId } from "@/data/localClass";
import ActionButtons from '@/components/actionButtons';
import DashboardItem from '@/components/dashboardItem';
import i18n from '@/constants/i18n';
import { useNetworkContext } from '@/constants/NetworkContext';
import createStyling, { defaultScreenSizes } from '@/constants/styling';
import { useTheme } from '@/constants/useThemes';
import { useClassData } from '@/data/ClassContext';
import { ClassData, HomeworkData, SubjectData, UserData, UserInfo } from "@/data/datamanager";
import { useHomeworkData } from '@/data/HomeworkMapContext';
import { useSubjectData } from '@/data/SubjectMapContext';
import { useUserData } from '@/data/UserDataContext';
import { Ionicons } from '@expo/vector-icons';
import { TabView, TabBar } from "react-native-tab-view";
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function regroupHomework(homeworkArray: {subjectid: string, data: HomeworkData[]}[]) {
    let homeworkList = [] as any[];

    for (let i = 0; i < homeworkArray.length; i++) {
        homeworkArray[i].data.forEach((e) => {
            homeworkList.push({...e, subjectid: homeworkArray[i].subjectid});
        })
    }

    return homeworkList;
}

export function stringToColor(str: string) {
  let hash = 0;

  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }

  const r = (hash >> 0) & 255;
  const g = (hash >> 8) & 255;
  const b = (hash >> 16) & 255;

  return `rgb(${r}, ${g}, ${b})`;
}

function HomeworkList({ homework, classData, refreshing, reload }: {
    homework: HomeworkData[]; classData: ClassData; refreshing: boolean; reload: () => void;
}) {
    const dateIndex: { [date: string]: HomeworkData[] } = {};
    const allDates: {date: string, timestamp: number}[] = [];
    const scrollRef = useRef<ScrollViewInstance>(null);
    const sectionRefs = useRef<{ [key: number]: ViewInstance | null}>({});
    const [now] = useState(Date.now);
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const homeworkLoading = useHomeworkData().loading;

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    let subjects = useSubjectData().subjects;

    for (let i = 0; i < homework.length; i++) {
        const dateObj = schoolDate(homework[i].dueDate);
        const date = dateObj.toLocaleDateString(i18n.locale, {
            weekday: "long",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
        });
        if (!dateIndex[date]) {
            dateIndex[date] = [];
        }
        dateIndex[date].push(homework[i]);
        if (!allDates.find(e=>e.date === date)) allDates.push({date, timestamp: dateObj.getTime()});
    }
    allDates.sort((a, b) => a.timestamp - b.timestamp);

    const closestDate = (!homeworkLoading && allDates.length > 0) ? allDates.reduce(((prev, curr) => {
        return Math.abs(curr.timestamp - now) < Math.abs(prev.timestamp - now) ? curr : prev;
    })) : null;

    return allDates.length > 0 ? (
        <ScrollView ref={scrollRef} style={commonStyle.dashboardSection} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingBottom: bottomInset + 70}} refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.text} />
        }>
            <View>
                {
                    allDates.map((dateObj) => {
                        let date = dateObj.date;
                        return (
                            <View
                                key={date}
                                ref={(el) => {sectionRefs.current[dateObj.timestamp] = el}}
                                onLayout={() => {
                                    if (homeworkLoading || !closestDate) return;
                                    if (dateObj.timestamp === closestDate.timestamp && sectionRefs.current[dateObj.timestamp]) {
                                        sectionRefs.current[dateObj.timestamp]?.measureLayout(
                                            scrollRef.current as any,
                                            (x, y) => {
                                                scrollRef.current?.scrollTo({ y, animated: true });
                                            },
                                            () => {}
                                        );
                                    }
                                }}
                            >
                                <DashboardItem
                                    title={date}
                                    items={dateIndex[date].map(e=>{
                                        return {
                                            title: e.title,
                                            description: e.description,
                                            badge: {
                                                text: (subjects.find((s: any) => s._id == (e as any).subjectid) as any)?.name,
                                                color: stringToColor((e as any).subjectid)
                                            },
                                            onPress: () => {}
                                        };
                                    })}
                                />
                            </View>
                        );
                    })
                }
            </View>
        </ScrollView>
    ) : null;
}

function HomeworkComponent({mode, userData, classid, classData, reload, refreshing, homeworkData}: {mode: 'all' | 'completed' | 'missed', classData: ClassData, userData: UserData, classid: string, refreshing: boolean, reload: any, homeworkData: any}) {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const datePoolLength = 5;
    const datePool = [];
    for (let i = 0; i < datePoolLength; i++) {
        let date = new Date();
        date.setDate(new Date().getDate() + i);
        datePool.push(date.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
        }));
    }

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;
    
    const allClassHomework = regroupHomework(homeworkData || []);
    
    const homeworkPageData = {
        homework: allClassHomework,
        userdata: userData as UserData
    }

    const homework = Object.values(homeworkPageData.homework) as HomeworkData[];
    const filteredItems = homework.filter((item) => {
        if (mode === "all") return true;
        // Filter user's completedhomework {classid, subjectid, homeworkid}, and check if the homework item has those same properties
        if (mode === "completed") {
            const completedhomework = userData.completedhomework.filter((homeworkid: any) => {
                return homeworkid === item._id;
            });
            if (completedhomework.length > 0) return true;
        }
        if (schoolDate(item.dueDate).getTime() < new Date().getTime()) {
            if (mode === "missed") return true;
        }
        return false;
    })

    return (filteredItems.length == 0 ? (
            <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 10 }}>
                <Ionicons name="albums-outline" size={40} color={theme.text} />
                <Text style={commonStyle.text}>{i18n.t("registry.homework.warn.nohomework.text")}</Text>
            </View>
        ) : (
            <>
                <HomeworkList homework={filteredItems} classData={classData} refreshing={refreshing} reload={reload} />
            </>
        )
    );
}

function HomeworkTab({userData}: {userData: UserData}) {
    const router = useRouter();
    const theme = useTheme();
    const classid = userData.settings.activeClassId;
    const [refreshing, setRefreshing] = useState(false);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const commonStyle = createStyling.createCommonStyles(theme);
    const { width, height } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    const network = useNetworkContext();

    const classData = useClassData();
    const subjects = useSubjectData().subjects;

    const homeworksData = useHomeworkData().homework as HomeworkData[];
    const homeworkReload = useHomeworkData().reload;
    const homeworkLoading = useHomeworkData().unloadedHomework;
    const homeworkData = [] as {subjectid: string, data: HomeworkData[]}[];

    let mergedHomeworkData = [...homeworksData, ...homeworkLoading.map((h: string) => {
        return {
            _id: h,
            title: i18n.t("components.unloaded.homework.title"),
            description: i18n.t("components.unloaded.homework.description"),
            dueDate: "",
        }
    })] as HomeworkData[];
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
        await Promise.all([classData.load()]);
        homeworkReload();
        setRefreshing(false);
    };

    useFocusEffect(
        useCallback(()=>{
            //reload();
        }, [])
    )

    const [tabIndex, setTabIndex] = useState(0);

    const tabRoutes = [
        { key: 'all', title: i18n.t('registry.homework.tab.all.title') },
        { key: 'completed', title: i18n.t('registry.homework.tab.completed.title') },
        { key: 'missed', title: i18n.t('registry.homework.tab.missed.title') },
    ];

    function AllHomework() {
        return <HomeworkComponent mode="all" userData={userData} classData={classData.data} refreshing={refreshing} reload={reload} homeworkData={homeworkData} classid={classid} />
    }

    function CompletedHomework() {
        return <HomeworkComponent mode="completed" userData={userData} classData={classData.data} refreshing={refreshing} reload={reload} homeworkData={homeworkData} classid={classid} />
    }

    function MissedHomework() {
        return <HomeworkComponent mode="missed" userData={userData} classData={classData.data} refreshing={refreshing} reload={reload} homeworkData={homeworkData} classid={classid} />
    }

    if (classid == "") return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={40} color={theme.text} />
            <Text style={commonStyle.text}>{i18n.t("registry.comunications.warn.noclass.text")}</Text>
            <Pressable style={commonStyle.button} onPress={()=>router.replace("/profile/class/all", {withAnchor: true})}>
                <Text style={commonStyle.buttonText}>{i18n.t("registry.lessons.warn.noclass.button")}</Text>
            </Pressable>
        </View>
    )

    if ((classData.loading) && !refreshing) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    );

    return (
        <>
            <View style={[optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, { justifyContent: "center", gap: 5, alignItems: "center", height: "100%" }]}>
                    <Ionicons name="school" size={40} color={theme.text} />
                    <Text style={commonStyle.headerText}>{classData.data.name}</Text>
                    <Text style={commonStyle.text}>{i18n.t("registry.homework.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <TabView
                        navigationState={{
                            index: tabIndex,
                            routes: tabRoutes,
                        }}
                        onIndexChange={setTabIndex}
                        initialLayout={{ width }}
                        renderScene={({ route }) => {
                            const mode = route.key as 'all' | 'completed' | 'missed';

                            return (
                                <HomeworkComponent
                                    mode={mode}
                                    userData={userData}
                                    classData={classData.data}
                                    refreshing={refreshing}
                                    reload={reload}
                                    homeworkData={homeworkData}
                                    classid={classid}
                                />
                            );
                        }}
                        renderTabBar={(props) => (
                            <TabBar
                                {...props}
                                activeColor={theme.text}
                                inactiveColor={theme.text}
                                indicatorStyle={{ backgroundColor: theme.primary }}
                                style={{ backgroundColor: theme.background }}
                            />
                        )}
                    />
                </View>
            </View>
            <ActionButtons items={[
                {
                    title: i18n.t("registry.homework.create.title"),
                    iconName: "add",
                    onPress: () => {
                        router.push({pathname: `/modal/homework/create` as any, params: {classid: userData.settings.activeClassId}});
                    },
                    display: classid === localClassId || Boolean(classData.data.teachers.find((teacher: UserInfo) => teacher._id === (userData as any).userInfo._id)),
                    enabled: classid === localClassId || network.serverReachable === true
                }
            ]} align="right" itemStyles={{ borderRadius: 360 }} />
        </>
    )
}

export default function HomeworkWrap() {
    const userData = useUserData();
    const theme = useTheme();

    return (userData.loading ? 
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View> : 
        <HomeworkTab userData={userData.data} />
    )
}