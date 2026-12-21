import ActionButtons from '@/components/actionButtons';
import DashboardItem, { getTextColor } from '@/components/dashboardItem';
import i18n from '@/constants/i18n';
import { useNetworkContext } from '@/constants/NetworkContext';
import createStyling, { defaultScreenSizes } from '@/constants/styling';
import { useTheme } from '@/constants/useThemes';
import { useClassData } from '@/data/ClassContext';
import { useComunicationData } from '@/data/ComunicationMapContext';
import { ComunicationData, DataManager, useDBitem, UserData, UserInfo } from '@/data/datamanager';
import { useUserData } from '@/data/UserDataContext';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function ComunicationTab({classid, comunicationid}: {classid: string, comunicationid: string}) {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyles = createStyling.createOptimizationStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const id = comunicationid;
    const [reply, setReply] = useState("");
    const userData = useUserData();
    const network = useNetworkContext();

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;
    const comunicationResponse = useDBitem(DataManager.comunicationResponseData.db, DataManager.comunicationResponseData.default);

    const comunicationReload = useComunicationData().reload;
    const comunicationData = useComunicationData().comunications;
    const { unloadedComunications, loading } = useComunicationData();
    
    const classData = useClassData();

    if (loading && unloadedComunications.includes(id)) {
        return (
            <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                <ActivityIndicator size="small" color={theme.text} />
            </View>
        );
    }

    let comunication = comunicationData.find((e: ComunicationData) => e._id === id);

    let userResponse = comunication?.responses ? comunication.responses.find((e: any) => e.user._id === userData.data.userInfo._id) : null;
    const responseSent = Boolean(userResponse);
    const accept = userResponse?.state;

    let canSend = comunication && ((comunication.confirmationType ?? "accept") === "message") ?
        (reply.trim().length > 0) : true;

    if (!network.serverReachable || comunicationResponse.loading) canSend = false;

    const isTeacher = classData.data.teachers.find((e: UserInfo) => e._id === userData.data.userInfo._id);

    const reload = async () => {
        await Promise.all([comunicationReload()]);
    };

    return !!comunication ? (
        <ScrollView showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
            <Stack.Screen options={{ headerTitle: comunication.title }} />
            {!!comunicationResponse.error && (
                <Text accessibilityRole="alert" style={commonStyle.text}>{comunicationResponse.error}</Text>
            )}
            <View style={[commonStyle.dashboardSection, { flex: 1, gap: 20 }]}>
                <View>
                    <Text style={commonStyle.headerText}>{comunication.title}</Text>
                    <View style={[commonStyle.card]}>
                        <Text style={[commonStyle.text, { fontSize: 15 }]}>{comunication.content}</Text>
                    </View>
                </View>
                {comunication.requiresConfirmation == true && (
                    <View style={[optimizationStyles.container, {gap: 20}]}>
                        <View style={[optimizationStyles.item, {gap: 10}]}>
                            <Text style={[commonStyle.headerText]}>{i18n.t("registry.comunications.reply.title")}</Text>
                            {(comunication.confirmationType ?? "accept") === "accept" && (
                                <ActionButtons containerStyles={{
                                    position: undefined,
                                    flex: 1,
                                    bottom: undefined,
                                    left: undefined,
                                    right: undefined
                                }} itemStyles={{borderRadius: 360, flex: 1}} items={[
                                    {
                                        title: i18n.t("registry.comunications.reply.accept"),
                                        styles: {
                                            backgroundColor: (!responseSent || (responseSent && accept)) ? theme.primary : theme.disabled,
                                            opacity: (canSend && !responseSent) ? 1 : 0.5
                                        },
                                        iconName: "checkmark",
                                        onPress: () => {
                                            if (!canSend || responseSent) return;
                                            comunicationResponse.create({
                                                comunicationid: comunication._id,
                                                state: true
                                            }).then(saved => {
                                                if (saved) reload();
                                            });
                                        },
                                        enabled: network.serverReachable === true
                                    }, {
                                        title: i18n.t("registry.comunications.reply.reject"),
                                        styles: {
                                            backgroundColor: (!responseSent || (responseSent && !accept)) ? theme.caution : theme.disabled,
                                            opacity: (canSend && !responseSent) ? 1 : 0.5
                                        },
                                        iconName: "ban",
                                        onPress: () => {
                                            if (!canSend || responseSent) return;
                                            comunicationResponse.create({
                                                comunicationid: comunication._id,
                                                state: false
                                            }).then(saved => {
                                                if (saved) reload();
                                            });
                                        },
                                        enabled: network.serverReachable === true
                                    }
                                ]} />
                            )}
                            {(comunication.confirmationType ?? "accept") === "message" && (
                                <View style={[modalStyle.cardEdit]}>
                                    <View style={modalStyle.cardEditField}>
                                        <Text style={modalStyle.cardEditFieldText}>{i18n.t("registry.comunications.reply.message")}</Text>
                                        <TextInput readOnly={(responseSent)} maxLength={300} style={modalStyle.cardEditFieldInput} placeholderTextColor={theme.disabled} placeholder={i18n.t("registry.comunications.reply.messagePlaceholder")} value={userResponse?.message ?? reply} onChangeText={text => setReply(text)}/>
                                    </View>
                                    <TouchableOpacity disabled={(!canSend || responseSent)} style={[commonStyle.wideButton, ((!canSend || responseSent) ? { backgroundColor: theme.disabled } : null)]} onPress={() => {
                                        comunicationResponse.create({
                                            comunicationid: comunication._id,
                                            message: reply
                                        }).then(saved => {
                                            if (saved) reload();
                                        });
                                    }}>
                                        <Text style={commonStyle.buttonText}>{i18n.t("registry.comunications.reply.send")}</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                        {isTeacher && (
                            <View style={[optimizationStyles.item, {gap: 10}]}>
                                <Text style={[commonStyle.headerText]}>{i18n.t("registry.comunications.responses.title")}</Text>
                                <View style={[commonStyle.card]}>
                                    {comunication.responses.length == 0 && (
                                        <View style={{display: "flex", justifyContent: "center", alignItems: "center", gap: 10}}>
                                            <Ionicons name="albums-outline" size={40} color={theme.text} />
                                            <Text style={commonStyle.text}>{i18n.t("registry.comunications.responses.none")}</Text>
                                        </View>
                                    )}
                                    {comunication.responses.map((e: any) => {
                                        return (
                                            <View key={e._id} style={{gap: 10}}>
                                                <Text style={[commonStyle.headerText]}>{e.user.name}</Text>
                                                {e.message && <Text style={commonStyle.text}>{e.message}</Text>}
                                                <View style={{gap: 10}}>
                                                    {!e.message && <Text style={[commonStyle.dashboardSectionItemBadge, { backgroundColor: theme.action, color: getTextColor(theme.action) }]}>{e.state ? i18n.t("registry.comunications.responses.accepted") : i18n.t("registry.comunications.responses.rejected")}</Text>}
                                                    <Text style={commonStyle.text}>{new Date(e.editedAt).toLocaleString()}</Text>
                                                </View>
                                            </View>
                                        )
                                    })}
                                </View>
                            </View>
                        )}
                    </View>
                )}
            </View>
        </ScrollView>
    ) : (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={commonStyle.text}>{i18n.t("registry.comunications.warn.notfound.text")}</Text>
        </View>
    )
}

function AllComunications({classid, userData}: {classid: string, userData: UserData}) {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width, height } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    const router = useRouter();
    const [refreshing, setRefreshing] = useState(false);
    const network = useNetworkContext();

    const classData = useClassData();

    const comunicationData = useComunicationData().comunications;
    const { unloadedComunications, loading } = useComunicationData();
    const comunicationsReload = useComunicationData().reload;

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const reload = async () => {
        setRefreshing(true);
        await Promise.all([classData.load()]);
        comunicationsReload();
        setRefreshing(false);
    };

    useFocusEffect(
        useCallback(() => {
            //reload();
        }, [])
    );

    let comunications: ComunicationData[] = [...comunicationData, ...unloadedComunications.map((id: string) => (
        {
            _id: id,
            title: i18n.t("components.unloaded.comunication.title"),
            content: i18n.t("components.unloaded.comunication.description"),
            responses: []
        }
    ))];

    return ((classData.loading) && !refreshing) ? ( 
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    ) : (
        <>
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, { justifyContent: "center", gap: 5, alignItems: "center", height: "100%" }]}>
                    <Ionicons name="school" size={40} color={theme.text} />
                    <Text style={commonStyle.headerText}>{classData.data.name}</Text>
                    <Text style={commonStyle.text}>{i18n.t("registry.comunications.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView style={[]} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: bottomInset + 70 }, (comunications.length == 0 ? { flex: 1 } : {})]} refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.text} />
                    }>
                        {/* <Text style={commonStyle.headerText}>{i18n.t("registry.comunications.header.text", {class: classData.data.name})}</Text> */}
                        <View style={(comunications.length == 0 ? { flex: 1 } : {})}>
                            {comunications.length == 0 && (
                                <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 10 }}>
                                    <Ionicons name="albums-outline" size={40} color={theme.text} />
                                    <Text style={commonStyle.text}>{i18n.t("registry.comunications.warn.nocomunications.text")}</Text>
                                </View>
                            )}
                            <DashboardItem hideIfEmpty={true} items={comunications.map((e: ComunicationData) => {
                                let description = `${e.content?.split("\n").slice(0, 2).join("\n")}`;
                                if (description.length > 100) description = description.slice(0, 100) + "...";
                                return {
                                    title: e.title,
                                    description,
                                    onPress: () => {
                                        router.push({pathname: `/(tabs)/registry/comunications/${e._id}` as any, params: {classid: classid}});
                                    }
                                }
                            })} />
                        </View>
                    </ScrollView>
                </View>
            </View>
            <ActionButtons items={[
                {
                    title: i18n.t("registry.comunications.create.title"),
                    iconName: "add",
                    onPress: () => {
                        router.push({pathname: `/modal/comunication/create` as any, params: {classid: classid}});
                    },
                    display: classData.data.teachers.find((e: UserInfo) => e._id === (userData as any).userInfo._id) ? true : false,
                    enabled: network.serverReachable === true
                }
            ]} align="right" itemStyles={{ borderRadius: 360 }} />
        </>
    );
}

export default function ComunicationsTab() {
    const params = useLocalSearchParams();
    const id = params.id;
    const theme = useTheme();
    const router = useRouter();
    const commonStyle = createStyling.createCommonStyles(theme);

    const userData = useUserData();
    const activeClassId = userData.data.settings.activeClassId;

    if (userData.loading) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="small" color={theme.text} />
        </View>
    );

    if (activeClassId == "") return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={40} color={theme.text} />
            <Text style={commonStyle.text}>{i18n.t("registry.comunications.warn.noclass.text")}</Text>
            <Pressable style={commonStyle.button} onPress={()=>router.replace("/profile/class/all", {withAnchor: true})}>
                <Text style={commonStyle.buttonText}>{i18n.t("registry.lessons.warn.noclass.button")}</Text>
            </Pressable>
        </View>
    );

    switch (id) {
        case 'all': 
            return <AllComunications classid={activeClassId} userData={userData.data} />;
        default:
            return <View style={[commonStyle.dashboardSection, { flex: 1 }]}><ComunicationTab classid={activeClassId} comunicationid={id as string}/></View>
    }
}