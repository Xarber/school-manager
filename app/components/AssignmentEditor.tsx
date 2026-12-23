import { useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { useRoster } from "@/data/useRegister";
import { DataManager, SubjectData, useDBitem } from "@/data/datamanager";
import { Campaign } from "@/data/examSeats";
import { defaultCampaign, validCampaign } from "@/data/examSlots";
import { Action, Field, Note, Page, Section } from "./SchoolControls";
import { Choice, Disclosure } from "./OptionList";
import { BookingWindow, SlotSelection, useSlotSelection } from "./ExamOptions";
import { PriorityOptions, StudentChoices, usePriorityRoster } from "./PriorityRoster";
import DateField from "./DateField";
import SubjectChoices from "./SubjectChoices";

const t = (key: string) => i18n.t("booking." + key);
type Mode = "lesson" | "exam" | "scheduled";
type Audience = "everyone" | "priorityOnly" | "selected";

function Editor({ homework, classid, subject, initial }: {
    homework: boolean; classid: string; subject?: string; initial: Mode;
}) {
    const { teacher, local, students, name } = useRoster();
    const { subjects }: { subjects: SubjectData[] } = useSubjectData();
    const network = useNetworkContext();
    const store = homework ? DataManager.homeworkData : DataManager.lessonData;
    const record = useDBitem(store.db, store.default);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [chosen, setChosen] = useState(subject || "");
    const [date, setDate] = useState(() => new Date());
    const [mode, setMode] = useState<Mode>(initial);
    const [recipient, setRecipient] = useState<Audience>("everyone");
    const [selected, setSelected] = useState<string[]>([]);
    const [campaign, setCampaign] = useState<Campaign | null>(() => defaultCampaign(new Date()));
    const submitting = useRef(false);
    const current = subjects.find(item => item._id === chosen) || (subjects.length === 1 ? subjects[0] : undefined);
    const subjectid = current?._id || "";
    const slots = useSlotSelection(subjectid);
    const scheduled = mode === "scheduled";
    const priorityOnly = recipient === "priorityOnly";
    const showPriority = !local && (scheduled || priorityOnly);
    const priority = usePriorityRoster(classid, showPriority);
    const requiresPriority = priorityOnly && !priority.query.data?.students.length;
    const connected = local || network.serverReachable === true;
    const validWindow = !scheduled || !slots.dates.length || validCampaign(campaign, slots.dates);
    const valid = connected && (teacher || local) && title.trim() && subjectid
        && (!showPriority || (!requiresPriority && !priority.changed && !priority.busy && !priority.query.loading))
        && (recipient !== "selected" || selected.length > 0) && validWindow && (!scheduled || slots.valid);
    const prefix = homework ? "modal.homework.create." : "modal.lesson.create.";

    const submit = async () => {
        if (!valid || submitting.current) return;
        submitting.current = true;
        try {
            const instant = scheduled ? slots.dates[0].day : date.toISOString();
            const [day, time] = instant.split("T");
            const id = await record.create({
                classid, subjectid, title: title.trim(), description,
                ...(!local && { priorityOnly, audience: recipient === "selected" ? selected : [] }),
                ...(homework ? { dueDate: instant } : {
                    date: day, time, isExam: mode !== "lesson", isScheduled: scheduled,
                    ...(scheduled && { booking: { dates: slots.dates, campaign, lock: false, exclude: [] } }),
                }),
            });
            if (typeof id !== "string" || !id) return;
            if (scheduled) router.replace({ pathname: "/registry/lessons/[id]", params: { id } });
            else if (router.canGoBack()) router.back();
            else router.replace("/registry");
        } finally {
            submitting.current = false;
        }
    };

    return (
        <>
            <Section title={name || i18n.t("profile.class.offlineclass.name")} icon="book-outline">
                <Field label={i18n.t("commonActions.title")} value={title} onChangeText={setTitle} maxLength={50} />
                {subjects.length ? (
                    <Choice title={i18n.t("commonActions.chooseSubject")} value={subjectid}
                        options={subjects.map(item => ({ title: item.name, value: item._id }))}
                        change={setChosen} icon="library-outline" />
                ) : <SubjectChoices selected={[]} choose={setChosen} classid={classid} />}
                {!homework && (
                    <Choice<Mode> title={t("type")} icon="school-outline" value={mode} change={setMode}
                        options={(local ? ["lesson", "exam"] as const : ["lesson", "exam", "scheduled"] as const)
                            .map(value => ({ value, title: t(value) }))} />
                )}
                {!scheduled && <DateField label={i18n.t(prefix + "datetime.title")} value={date} onChange={setDate} />}
                <Field label={i18n.t("commonActions.description")} multiline maxLength={8000}
                    value={description} onChangeText={setDescription} />
                {!local && (
                    <>
                        <Choice<Audience> title={t("audience")} value={recipient} change={setRecipient} icon="people-outline"
                            options={(["everyone", "priorityOnly", "selected"] as const).map(value => ({ value, title: t(value) }))} />
                        {recipient === "selected" && <StudentChoices students={students} value={selected} change={setSelected} />}
                        {priorityOnly && <Note>{t("exclusiveHint")}</Note>}
                        {showPriority && <PriorityOptions students={students} list={priority} />}
                        {requiresPriority && !priority.query.loading && !priority.changed && <Note alert>
                            {priority.query.error || t("chooseFirst")}
                        </Note>}
                    </>
                )}
            </Section>
            {scheduled && subjectid !== "" && (
                <Section title={i18n.t("examSchedule.title")} icon="calendar-outline">
                    <SlotSelection value={slots} />
                    <Disclosure title={t("window")} icon="time-outline"
                        detail={t(!campaign ? "immediate" : priorityOnly ? "exclusiveHint" : "earlyHint")}>
                        <BookingWindow value={campaign} change={setCampaign} exclusive={priorityOnly} />
                    </Disclosure>
                    {!validWindow && <Note alert>{t("badWindow")}</Note>}
                </Section>
            )}
            {!connected && <Note alert>{i18n.t("commonActions.unavailable")}</Note>}
            {!!record.error && <Note alert>{priorityOnly ? t("checkPriority") : i18n.t("commonActions.saveFailed")}</Note>}
            <Action label={i18n.t(prefix + "confirm")} primary icon="checkmark-outline"
                onPress={submit} disabled={!valid} busy={record.loading} />
        </>
    );
}

export default function AssignmentEditor({ homework = false }: { homework?: boolean }) {
    const { classid, subjectid, mode } = useLocalSearchParams<{ classid: string; subjectid?: string; mode?: string }>();
    const roster = useRoster();
    const initial = !homework && (mode === "exam" || mode === "scheduled" && roster.teacher) ? mode : "lesson";
    return (
        <Page title={i18n.t(homework ? "modal.homework.create.stack.title" : "modal.lesson.create.stack.title")}>
            {roster.loading && !roster.classid ? <Note>{i18n.t("commonActions.loading")}</Note>
                : classid && classid === roster.classid && (roster.teacher || roster.local)
                    ? <Editor key={classid} homework={homework} classid={classid} subject={subjectid} initial={initial} />
                    : <Note alert>{i18n.t("commonActions.chooseClass")}</Note>}
        </Page>
    );
}
