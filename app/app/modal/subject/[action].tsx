import { DeleteRecord } from "@/components/ClassTrash";
import { OptionsList } from "@/components/OptionList";
import { useState } from "react";
import Loading from "@/components/Loading";
import { router, useLocalSearchParams } from "expo-router";
import { Action, Field, Note, Page, Row, Section } from "@/components/SchoolControls";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";
import { ClassData, DataManager, SubjectData, UserInfo, useAppDataSync, useDBitem } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { memberLabel, parseScore } from "@/data/register";
import { refreshData } from "@/data/sync";
import { useUserData } from "@/data/UserDataContext";
import QueuedWork, { useCanQueue } from "@/components/QueuedWork";

type Subject = SubjectData & { _revision?: number };
type Props = { group: ClassData; self: string; initial?: Subject; save: (item: Subject) => Promise<unknown> };

function SubjectForm({ group, self, initial, save }: Props) {
    const { serverReachable } = useNetworkContext();
    const [name, setName] = useState(initial?.name ?? "");
    const [maximum, setMaximum] = useState(String(initial?.maxgrade ?? 100));
    const [selected, setSelected] = useState(() => initial ? recordIds(initial.teacher) : [self]);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const subject = useDBitem(DataManager.subjectData.db, DataManager.subjectData.default);
    const local = group._id === DataManager.classData.offline;
    const teachers = (group.teachers as (string | UserInfo)[]).filter((teacher): teacher is UserInfo => typeof teacher !== "string");
    const assigned = teachers.filter(teacher => selected.includes(teacher._id)).map(teacher => teacher._id);
    const maxgrade = parseScore(maximum);
    const valid = maxgrade !== null && maxgrade > 0 && maxgrade <= 10000;
    const canQueue = useCanQueue();
    const allowed = local || (!!assigned.length && (!!initial || serverReachable || canQueue));
    if (subject.queued) return <QueuedWork />;
    const choose = (id: string) => setSelected(current => current.includes(id)
        ? current.filter(teacher => teacher !== id) : [...current, id]);

    const submit = async () => {
        if (!valid || !name.trim() || !allowed || busy) return;
        setBusy(true);
        setFailed(false);
        try {
            const fields = { name: name.trim(), maxgrade, gradeType: initial?.gradeType ?? "points" as const,
                teacher: local ? [] : assigned };
            const result = initial ? await save({ ...initial, ...fields })
                : await subject.create({ ...fields, classid: group._id });
            if (!result) return setFailed(true);
            if (initial) refreshData(DataManager.subjectData.app + ":" + initial._id);
            if (router.canGoBack()) router.back();
            else router.replace("/registry");
        } catch {
            setFailed(true);
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <Section title={group.name || i18n.t("profile.class.offlineclass.name")} icon="book-outline">
                <Field label={i18n.t("modal.subject.create.input.name.title")} value={name} onChangeText={setName}
                    editable={!busy} maxLength={30} autoCapitalize="sentences" />
                <Field label={i18n.t("register.scale")} keyboardType="decimal-pad" maxLength={10}
                    value={maximum} editable={!busy} onChangeText={setMaximum} />
                <Row>
                    {[10, 20, 30, 100].map(value => (
                        <Action key={value} label={String(value)} selected={maxgrade === value}
                            onPress={() => setMaximum(String(value))} disabled={busy} />
                    ))}
                </Row>
                {!valid && <Note alert>{i18n.t("register.invalidScale")}</Note>}
            </Section>
            {!local && (
                <Section title={i18n.t("register.teachers")} icon="people-outline">
                    <Note>{i18n.t("register.teacherHelp")}</Note>
                    <OptionsList selected={assigned} change={choose} disabled={busy}
                        options={teachers.map(teacher => ({ value: teacher._id, title: memberLabel(teacher) }))} />
                </Section>
            )}
            {failed && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
            {!initial && !local && serverReachable === false &&
                <Note alert={!canQueue}>{i18n.t(canQueue ? "accountSync.queueHint" : "commonActions.unavailable")}</Note>}
            <Action label={i18n.t(initial ? "commonActions.save" : "modal.subject.create.confirm")} primary busy={busy}
                onPress={submit} disabled={!allowed || !name.trim() || !valid} icon="checkmark-outline" />
            {initial && <DeleteRecord classid={group._id} kind="subjects" name={initial.name} record={initial} disabled={busy} />}
        </>
    );
}

export default function SubjectModal() {
    const { action, classid, subjectid } = useLocalSearchParams<{ action: string; classid: string; subjectid?: string }>();
    const user = useUserData();
    const group = useAppDataSync(DataManager.classData.db, DataManager.classData.app + ":" + classid,
        DataManager.classData.default, { classid });
    const edit = action === "edit" && !!subjectid && recordIds(group.data.subjects).includes(subjectid);
    const subject = useAppDataSync(edit ? DataManager.subjectData.db : null,
        edit ? DataManager.subjectData.app + ":" + subjectid : null, DataManager.subjectData.default, { subjectid });
    const self = user.data.userInfo?._id;
    const allowed = classid === DataManager.classData.offline || recordIds(group.data.teachers).includes(self);
    const ready = group.data._id === classid && (action === "create" || (edit && subject.data._id === subjectid));
    const title = i18n.t(action === "create" ? "modal.subject.create.stack.title" : "register.editSubject");
    return (
        <Page title={title}>
            {group.loading || user.loading || (edit && subject.loading) ? <Loading /> : ready && allowed ? (
                <SubjectForm key={classid + subjectid} group={group.data} self={self}
                    initial={edit ? subject.data : undefined} save={subject.save} />
            ) : <Note alert>{i18n.t("commonActions.unavailable")}</Note>}
        </Page>
    );
}
