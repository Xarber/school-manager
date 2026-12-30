// SPDX-License-Identifier: AGPL-3.0-only
import Loading from "./Loading";
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { DeleteRecord, DeletedItems } from "./ClassTrash";
import { Disclosure, OptionLine, useOptionPage } from "./OptionList";
import { Action, Note, Page, Section } from "./SchoolControls";
import PriorityRoster from "./PriorityRoster";
import { useAccountData } from "@/data/AccountDataContext";
import { useCanQueue } from "./QueuedWork";
import { ClassData, DataManager, useAppDataSync } from "@/data/datamanager";
import { localClassId } from "@/data/localClass";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import { Member, memberLabel, rosterMembers } from "@/data/register";
import { useUserData } from "@/data/UserDataContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("profile.class." + key);

function Profiles({ members, subjects }: { members: Member[]; subjects?: ClassData["subjects"] }) {
    // The teacher list is a disclosure. Resolve its subjects only while
    // it is open and reuse the records for everyone sharing a subject.
    const courses = useLinkedRecords(DataManager.subjectData, "subjectid", recordIds(subjects));
    const page = useOptionPage(members, memberLabel);
    const teaching = new Map<string, string[]>();
    for (const course of courses.records) {
        for (const teacher of recordIds(course.teacher)) {
            const names = teaching.get(teacher) || [];
            names.push(course.name);
            teaching.set(teacher, names);
        }
    }
    return (
        <>
            {courses.loaders}
            {page.field}
            {page.rows.map(person => {
                const subjects = teaching.get(person._id);
                const name = [person.name, person.surname].filter(Boolean).join(" ");
                return (
                    <View key={person._id} style={{ gap: 4 }}>
                        <Note strong>{name || memberLabel(person)}</Note>
                        {!!name && !!person.username && <Note>@{person.username}</Note>}
                        {!!subjects && <Note>{subjects.join(" · ")}</Note>}
                    </View>
                );
            })}
            {!page.rows.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
            {page.more}
            {courses.loading ? <Loading /> : !!courses.missing.length && (
                <OptionLine icon="refresh-outline" title={i18n.t("components.unloaded.subject.title")}
                    detail={i18n.t("commonActions.retry")} onPress={courses.reload} />
            )}
        </>
    );
}

function People({ title, members, subjects }: { title: string; members: Member[]; subjects?: ClassData["subjects"] }) {
    return (
        <Disclosure title={title} icon="people-outline" detail={String(members.length)}>
            <Profiles members={members} subjects={subjects} />
        </Disclosure>
    );
}

type Access = { group: ClassData; local: boolean; teacher: boolean };

function Subjects({ group, local, teacher }: Access) {
    const { serverReachable } = useNetworkContext();
    const canQueue = useCanQueue();
    const ids = recordIds(group.subjects);
    const subjects = useLinkedRecords(DataManager.subjectData, "subjectid", ids);
    const teachers = new Map(rosterMembers(group.teachers).map(person => [person._id, memberLabel(person)]));
    const page = useOptionPage(subjects.records, item => item.name);
    const edit = (subjectid?: string) => router.push({
        pathname: "/modal/subject/[action]",
        params: { action: subjectid ? "edit" : "create", classid: group._id, ...(subjectid && { subjectid }) },
    });
    return (
        <Section title={local ? undefined : group.name} icon="school-outline">
            {subjects.loaders}
            {teacher && <Action label={i18n.t("agenda.addSubject")} primary icon="add-circle-outline"
                disabled={!local && !serverReachable && !canQueue} onPress={() => edit()} />}
            {teacher && !local && !serverReachable && !canQueue && <Note>{i18n.t("commonActions.unavailable")}</Note>}
            {page.field}
            {page.rows.map(subject => {
                const names = !local && recordIds(subject.teacher).map(id => teachers.get(id)).filter(Boolean).join(", ");
                const detail = names || i18n.t("register.scale") + " · " + subject.maxgrade;
                return teacher ? (
                    <DeleteRecord key={subject._id} classid={group._id} kind="subjects" name={subject.name} record={subject}>
                        <OptionLine title={subject.name} detail={detail} onPress={() => edit(subject._id)} icon="book-outline" />
                    </DeleteRecord>
                ) : (
                    <View key={subject._id} style={{ gap: 4 }}>
                        <Note strong>{subject.name}</Note>
                        <Note>{detail}</Note>
                    </View>
                );
            })}
            {page.more}
            {subjects.loading ? <Loading /> : subjects.missing.length > 0 ? (
                <OptionLine icon="refresh-outline" title={i18n.t("components.unloaded.subject.title")}
                    detail={i18n.t("commonActions.retry")} onPress={subjects.reload} />
            ) : !page.rows.length && <Note>{page.filtering ? i18n.t("commonActions.noResults") : t("noSubjects")}</Note>}
            {teacher && <DeletedItems classid={group._id} revision={JSON.stringify(ids)} />}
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
    const students = rosterMembers(group.students);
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
                    <OptionLine icon="chatbubbles-outline" title={t("chat")}
                        onPress={() => router.push({ pathname: "/profile/chat", params: { classId: id } })} />
                    <People title={t("users.teachers.title")} members={rosterMembers(group.teachers)} subjects={group.subjects} />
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

export default function ClassPage({ id, subjects }: { id: string; subjects: boolean }) {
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
