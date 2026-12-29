// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { router } from "expo-router";
import { AssignmentForm, type AssignmentMode } from "@/components/AssignmentEditor";
import PersonalEditor from "@/components/PersonalEditor";
import { Action, Note, Page } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import { newEntry } from "@/data/personal";
import { usePersonal } from "@/data/PersonalContext";
import { destinations, draftDate, TaskDraft } from "@/data/searchActions";
import { useSearchDraft } from "@/data/SearchDraftContext";
import { useRoster } from "@/data/useRegister";

function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/ai");
}

function PersonalDraft({ task, classid }: { task: TaskDraft; classid: string }) {
    const { data: group } = useClassData();
    const personal = usePersonal();
    const [item] = useState(() => {
        if (task.kind === "lesson") return;
        const date = draftDate(task, group.schedule, new Date());
        return {
            ...newEntry(task.kind, classid, task.subjectid, date),
            title: task.title, description: task.description,
        };
    });
    if (personal.unavailable || !item) return <Note alert>{i18n.t("commonActions.unavailable")}</Note>;
    return <PersonalEditor initial={item} existing={false} close={close} headerCancel />;
}

export default function Review() {
    const { draft } = useSearchDraft();
    const [mode, setMode] = useState<AssignmentMode>();
    const roster = useRoster();
    const allowed = draft && roster.classid === draft.classid
        && destinations(draft.task.kind, roster.teacher, roster.local).includes(draft.destination);

    return (
        <Page title={i18n.t("searchActions.review")}>
            {!allowed || !draft ? (
                roster.loading ? <Note>{i18n.t("commonActions.loading")}</Note> : (
                    <>
                        <Note alert>{i18n.t("searchActions.expired")}</Note>
                        <Action label={i18n.t("commonActions.back")} onPress={close} />
                    </>
                )
            ) : draft.destination === "personal" ? (
                <PersonalDraft task={draft.task} classid={draft.classid} />
            ) : (
                <>
                    {!roster.local && <Note>{i18n.t("searchActions.recipients")}</Note>}
                    <AssignmentForm homework={draft.task.kind === "homework"} prefill={draft.task}
                        classid={draft.classid} subject={draft.task.subjectid}
                        mode={mode ?? (draft.task.kind === "exam" ? "exam" : "lesson")} setMode={setMode} />
                </>
            )}
        </Page>
    );
}
