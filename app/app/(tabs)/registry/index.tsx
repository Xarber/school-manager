import ActionMenu from "@/components/actionMenu";
import GradeSummary from "@/components/GradeSummary";
import { useRoster } from "@/data/useRegister";
import i18n from "@/constants/i18n";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { useUserData } from "@/data/UserDataContext";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { Stack, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function RegistryTab() {
    const theme = useTheme();
    const router = useRouter();
    const HomeScreenStyle = createStyling.createHomeScreenStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const commonStyle = createStyling.createCommonStyles(theme);

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const userData = useUserData();
    const roster = useRoster();
    const activeClassId = userData.data.settings?.activeClassId;
    
    if (userData.loading) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    )

    if (activeClassId === "") return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={40} color={theme.text} />
            <Text style={commonStyle.text}>{i18n.t("registry.lessons.warn.noclass.text")}</Text>
            <Pressable style={commonStyle.button} onPress={()=>router.replace("/profile/class/all", {withAnchor: true})}>
                <Text style={commonStyle.buttonText}>{i18n.t("registry.lessons.warn.noclass.button")}</Text>
            </Pressable>
        </View>
    );

    const offline = activeClassId === "oflclsid";
    
    return (
        <>
            <Stack.Screen options={{ headerTitle: i18n.t("registry.stack.title") }} />
            <ScrollView style={commonStyle.mainView} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingBottom: bottomInset}} stickyHeaderIndices={[0]}>
                <BlurView style={[HomeScreenStyle.dashboardSectionHeader, {display: "none"}]}>
                    <Text style={HomeScreenStyle.welcomeText}>{i18n.t("registry.customheader.title")}</Text>
                </BlurView>
                <View style={[HomeScreenStyle.dashboard, optimizationStyle.container, {flex: 1}]}>
                    {!offline && <View style={optimizationStyle.item}><GradeSummary /></View>}
                    <View style={[optimizationStyle.item]}>
                        <ActionMenu title={i18n.t("registry.class.title")} items={[
                            ...(offline || roster.teacher ? [{ title: i18n.t("profile.class.subjects.all.create.title"), onPress: () => {
                                router.push({ pathname: "/modal/subject/[action]", params: { action: "create", classid: activeClassId } });
                            } }] : []),
                            { title: i18n.t("registry.class.homework.title"), onPress: () => {
                                router.push("/registry/homework");
                            } },
                            { title: i18n.t("registry.class.lessons.title"), onPress: () => {
                                router.push("/registry/lessons/all");
                            } },
                            ...(!offline ? [{ title: i18n.t("registry.class.grades.title"), onPress: () => {
                                router.push("/registry/grades");
                            } }, { title: i18n.t("register.attendance"), onPress: () => {
                                router.push("/registry/attendance" as import("expo-router").Href);
                            } }] : []),
                            { title: i18n.t("registry.class.comunications.title"), onPress: () => {
                                router.push("/registry/comunications/all");
                            } },
                            { title: i18n.t("registry.class.schedule.title"), onPress: () => {
                                router.push("/registry/schedule");
                            } },
                            { title: i18n.t("registry.class.resources.title"), onPress: () => {
                                router.push("/registry/resources/all");
                            } },
                        ]} />
                    </View>
                </View>
            </ScrollView>
        </>
    );
}