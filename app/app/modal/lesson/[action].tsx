import SubjectChoices from "@/components/SubjectChoices";
import DateField from "@/components/DateField";
import { useTheme } from '@/constants/useThemes';
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { AlertProps, useAlert } from '@/components/alert/AlertContext';
import { KeyboardShift } from '@/components/keyboardShift';
import i18n from '@/constants/i18n';
import { useNetworkContext } from '@/constants/NetworkContext';
import createStyling from '@/constants/styling';
import { useClassData } from '@/data/ClassContext';
import { DataManager, useDBitem } from '@/data/datamanager';
import { useUserData } from '@/data/UserDataContext';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Switch } from 'react-native-paper';

interface updateLessonProps {
    action: string;
    classid: string;
    subjectid: string;
    title: string;
    description: string;
    date: string;
    time: string;
    room?: string;
    isExam: boolean;
    isScheduled: boolean;
    audience: string[];
    setLoading: (loading: boolean) => void;
    create: (data: object) => Promise<any>;
    alert: {
        show: (props: AlertProps) => void;
        hide: () => void;
    }
}

async function updateLesson({action, classid, isScheduled, audience, subjectid, title, description, date, time, isExam, setLoading, create, alert}: updateLessonProps) {
    setLoading(true);
    switch (action) {
        case "create":
            create({
                classid,
                subjectid,
                title,
                description,
                isScheduled,
                audience,
                date,
                time,
                isExam
            }).then(data => {
                if (!data || typeof data !== "string") throw new Error(i18n.t("components.saveFailed"));
                alert.show({title: i18n.t("modal.lesson.create.success.title"), message: i18n.t("modal.lesson.create.success.description"), actions: [
                    {
                        title: i18n.t("modal.lesson.create.success.confirm"),
                        onPress: () => {
                            alert.hide();
                            router.back();
                        }
                    }
                ]});
                setLoading(false);
            }).catch(err => {
                alert.show({title: i18n.t("modal.lesson.create.error.title"), message: err instanceof Error ? err.message : String(err)});
                setLoading(false);
            })
            break;
        default:
            setLoading(false);
            return {error: "Invalid action"};
    }
}

function NewLesson() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const [lessonName, setLessonName] = useState("");
    const [subjectId, setSubjectId] = useState("");
    const [date, setDate] = useState(new Date());
    const [isScheduled, setIsScheduled] = useState(false);
    const [isExam, setIsExam] = useState(false);
    const [limitedAudience, setLimitedAudience] = useState(false);
    const [audience, setAudience] = useState<string[]>([]);
    const [lessonDescription, setLessonDescription] = useState("");
    const params = useLocalSearchParams();
    const classId = params.classid as string;
    const network = useNetworkContext();

    const [bottomHeight, setBottomHeight] = useState(0);

    const userData = useUserData();
    const [loading, setLoading] = useState(false);

    const canProceed = (classId === DataManager.classData.offline || network.serverReachable === true) && (lessonName.trim().length > 0) && (subjectId.length > 0) && (!isExam || !limitedAudience || audience.length > 0);

    const classData = useClassData();


    const lessonData = useDBitem(DataManager.lessonData.db, DataManager.lessonData.default);

    const alert = useAlert();

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("modal.lesson.create.stack.title")}} />
            {
                classData.loading ? <ActivityIndicator size="small" color={theme.text} /> : 
                <KeyboardShift>
                    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingBottom: bottomHeight}}>
                        <View style={[commonStyle.dashboardSection, modalStyle.container, {flex: 1}]}>
                            <View style={modalStyle.cardDetails}>
                                <Text style={commonStyle.headerText}>{lessonName || i18n.t("modal.lesson.create.name.default")}</Text>
                                <Text style={commonStyle.text}>{lessonDescription || i18n.t("modal.lesson.create.description.default")}</Text>
                                <Text style={commonStyle.text}>{i18n.t("modal.lesson.create.datetime.description", {date: date.toLocaleDateString(), time: date.toLocaleTimeString()})}</Text>
                                {
                                    userData.loading ? 
                                    <ActivityIndicator size="small" color={theme.text} /> :
                                    <Text style={commonStyle.text}>{i18n.t("modal.lesson.create.teacher.text", { teacher: userData.data.name })}</Text>
                                }
                                <Text style={[commonStyle.text, {display: "none"}]}>{i18n.t("modal.lesson.create.createdon.text", {createdOn: new Date().toDateString()})}</Text>
                                <Text style={[commonStyle.text, {display: "none"}]}>{i18n.t("modal.lesson.create.merge.text", {lessonName: lessonName || i18n.t("modal.lesson.create.name.default"), className: classData.data.name})}</Text>
                            </View>
                            <View style={modalStyle.cardEdit}>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.input.name.title")}</Text>
                                    <TextInput maxLength={50} style={modalStyle.cardEditFieldInput} placeholderTextColor={theme.disabled} placeholder={i18n.t("modal.lesson.create.name.default")} value={lessonName} onChangeText={text => setLessonName(text)}/>
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.input.description.title")}</Text>
                                    <TextInput multiline={true} style={modalStyle.cardEditFieldTextArea} placeholderTextColor={theme.disabled} placeholder={i18n.t("modal.lesson.create.description.default")} value={lessonDescription} onChangeText={text => setLessonDescription(text)}/>
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.subject.title")}</Text>
                                    <SubjectChoices selected={[subjectId]} choose={setSubjectId} classid={classId} />
                                </View>
                                <View style={modalStyle.cardEditField}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.datetime.title")}</Text>
                                    <DateField value={date} onChange={setDate} />
                                </View>
                                <View style={[modalStyle.cardEditField, {flexDirection: "row", justifyContent: "space-between"}]}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.isexam.title")}</Text>
                                    <Switch value={isExam} onValueChange={value => setIsExam(value)}/>
                                </View>
                                <View style={[modalStyle.cardEditField, {flexDirection: "row", justifyContent: "space-between", display: isExam && classId !== DataManager.classData.offline ? "flex" : "none"}]}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.create.isscheduled.title")}</Text>
                                    <Switch value={isScheduled} onValueChange={value => setIsScheduled(value)}/>
                                </View>
                                {isExam && classId !== DataManager.classData.offline && (
                                    <View style={modalStyle.cardEditField}>
                                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                                            <Text style={modalStyle.cardEditFieldText}>{i18n.t("modal.lesson.audience.label")}</Text>
                                            <Switch accessibilityLabel={i18n.t("modal.lesson.audience.label")} value={limitedAudience} onValueChange={setLimitedAudience} />
                                        </View>
                                        {limitedAudience && (classData.data.students ?? []).map((student: { _id: string; name: string; surname: string }) => {
                                            if (!student._id) return null;
                                            const selected = audience.includes(student._id);
                                            return (
                                                <Pressable key={student._id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
                                                    onPress={() => setAudience(current => selected
                                                        ? current.filter(id => id !== student._id)
                                                        : [...current, student._id])}
                                                    style={[commonStyle.dashboardSectionItem, { alignItems: "center" }]}>
                                                    <Ionicons name={selected ? "checkbox-outline" : "square-outline"} size={22} color={theme.text} />
                                                    <Text style={commonStyle.text}>{student.name} {student.surname}</Text>
                                                </Pressable>
                                            );
                                        })}
                                    </View>
                                )}
                            </View>
                        </View>
                    </ScrollView>
                    <View style={modalStyle.bottomActions}>
                        <BlurView onLayout={e => setBottomHeight(e.nativeEvent.layout.height + 40)}>
                            <TouchableOpacity disabled={!canProceed || loading} onPress={()=>updateLesson({
                                action: "create",
                                title: lessonName,
                                description: lessonDescription,
                                date: date.toISOString().split("T")[0],
                                time: date.toISOString().split("T")[1],
                                isExam: isExam,
                                classid: classId,
                                subjectid: subjectId,
                                isScheduled: isScheduled && isExam,
                                audience: isExam && limitedAudience ? audience : [],
                                setLoading,
                                create: lessonData.create,
                                alert
                            })} style={[modalStyle.bottomActionButton, canProceed ? {} : {backgroundColor: theme.disabled}]}>
                                {loading 
                                    ? <ActivityIndicator size="small" color={theme.text} />
                                    : <Text style={[commonStyle.text, modalStyle.bottomActionButtonText]}>{i18n.t("modal.lesson.create.confirm")}</Text>
                                }
                            </TouchableOpacity>
                        </BlurView>
                    </View>
                </KeyboardShift>
            }
        </>
    );
}

export default function LessonModal() {
    return <NewLesson />;
}
