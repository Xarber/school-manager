import Loading from "@/components/Loading";
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { DeleteRecord, DeletedItems } from "@/components/ClassTrash";
import ClassDirectory, { useClassDirectory } from "@/components/ClassDirectory";
import { Disclosure, OptionLine } from "@/components/OptionList";
import { Action, Field, Note, Page, Section } from "@/components/SchoolControls";
import PriorityRoster from "@/components/PriorityRoster";
import { useAccountData } from "@/data/AccountDataContext";
import { ClassData, DataManager, useAppDataSync, UserInfo } from "@/data/datamanager";
import { localClassId } from "@/data/localClass";
import { normalizeText } from "@/data/agenda";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import { Member, memberLabel } from "@/data/register";
import { useUserData } from "@/data/UserDataContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("profile.class." + key);
const named = (users: ClassData["teachers"]): Member[] =>
    users.filter((user): user is UserInfo => typeof user === "object" && !!user?._id);

function AllClasses() {
    const directory = useClassDirectory();
    return (
        <Page title={t("stack.title")} refresh={directory}>
            <ClassDirectory directory={directory} full />
        </Page>
    );
}

function People({ title, members }: { title: string; members: Member[] }) {
    const [search, setSearch] = useState("");
    const matches = members.filter(member => normalizeText(memberLabel(member)).includes(normalizeText(search)));
    return (
        <Disclosure title={title} icon="people-outline" detail={String(members.length)}>
            {members.length > 8 && (
                <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
            )}
            {matches.map(member => <Note key={member._id}>{memberLabel(member)}</Note>)}
            {!matches.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
        </Disclosure>
    );
}

type Access = { group: ClassData; local: boolean; teacher: boolean };

function Subjects({ group, local, teacher }: Access) {
    const { serverReachable } = useNetworkContext();
    const [search, setSearch] = useState("");
    const ids = recordIds(group.subjects);
    const subjects = useLinkedRecords(DataManager.subjectData, "subjectid", ids);
    const teachers = named(group.teachers);
    const matches = subjects.records.filter(item => normalizeText(item.name).includes(normalizeText(search)));
    const edit = (subjectid?: string) => router.push({
        pathname: "/modal/subject/[action]",
        params: { action: subjectid ? "edit" : "create", classid: group._id, ...(subjectid && { subjectid }) },
    });
    return (
        <Section title={t("subjects.header.title")} icon="book-outline">
            {subjects.loaders}
            {teacher && <Action label={i18n.t("agenda.addSubject")} primary icon="add-circle-outline"
                disabled={!local && !serverReachable} onPress={() => edit()} />}
            {ids.length > 7 && <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />}
            {matches.map(subject => {
                const assigned = recordIds(subject.teacher);
                const names = !local && teachers.filter(person => assigned.includes(person._id)).map(memberLabel).join(", ");
                const detail = names || i18n.t("register.scale") + " · " + subject.maxgrade;
                return teacher ? (
                    <OptionLine key={subject._id} title={subject.name} detail={detail}
                        onPress={() => edit(subject._id)} icon="book-outline" />
                ) : (
                    <View key={subject._id} style={{ gap: 4 }}>
                        <Note strong>{subject.name}</Note>
                        <Note>{detail}</Note>
                    </View>
                );
            })}
            {subjects.loading ? <Loading /> : subjects.missing.length > 0 ? (
                <OptionLine icon="refresh-outline" title={i18n.t("components.unloaded.subject.title")}
                    detail={i18n.t("commonActions.retry")} onPress={subjects.reload} />
            ) : !matches.length && <Note>{search ? i18n.t("commonActions.noResults") : t("noSubjects")}</Note>}
        </Section>
    );
}

function Details({ group, local, teacher }: Access) {
    const user = useUserData();
    const network = useNetworkContext();
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const id = group._id;
    const active = id === user.data.settings?.activeClassId;
    const count = recordIds(group.subjects).length;
    const students = named(group.students);
    const activate = async () => {
        if (busy) return;
        setBusy(true);
        const saved = await user.save({ ...user.data, settings: { ...user.data.settings, activeClassId: id } });
        setFailed(!saved);
        setBusy(false);
    };
    return (
        <>
            <Section title={local ? t("offlineclass.name") : group.name} icon={local ? "phone-portrait-outline" : "school-outline"}>
                {local ? <Note>{t("offlineclass.description")}</Note> : !!group.notes?.length && (
                    <Disclosure title={i18n.t("commonActions.description")} icon="information-circle-outline">
                        <Note>{group.notes.join("\n")}</Note>
                    </Disclosure>
                )}
                {active ? <Note strong>{t("active.title")}</Note> : (
                    <Action label={t("active.set.title")} icon="checkmark-circle-outline" primary busy={busy} onPress={activate} />
                )}
                {failed && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
                <OptionLine title={t("subjects.header.title")} icon="book-outline"
                    detail={count === 1 ? t("singleSubject") : i18n.t("profile.class.subjectCount", { count })}
                    onPress={() => router.push({ pathname: "/profile/class/[id]", params: { id, page: "subjects" } })} />
                {active && <OptionLine icon="time-outline" title={i18n.t("registry.class.schedule.title")}
                    onPress={() => router.push("/registry/schedule", { withAnchor: true })} />}
                {!active && <Note>{t("switchFirst")}</Note>}
            </Section>
            {!local && (
                <Section title={t("people")} icon="people-outline">
                    {teacher && <OptionLine icon="person-add-outline" title={t("invite.text")} disabled={!network.serverReachable}
                        onPress={() => router.push({ pathname: "/modal/invitation/[action]",
                            params: { action: "create", for: "class", targetid: id, name: group.name } })} />}
                    <People title={t("users.teachers.title")} members={named(group.teachers)} />
                    <People title={t("users.students.title")} members={students} />
                    {teacher && <PriorityRoster key={id} classid={id} students={students} />}
                </Section>
            )}
            <Section>
                {teacher && <DeletedItems classid={id} />}
                {!local && (!teacher || group.teachers.length > 1) && (
                    <DeleteRecord classid={id} kind="classes" name={group.name} record={group} leave />
                )}
                {teacher && <DeleteRecord classid={id} kind="classes" name={group.name} record={group} />}
            </Section>
        </>
    );
}

function ClassPage({ id, subjects }: { id: string; subjects: boolean }) {
    const user = useUserData();
    const account = useAccountData();
    const source = useAppDataSync(DataManager.classData.db, DataManager.classData.app + ":" + id,
        DataManager.classData.default, { classid: id });
    const [refreshing, setRefreshing] = useState(false);
    const reload = async () => {
        setRefreshing(true);
        try {
            await Promise.all([source.load(true), user.load(true)]);
        } finally {
            setRefreshing(false);
        }
    };
    const group: ClassData = source.data;
    const local = id === localClassId;
    const teacher = local || !!account.data.xcenter && recordIds(group.teachers).includes(user.data.userInfo?._id);
    const Screen = subjects ? Subjects : Details;
    return (
        <Page title={t(subjects ? "subjects.header.title" : "stack.stacktitle")} refresh={{ refreshing, reload }}>
            {source.loading || user.loading ? <Loading /> : group._id !== id ? (
                <>
                    <Note alert>{t("unavailable")}</Note>
                    <Action icon="refresh-outline" label={i18n.t("commonActions.retry")} onPress={reload} />
                </>
            ) : <Screen group={group} local={local} teacher={teacher} />}
        </Page>
    );
}

export default function ClassTab() {
    const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
    return id === "all" ? <AllClasses /> : <ClassPage key={id} id={id} subjects={page === "subjects"} />;
}
