import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import DashboardItem from "@/components/dashboardItem";
import i18n from "@/constants/i18n";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { useAccountData } from "@/data/AccountDataContext";
import { ClassData, DataManager, prepareOfflineData } from "@/data/datamanager";
import { useUserData } from "@/data/UserDataContext";
import { BlurView } from "expo-blur";
import { Href, router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function ProfileTab() {
    const theme = useTheme();
    const [refreshing, setRefreshing] = useState(false);
    const HomeScreenStyle = createStyling.createHomeScreenStyles(theme);
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);

    const userData = useUserData();
    const accountData = useAccountData();

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const classIds = recordIds(userData.data.classes);
    const { map: classMap, loaders: classLoaders, reload: reloadClasses } =
        useLinkedRecords(DataManager.classData, "classid", classIds);

    const classes = (Object.values(classMap) as ClassData[])
    .filter((cls: ClassData) => typeof cls === "object" && cls)
    .map((cls: ClassData) => {
        return ({
            _id: cls._id,
            title: cls.name,
            description: cls.notes.slice(0, 2).join("\n"),
            badge: (cls._id === userData.data.settings.activeClassId ? {
                text: i18n.t("profile.class.active.badge.title"),
                color: "#0A84FF"
            } : null),
            onPress: () => {
                router.push(`/profile/class/${cls._id}`, {withAnchor: true});
            }
        })
    });

    const unloadedClasses = (classIds as string[])
    .filter((cls: any) => typeof classMap[cls] === "undefined")
    .map((cls: any) => {
        return ({
            _id: cls,
            title: `${i18n.t("components.unloaded.class.title")}`,
            description: `${i18n.t("components.unloaded.class.description")}`,
            badge: null,
            onPress: () => {}
        })
    });

    classes.push({
        _id: DataManager.classData.offline,
        title: i18n.t("profile.class.offlineclass.name"),
        description: i18n.t("profile.class.offlineclass.description"),
        badge: (DataManager.classData.offline === userData.data.settings.activeClassId ? {
            text: i18n.t("profile.class.active.badge.title"),
            color: "#0A84FF"
        } : null),
        onPress: () => {
            router.push(`/profile/class/${DataManager.classData.offline}`, {withAnchor: true});
        }
    });

    classes.push(...unloadedClasses);

    const profilePageData = {
        userdata: userData.data,
        classes,
        accountdata: accountData
    };

    const activeClassIndex = classes.findIndex(cls => cls._id === userData.data.settings.activeClassId);

    if (activeClassIndex > 0) {
        const [item] = profilePageData.classes.splice(activeClassIndex, 1);
        profilePageData.classes.unshift(item);
    }

    const reload = async () => {
        setRefreshing(true);
        reloadClasses();
        await Promise.all([accountData.load(), userData.load()]);
        setRefreshing(false);
    };


    const isUserLoggedIn = profilePageData.accountdata.data.active;

    useEffect(()=>{
        void prepareOfflineData({ userInfo: DataManager.userInfo.default, keys: DataManager.classData });
    }, []);
    
    return (
        <>
            <Stack.Screen options={{ headerTitle: i18n.t("profile.stack.title") }} />
            {classLoaders}
            {
                ((userData.loading || accountData.loading) && !refreshing) ? (
                    <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                        <ActivityIndicator size="small" color={theme.text} />
                    </View>
                ) : (
                    <ScrollView style={commonStyle.mainView} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} stickyHeaderIndices={[0]} contentContainerStyle={{ paddingBottom: bottomInset }} refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.text} />
                    }>
                        <BlurView style={[HomeScreenStyle.dashboardSectionHeader, {display: "none"}]}>
                            <Text style={HomeScreenStyle.welcomeText}>{isUserLoggedIn ? i18n.t("profile.customheader.loggedin.title", {user: profilePageData.userdata.userInfo.name}) : i18n.t("profile.customheader.loggedout.title")}</Text>
                        </BlurView>
                        <View style={[HomeScreenStyle.dashboard, optimizationStyle.container]}>
                            <View style={optimizationStyle.item}>
                                <DashboardItem title={isUserLoggedIn ? i18n.t("profile.panel.loggedin.title", {user: profilePageData.userdata.userInfo.name}) : i18n.t("profile.panel.loggedout.title")} items={(()=>{
                                    const items = [
                                        { title: i18n.t("profile.panel.name.title"), description: profilePageData.userdata.name, onPress: () => {
                                            router.push("/profile/profiledata", {withAnchor: true});
                                        }},
                                        { title: i18n.t("profile.panel.settings.title"), description: i18n.t("profile.panel.settings.description"), onPress: () => {
                                            router.push("/profile/settings/all", {withAnchor: true});
                                        }}
                                    ];
                                    if (isUserLoggedIn && accountData.data.xcenter) {
                                        const admin = userData.data.userInfo.role === "admin";
                                        const destinations = [
                                            ["school.title", "school.intro", "schools"],
                                            ["chat.title", "chat.intro", "chat"],
                                            ["family.title", "family.intro", "family"],
                                            [admin ? "management.adminTitle" : "management.access", "management.intro", "access"],
                                            ["management.feedback", "management.feedbackIntro", "feedback"],
                                        ];
                                        for (const [title, description, path] of destinations) {
                                            items.push({
                                                title: i18n.t(title), description: i18n.t(description),
                                                onPress: () => router.push(("/profile/" + path) as Href),
                                            });
                                        }
                                    }
                                    if (!isUserLoggedIn) {
                                        items.push({ title: i18n.t("profile.panel.login.title"), description: i18n.t("profile.panel.login.description"), onPress: () => {
                                            router.push("/welcome/account/login");
                                        }});
                                    } else if (!accountData.data.xcenter) {
                                        items.push({ title: i18n.t("welcome.account.migration.entry"), description: i18n.t("welcome.account.migration.linkDescription"), onPress: () => {
                                            router.push("/welcome/account/link");
                                        }});
                                        items.push({ title: i18n.t("profile.panel.logout.title"), description: i18n.t("profile.panel.logout.description"), onPress: () => {
                                            router.push("/welcome/account/logout");
                                        }});
                                    }
                                    return items;
                                })()} />
                            </View>
                            <View style={optimizationStyle.item}>
                                <DashboardItem title={i18n.t("profile.class.header.title")} items={(profilePageData.classes.slice(0, 5)) as any} expand={()=>{
                                    router.push("/profile/class/all", {withAnchor: true});
                                }}/>
                            </View>
                        </View>
                    </ScrollView>
                )
            }
        </>
    );
}