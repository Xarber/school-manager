import { useState } from "react";
import { router } from "expo-router";
import { Action, ConfirmAction, Field, Note, Row, Section } from "./SchoolControls";
import DateField from "./DateField";
import SubjectChoices from "./SubjectChoices";
import { usePersonal } from "@/data/PersonalContext";
import { deviceOnly, Draft, plannerKinds, studyKinds } from "@/data/personal";
import { useClassData } from "@/data/ClassContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { parseScore } from "@/data/register";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("planner." + key);
type Props = { initial: Draft; existing: boolean; close: () => void };

export default function PersonalEditor({ initial, existing, close }: Props) {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { data: group } = useClassData();
    const { save, entries } = usePersonal();
    const [item, setItem] = useState(initial);
    const [target, setTarget] = useState(String(initial.target ?? ""));
    const [minutes, setMinutes] = useState(String(initial.minutes ?? ""));
    const [progress, setProgress] = useState(String(initial.progress ?? ""));
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const session = item.kind === "session";
    const goal = item.kind === "goal";
    const currentClass = item.classid === group._id;
    const validLength = !session || !minutes.trim() || (/^\d+$/.test(minutes) && Number(minutes) <= 1440);
    const validProgress = !session || !progress.trim() || (parseScore(progress) ?? Infinity) <= 100;
    const validGoal = !goal || (parseScore(target) ?? Infinity) <= 10000;
    const allowed = !!item.title.trim() && validLength && validProgress && validGoal;
    const current = entries.find(entry => entry.id === initial.id);
    // Keep an edit opened before a remote refresh from replacing the new
    // version. A receipt for an identical pending draft is safe to adopt.
    const changed = existing && (!current || (current._revision !== initial._revision &&
        (!initial.pending || current.title !== initial.title || current.description !== initial.description
            || current.date !== initial.date || current.completed !== initial.completed)));
    const write = async (removed: boolean) => {
        if (busy || changed || (!removed && !allowed)) return;
        setBusy(true);
        setFailed(false);
        try {
            await save({
                ...item, _revision: current?._revision ?? item._revision,
                title: removed ? initial.title : item.title.trim(), removed,
                target: goal && target.trim() ? parseScore(target) ?? undefined : undefined,
                minutes: session && minutes.trim() ? Number(minutes) : undefined,
                progress: session && progress.trim() ? parseScore(progress) ?? undefined : undefined,
            });
            close();
        } catch { setFailed(true); }
        finally { setBusy(false); }
    };

    return (
        <>
            <Section title={t(item.kind)} icon="lock-closed-outline">
                <Note>{t(deviceOnly(account, item) ? "local" : user.syncOptions?.[item.category] === false ? "paused" : "private")}</Note>
                {!existing && (
                    <Row>
                        {(item.category === "planner" ? plannerKinds : studyKinds).map(kind => (
                            <Action label={t(kind)} key={kind} selected={kind === item.kind}
                                onPress={() => setItem({ ...item, kind } as Draft)} disabled={busy} />
                        ))}
                    </Row>
                )}
                <Field label={t("name")} maxLength={120} value={item.title} editable={!busy}
                    onChangeText={title => setItem({ ...item, title })} />
                <Field label={t("notes")} multiline maxLength={20000} value={item.description} editable={!busy}
                    style={{ maxHeight: 340 }} onChangeText={description => setItem({ ...item, description })} />
                <DateField label={t(item.kind === "homework" ? "due" : "when")} value={new Date(item.date)}
                    onChange={date => setItem({ ...item, date: date.toISOString() })} />
                {goal && <Field label={t("target")} keyboardType="decimal-pad" maxLength={10} value={target} onChangeText={setTarget} />}
                {session && (
                    <>
                        <Field label={t("minutes")} keyboardType="number-pad" maxLength={4} value={minutes} onChangeText={setMinutes} />
                        <Field label={t("progress")} keyboardType="decimal-pad" maxLength={5} value={progress} onChangeText={setProgress} />
                    </>
                )}
                {(!validGoal || !validLength || !validProgress) && <Note alert>{t("range")}</Note>}
                <Action label={t(item.completed ? "completed" : "done")} selected={item.completed}
                    icon={item.completed ? "checkmark-circle" : "ellipse-outline"} disabled={busy}
                    onPress={() => setItem({ ...item, completed: !item.completed })} />
            </Section>
            {currentClass && !!item.classid && (
                <Section title={group.name || i18n.t("profile.class.offlineclass.name")} icon="book-outline">
                    <Action label={t("general")} selected={!item.subjectid} onPress={() => setItem({ ...item, subjectid: "" })} />
                    <SubjectChoices selected={item.subjectid ? [item.subjectid] : []}
                        choose={subjectid => setItem({ ...item, subjectid })} />
                </Section>
            )}
            {changed && <Note alert>{t("changed")}</Note>}
            {failed && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} disabled={busy} onPress={close} />
                <Action primary label={i18n.t("commonActions.save")} icon="checkmark-outline"
                    disabled={!allowed || changed} busy={busy} onPress={() => write(false)} />
                {existing && <ConfirmAction label={i18n.t("commonActions.remove")} danger prompt={t("removePrompt")}
                    disabled={busy || changed} onPress={() => write(true)} icon="trash-outline" />}
            </Row>
        </>
    );
}

export function openPlan(params: { id?: string; add?: Draft["kind"]; day?: string; subjectid?: string } = {}) {
    router.push({ pathname: "/registry/planner", params }, { withAnchor: true });
}
