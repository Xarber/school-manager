import { useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { Action, ConfirmAction, Field, Note, Row, Section } from "./SchoolControls";
import { formatMark } from "./Results";
import i18n from "@/constants/i18n";
import { Grade, gradeTypes, parseScore } from "@/data/register";
import { LessonData, HomeworkData, SubjectData } from "@/data/datamanager";
import { recordIds } from "@/data/linkedRecords";
import { useLessonData } from "@/data/LessonMapContext";
import { useHomeworkData } from "@/data/HomeworkMapContext";
import { useSchoolAction } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("register." + key);
type Props = {
    classid: string;
    userid: string;
    subject: SubjectData;
    grade?: Grade;
    cancel: () => void;
    saved: () => void;
};
type Work = { id: string; title: string; kind: "examid" | "homeworkid" };

function RelatedWork({ subject, userid, choose, selected }: {
    subject: SubjectData; userid: string; choose: (work?: Work) => void; selected?: Work;
}) {
    const { homework }: { homework: HomeworkData[] } = useHomeworkData();
    const lessons: (LessonData & { audience?: string[] })[] = useLessonData().lessons;
    const assignments = new Set(recordIds(subject.homework));
    const exams = new Set(recordIds(subject.lessons));
    const [expanded, setExpanded] = useState(false);
    const [search, setSearch] = useState("");
    const available: Work[] = [
        ...homework.filter(item => assignments.has(item._id))
            .map(item => ({ id: item._id, title: item.title, kind: "homeworkid" as const })),
        ...lessons.filter(item => item.isExam && exams.has(item._id) && (!item.audience?.length || item.audience.includes(userid)))
            .map(item => ({ id: item._id, title: item.title, kind: "examid" as const })),
    ];
    if (!available.length) return null;
    const matching = available.filter(item => item.title.toLowerCase().includes(search.trim().toLowerCase()));
    return (
        <>
            <Action label={selected?.title || t("link")} icon="link-outline" onPress={() => setExpanded(!expanded)} />
            {expanded && (
                <>
                    {available.length > 8 && (
                        <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
                    )}
                    <Row>
                        <Action label={t("unlinked")} selected={!selected} onPress={() => { choose(); setExpanded(false); }} />
                        {matching.map(work => (
                            <Action label={work.title} icon={work.kind === "examid" ? "school-outline" : "book-outline"}
                                key={work.id} selected={selected?.id === work.id} onPress={() => { choose(work); setExpanded(false); }} />
                        ))}
                    </Row>
                </>
            )}
        </>
    );
}

export default function GradeEditor({ classid, userid, subject, grade, cancel, saved }: Props) {
    const { run, request, busy, error } = useSchoolAction();
    const [title, setTitle] = useState(grade?.title ?? "");
    const [description, setDescription] = useState(grade?.description ?? "");
    const [value, setValue] = useState(grade ? String(grade.grade) : "");
    const [type, setType] = useState<Grade["type"]>(grade?.type ?? "written");
    const [work, setWork] = useState<Work>();
    const retry = useRef({ payload: "", id: "" });
    const maximum = grade?.maximum || subject.maxgrade;
    const score = parseScore(value);
    const valid = score !== null && score <= maximum;

    const save = () => run(async () => {
        if (!valid || !title.trim()) return;
        const fields = { classid, userid, subjectid: subject._id, grade: score, type,
            title: title.trim(), description: description.trim(), ...(work && { [work.kind]: work.id }) };
        if (grade) {
            await request("classes/grades/update", { ...fields, gradeid: grade._id, _revision: grade._revision });
        } else {
            const payload = JSON.stringify(fields);
            if (retry.current.payload !== payload) retry.current = { payload, id: randomUUID() };
            await request("classes/grades/add", { ...fields, _mutation: retry.current.id });
        }
        saved();
    }, cause => cause.status === 409 ? t("conflict") : undefined);
    const withdraw = () => run(async () => {
        if (!grade) return;
        await request("classes/grades/delete", { classid, gradeid: grade._id, _revision: grade._revision });
        saved();
    }, cause => cause.status === 409 ? t("conflict") : undefined);

    return (
        <Section title={t(grade ? "edit" : "new")} icon="create-outline">
            {!grade && <RelatedWork subject={subject} userid={userid} selected={work}
                choose={item => { setWork(item); if (item && !title) setTitle(item.title); }} />}
            <Field label={t("title")} value={title} onChangeText={setTitle} maxLength={50} editable={!busy} />
            <Row>
                {gradeTypes.map(key => <Action key={key} label={t(key)} selected={key === type}
                    onPress={() => setType(key)} disabled={busy} />)}
            </Row>
            <Field label={i18n.t("register.score", { max: formatMark(maximum) })} value={value}
                onChangeText={setValue} keyboardType="decimal-pad" maxLength={10} editable={!busy} />
            {!!value && !valid && <Note alert>{i18n.t("register.invalid", { max: formatMark(maximum) })}</Note>}
            <Field label={t("description")} multiline value={description} onChangeText={setDescription}
                maxLength={300} editable={!busy} />
            {!!error && <Note alert>{error}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} disabled={busy} onPress={cancel} />
                <ConfirmAction label={t("publish")} primary icon="checkmark-outline" prompt={t("publishPrompt")}
                    disabled={!title.trim() || !valid} busy={busy} onPress={save} />
            </Row>
            {grade && <ConfirmAction label={t("withdraw")} icon="trash-outline" danger prompt={t("withdrawPrompt")}
                onPress={withdraw} disabled={busy} />}
        </Section>
    );
}
