import SubjectChoices from "@/components/SubjectChoices";
import DateField from "@/components/DateField";
import { useTheme } from '@/constants/useThemes';
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { AlertProps, useAlert } from '@/components/alert/AlertContext';
import { KeyboardShift } from '@/components/keyboardShift';
import i18n from '@/constants/i18n';
import { useNetworkContext } from '@/constants/NetworkContext';
import createStyling from '@/constants/styling';
import { useClassData } from '@/data/ClassContext';
import { DataManager, useDBitem } from '@/data/datamanager';
import { useUserData } from '@/data/UserDataContext';
import { BlurView } from 'expo-blur';

interface updateHomeworkProps {
    action: string;
    classid: string;
    subjectid: string;
    title: string;
    description: string;
    date: string;
    time: string;
    points?: number;
    setLoading: (loading: boolean) => void;
    create: (data: object) => Promise<any>;
    alert: {
        show: (props: AlertProps) => void;
        hide: () => void;
    }
}

async function updateHomework({action, classid, subjectid, title, description, date, time, points, setLoading, create, alert}: updateHomeworkProps) {
    setLoading(true);
    switch (action) {
        case "create":
            create({
                classid,
                subjectid,
                title,
                description,
                dueDate: `${date}T${time}`,
                points
            }).then(data => {
                if (!data || typeof data !== "string") throw new Error(i18n.t("components.saveFailed"));
                alert.show({title: i18n.t("modal.homework.create.success.title"), message: i18n.t("modal.homework.create.success.description"), actions: [
                    {
                        title: i18n.t("modal.homework.create.success.confirm"),
                        onPress: () => {
                            alert.hide();
                            router.back();
                        }
                    }
                ]});
                setLoading(false);
            }).catch(err => {
                alert.show({title: i18n.t("modal.homework.create.error.title"), message: err instanceof Error ? err.message : String(err)});
                setLoading(false);
            })
            break;
        default:
            setLoading(false);
            return {error: "Invalid action"};
    }
}

function NewHomework() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const [homeworkName, setHomeworkName] = useState("");
    const [subjectId, setSubjectId] = useState("");
    const [date, setDate] = useState(new Date());
    const [homeworkDescription, setHomeworkDescription] = useState("");
    const params = useLocalSearchParams();
    const classId = params.classid as string;
    const network = useNetworkContext();

    const [bottomHeight, setBottomHeight] = useState(0);

    const userData = useUserData();
    const [loading, setLoading] = useState(false);

    const canProceed = (classId === DataManager.classData.offline || network.serverReachable === true) && (homeworkName.trim().length > 0) && (subjectId.length > 0);

    const classData = useClassData();


    const homeworkData = useDBitem(DataManager.homeworkData.db, DataManager.homeworkData.default);

    const alert = useAlert();

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("modal.homework.create.stack.title")}} />
            {
                classData.loading ? <ActivityIndicator size="small" color={theme.text} /> : 
                <KeyboardShift>
                    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingBottom: bottomHeight}}>
                        <View style={[commonStyle.dashboardSection, modalStyle.container, {flex: 1}]}>
                            <View style={modalStyle.cardDetails}>
                                <Text style={commonStyle.headerText}>{homeworkName || i18n.t("modal.homework.create.name.default")}</Text>
                                <Text style={commonStyle.text}>{homeworkDescription || i18n.t("modal.homework.create.description.default")}</Text>
                                <Text style={commonStyle.text}>{i18n.t("modal.homework.create.datetime.description", {date: date.toLocaleDateString(), time: date.toLocaleTimeString()})}</Text>
                                {
                                    userData.loading ? 
                                    <ActivityIndicator size="small" color={theme.text} /> :
                                    <Text style={commonStyle.text}>{i18n.t("modal.homework.create.teacher.text", { teacher: userData.data.name })}</Text>
                                }
                                <Text style={[commonStyle.text, {display: "none"}]}>{i18n.t("modal.homework.create.createdon.text", {createdOn: new Date().toDateString()})}</Text>
                                <Text style={[commonStyle.text, {display: "none"}]}>{i18n.t("modal.homework.create.merge.text", {homeworkName: homeworkName || i18n.t("modal.homework.create.name.default"), className: classData.data.name})}</Text>
                            </View>
                            <View style={modalStyle.cardEdit}>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.homework.create.input.name.title")}</Text>
                                    <TextInput maxLength={50} style={modalStyle.cardEditFieldInput} placeholderTextColor={theme.disabled} placeholder={i18n.t("modal.homework.create.name.default")} value={homeworkName} onChangeText={text => setHomeworkName(text)}/>
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.homework.create.input.description.title")}</Text>
                                    <TextInput multiline={true} style={modalStyle.cardEditFieldTextArea} placeholderTextColor={theme.disabled} placeholder={i18n.t("modal.homework.create.description.default")} value={homeworkDescription} onChangeText={text => setHomeworkDescription(text)}/>
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.homework.create.subject.title")}</Text>
                                    <SubjectChoices selected={[subjectId]} choose={setSubjectId} classid={classId} />
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.homework.create.datetime.title")}</Text>
                                    <DateField value={date} onChange={setDate} />
                                </View>
                            </View>
                        </View>
                    </ScrollView>
                    <View style={modalStyle.bottomActions} onLayout={e => setBottomHeight(e.nativeEvent.layout.height + 40)}>
                        <BlurView>
                            <TouchableOpacity disabled={!canProceed || loading} onPress={()=>updateHomework({
                                action: "create",
                                title: homeworkName,
                                description: homeworkDescription,
                                date: date.toISOString().split("T")[0],
                                time: date.toISOString().split("T")[1],
                                classid: classId,
                                subjectid: subjectId,
                                setLoading,
                                create: homeworkData.create,
                                alert
                            })} style={[modalStyle.bottomActionButton, canProceed ? {} : {backgroundColor: theme.disabled}]}>
                                {loading 
                                    ? <ActivityIndicator size="small" color={theme.text} />
                                    : <Text style={[commonStyle.text, modalStyle.bottomActionButtonText]}>{i18n.t("modal.homework.create.confirm")}</Text>
                                }
                            </TouchableOpacity>
                        </BlurView>
                    </View>
                </KeyboardShift>
            }
        </>
    );
}

export default function HomeworkModal() {
    return <NewHomework />;
}
