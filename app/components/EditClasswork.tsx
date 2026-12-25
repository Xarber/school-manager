import { useState } from "react";
import { randomUUID } from "expo-crypto";
import i18n from "@/constants/i18n";
import type { Activity } from "@/data/agenda";
import { DataManager, HomeworkData, LessonData } from "@/data/datamanager";
import { AssignmentChanges, editLocalAssignment, LocalAssignment } from "@/data/localClass";
import { refreshData } from "@/data/sync";
import { useRoster } from "@/data/useRegister";
import { ApiError } from "@/utils/useSchoolApi";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Action, Field, Note, Row } from "./SchoolControls";
import { OptionLine } from "./OptionList";
import { DeleteRecord } from "./ClassTrash";
import DateField from "./DateField";

type Props = { item: Activity; record: HomeworkData | LessonData };
const t = (key: string) => i18n.t("commonActions." + key);

function Form({ item, record, local, classid, close }: Props & { classid: string; local: boolean; close: () => void }) {
    const { request, run, error, busy } = useSchoolAction();
    const [original] = useState(record);
    const [title, setTitle] = useState(original.title);
    const [description, setDescription] = useState(original.description || "");
    const [date, setDate] = useState(item.date);
    const homework = "dueDate" in original;
    const store = homework ? DataManager.homeworkData : DataManager.lessonData;
    const current = local ? original.editedAt === record.editedAt : original._revision === record._revision;
    const changed = title.trim() !== original.title || description !== (original.description || "")
        || (!item.scheduled && date.getTime() !== item.date.getTime());
    const conflict = i18n.t("booking.assignmentChanged");

    const save = () => run(async () => {
        if (!current || !changed || !title.trim()) return;
        const instant = date.toISOString();
        const [day, time] = instant.split("T");
        // A campaign owns its dates and reservations. Editing the heading
        // must never move a student or change the selected audience.
        const patch: AssignmentChanges = {
            title: title.trim(), description,
            ...(homework ? { dueDate: instant } : item.scheduled ? {} : { date: day, time }),
        };
        if (local) {
            const target: LocalAssignment = {
                id: original._id, subjectid: item.subjectid, kind: homework ? "homework" : "lessons",
            };
            if (!await editLocalAssignment(DataManager, target, original.editedAt, patch)) {
                throw new ApiError(conflict, 409);
            }
        } else {
            const path = homework ? "classes/homework/update" : "classes/lessons/update";
            await request(path, { ...patch, _revision: original._revision, _mutation: randomUUID(),
                [homework ? "homeworkid" : "lessonid"]: original._id });
            refreshData(store.app + ":" + original._id);
        }
        close();
    }, cause => cause.status === 409 ? conflict : undefined);

    return (
        <>
            <Field label={t("title")} value={title} onChangeText={setTitle} maxLength={50} />
            <Field label={t("description")} value={description} onChangeText={setDescription} multiline maxLength={8000} />
            {!item.scheduled && <DateField value={date} onChange={setDate} />}
            {(!current || !!error) && <Note alert>{!current ? conflict : error}</Note>}
            <Row>
                <Action label={t("cancel")} onPress={close} disabled={busy} />
                <Action label={t("save")} onPress={save} primary busy={busy} disabled={!current || !changed || !title.trim()} />
            </Row>
            <DeleteRecord classid={classid} kind={homework ? "homework" : "lessons"} name={original.title}
                subjectid={item.subjectid} record={original} disabled={busy || !current} />
        </>
    );
}

export default function EditClasswork({ item, record }: Props) {
    const { teacher, local, classid } = useRoster();
    const [open, setOpen] = useState(false);
    if ((!local && !teacher) || item.personal || item.id !== record._id) return null;
    return open ? <Form classid={classid} item={item} record={record} local={local} close={() => setOpen(false)} />
        : <OptionLine icon="pencil-outline" title={t("edit")} onPress={() => setOpen(true)} />;
}
