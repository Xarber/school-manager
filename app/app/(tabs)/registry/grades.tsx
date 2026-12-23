import { useState } from "react";
import { View } from "react-native";
import { OptionLine } from "@/components/OptionList";
import { Action, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import GradeGoal from "@/components/GradeGoal";
import GradeEditor from "@/components/GradeEditor";
import { CachedReport } from "@/components/GradeSummary";
import { ResultLine } from "@/components/Results";
import SubjectChoices from "@/components/SubjectChoices";
import { Grade, Member, memberLabel } from "@/data/register";
import type { SubjectData } from "@/data/datamanager";
import { useSubjectData } from "@/data/SubjectMapContext";
import { useOwnRegister, useRoster } from "@/data/useRegister";
import { useSchoolQuery } from "@/utils/useSchoolQuery";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("register." + key);

function StudentList({ students, select }: { students: Member[]; select: (id: string) => void }) {
    const [search, setSearch] = useState("");
    const matching = students.filter(person => memberLabel(person).toLowerCase().includes(search.trim().toLowerCase()));
    return (
        <Section title={t("chooseStudent")} icon="people-outline">
            {students.length > 8 && <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />}
            {!matching.length && <Note>{students.length ? i18n.t("commonActions.noResults") : t("noStudents")}</Note>}
            {matching.map(person => <OptionLine key={person._id} title={memberLabel(person)}
                icon="person-outline" onPress={() => select(person._id)} />)}
        </Section>
    );
}

function Grades({ classid, teacher, students }: { classid: string; teacher: boolean; students: Member[] }) {
    const [selection, setSelection] = useState("");
    const [filter, setFilter] = useState("");
    const [editing, setEditing] = useState<Grade | "new">();
    const { subjectMap }: { subjectMap: Record<string, SubjectData> } = useSubjectData();
    const student = students.find(person => person._id === selection);
    const own = useOwnRegister("grades");
    const other = useSchoolQuery<{ data: Grade[] }>("classes/grades/get",
        { classid, userid: selection }, teacher && !!student);
    const rows = teacher ? other.data?.data ?? [] : own.rows;
    const query = teacher ? other : own;
    const subject = subjectMap[filter];
    const visible = filter ? rows.filter(item => item.subject === filter) : rows;

    if (teacher && !student) return <StudentList students={students} select={setSelection} />;
    if (teacher && student && editing && subject) return (
        <>
            <Note strong>{memberLabel(student)} · {subject.name}</Note>
            <GradeEditor classid={classid} userid={student._id} grade={editing === "new" ? undefined : editing}
                subject={subject} cancel={() => setEditing(undefined)}
                saved={() => { setEditing(undefined); other.reload(); }} />
        </>
    );
    return (
        <>
            <Section title={student ? memberLabel(student) : t("grades")} icon="ribbon-outline">
                <Row>
                    {teacher && <Action label={t("chooseStudent")} icon="people-outline" onPress={() => setSelection("")} />}
                    <Action label={i18n.t("commonActions.refresh")} disabled={query.loading} icon="refresh-outline"
                        onPress={query.reload} />
                    {!!filter && <Action label={t("all")} icon="close-circle-outline" onPress={() => setFilter("")} />}
                </Row>
                <SubjectChoices selected={filter ? [filter] : []} choose={setFilter} classid={teacher ? classid : undefined} />
                <QueryStatus query={query} />
                {own.cached && <CachedReport captured={own.captured} />}
                {teacher && (subject ? (
                    <Action label={t("new")} primary disabled={!!query.error || query.loading}
                        icon="add-circle-outline" onPress={() => setEditing("new")} />
                ) : <Note>{t("chooseSubject")}</Note>)}
            </Section>
            {!teacher && subject && !query.error && !query.loading && (
                <GradeGoal key={filter} grades={visible} maximum={subject.maxgrade} />
            )}
            {!teacher && !filter && <Note>{t("chooseGoal")}</Note>}
            {!query.loading && !query.error && !visible.length && <Note>{t("noGrades")}</Note>}
            {visible.map(grade => (
                <Section key={grade._id} title={subjectMap[grade.subject]?.name} icon="book-outline">
                    <ResultLine result={grade} />
                    {!!grade.description && <Note>{grade.description}</Note>}
                    {teacher && !!subjectMap[grade.subject] && (
                        <View style={{ alignSelf: "flex-start" }}>
                            <Action icon="create-outline" label={t("edit")} onPress={() => {
                                setFilter(grade.subject);
                                setEditing(grade);
                            }} />
                        </View>
                    )}
                </Section>
            ))}
        </>
    );
}

export default function GradesTab() {
    const roster = useRoster();
    return (
        <Page title={t("grades")}>
            {roster.teacher || roster.student ? <Grades key={roster.classid + roster.self} {...roster} />
                : <Note>{roster.loading ? i18n.t("commonActions.loading") : t("managed")}</Note>}
        </Page>
    );
}
