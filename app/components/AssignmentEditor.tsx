import { useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import QueuedWork, { useCanQueue } from "./QueuedWork";
import { useClassData } from "@/data/ClassContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { assignmentText, draftDate, TaskDraft } from "@/data/searchActions";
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
export type AssignmentMode = "lesson" | "exam" | "scheduled";
type Audience = "everyone" | "priorityOnly" | "selected";

export function AssignmentForm({ homework, classid, subject, mode, setMode, prefill }: {
    homework: boolean; classid: string; subject?: string; prefill?: TaskDraft;
    mode: AssignmentMode; setMode: (mode: AssignmentMode) => void;
}) {
    const { teacher, local, students, name } = useRoster();
    const { data: group } = useClassData();
    const { subjects }: { subjects: SubjectData[] } = useSubjectData();
    const network = useNetworkContext();
    const store = homework ? DataManager.homeworkData : DataManager.lessonData;
    const record = useDBitem(store.db, store.default);
    const [text] = useState(() => prefill && assignmentText(prefill));
    const [title, setTitle] = useState(text?.title || "");
    const [description, setDescription] = useState(text?.description || "");
    const [chosen, setChosen] = useState(subject || "");
    const [fallback] = useState(() => {
        const date = new Date();
        date.setSeconds(0, 0);
        return date;
    });
    const [manualDate, setManualDate] = useState<Date>();
    const [period, setPeriod] = useState("");
    const [recipient, setRecipient] = useState<Audience>("everyone");
    const [selected, setSelected] = useState<string[]>([]);
    const [campaign, setCampaign] = useState<Campaign | null>(() => defaultCampaign(new Date()));
    const submitting = useRef(false);
    const current = subjects.find(item => item._id === chosen) || (subjects.length === 1 ? subjects[0] : undefined);
    const subjectid = current?._id || "";
    const slots = useSlotSelection(subjectid, mode === "scheduled");
    // A day from Search can follow the chosen subject. Once the author
    // picks a time or edits the date, their choice wins.
    const customDate = manualDate || (!period && prefill?.when
        ? draftDate({ ...prefill, subjectid }, group.schedule, fallback) : undefined);
    const suggested = slots.options.includes(period) ? period : slots.options[0];
    const date = customDate || (suggested ? new Date(suggested) : fallback);
    const scheduled = mode === "scheduled";
    const priorityOnly = recipient === "priorityOnly";
    const showPriority = !local && (scheduled || priorityOnly);
    const priority = usePriorityRoster(classid, showPriority);
    const requiresPriority = priorityOnly && !priority.query.data?.students.length;
    const connected = local || network.serverReachable === true;
    const canQueue = useCanQueue() && !scheduled && recipient === "everyone";
    const validWindow = !scheduled || !slots.dates.length || validCampaign(campaign, slots.dates);
    const valid = (connected || canQueue) && (teacher || local) && title.trim() && subjectid && description.length <= 8000
        && (!showPriority || (!requiresPriority && !priority.changed && !priority.busy && !priority.query.loading))
        && (recipient !== "selected" || selected.length > 0) && validWindow && (!scheduled || slots.valid);
    const prefix = homework ? "modal.homework.create." : "modal.lesson.create.";

    if (record.queued) return <QueuedWork />;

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
            if (scheduled) router.replace({ pathname: "/registry/lessons/[id]", params: { id } }, { withAnchor: true });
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
                        change={id => { setChosen(id); setPeriod(""); }} icon="library-outline" />
                ) : <SubjectChoices selected={[]} choose={setChosen} classid={classid} />}
                {!homework && (
                    <Choice<AssignmentMode> title={t("type")} icon="school-outline" value={mode} change={setMode}
                        options={(local ? ["lesson", "exam"] as const : ["lesson", "exam", "scheduled"] as const)
                            .map(value => ({ value, title: t(value) }))} />
                )}
                {!scheduled && !!slots.options.length && (
                    <Choice title={t("chooseTime")} icon="calendar-outline"
                        value={customDate ? "manual" : suggested}
                        options={[
                            ...slots.periods,
                            { value: "manual", title: t("custom") },
                        ]}
                        change={value => {
                            if (value === "manual") setManualDate(date);
                            else { setPeriod(value); setManualDate(undefined); }
                        }} />
                )}
                {!scheduled && (customDate || !slots.options.length) && (
                    <DateField label={slots.options.length ? undefined : i18n.t(prefix + "datetime.title")}
                        value={date} onChange={setManualDate} />
                )}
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
            {!connected && <Note alert={!canQueue}>{i18n.t(canQueue ? "accountSync.queueHint" : "commonActions.unavailable")}</Note>}
            {!!record.error && <Note alert>{priorityOnly ? t("checkPriority") : i18n.t("commonActions.saveFailed")}</Note>}
            <Action label={i18n.t(prefix + "confirm")} primary icon="checkmark-outline"
                onPress={submit} disabled={!valid} busy={record.loading} />
        </>
    );
}

export default function AssignmentEditor({ homework = false }: { homework?: boolean }) {
    const { classid, subjectid, mode } = useLocalSearchParams<{ classid: string; subjectid?: string; mode?: string }>();
    const roster = useRoster();
    const [selected, setSelected] = useState<AssignmentMode>();
    const choice = selected ?? mode;
    const activity = !homework && (choice === "exam" || choice === "scheduled" && roster.teacher) ? choice : "lesson";
    const title = homework ? "modal.homework.create.stack.title"
        : activity === "lesson" ? "modal.lesson.create.stack.title" : "agenda.addExam";
    return (
        <Page title={i18n.t(title)}>
            {roster.loading && !roster.classid ? <Note>{i18n.t("commonActions.loading")}</Note>
                : classid && classid === roster.classid && (roster.teacher || roster.local)
                    ? <AssignmentForm key={classid} homework={homework} classid={classid} subject={subjectid}
                        mode={activity} setMode={setSelected} />
                    : <Note alert>{i18n.t("commonActions.chooseClass")}</Note>}
        </Page>
    );
}
