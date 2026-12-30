// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/Typography";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { activitiesOn } from "@/data/agenda";
import { newSubject, type SampleChange, type SampleClass, type SampleWork } from "@/data/sampleClass";
import { atTime, dayKey, timeKey } from "@/utils/schoolDates";
import DateField from "./DateField";
import { Choice, OptionLine } from "./OptionList";
import Reveal from "./Reveal";
import { Action, Field, Note, Row, Section } from "./SchoolControls";

type Props = { state: SampleClass; change: (event: SampleChange) => void };
type Editor = SampleWork["type"] | "subject";
const t = (key: string) => i18n.t("sampleClass." + key);
const add = (kind: Editor) => i18n.t("agenda." + ({
    subject: "addSubject", lesson: "addLesson", homework: "addHomework",
})[kind]);

function EditorForm({ state, change, kind, close }: Props & { kind: Editor; close: () => void }) {
    const [title, setTitle] = useState("");
    const [date, setDate] = useState(() => atTime(state.selected, "10:00") ?? state.selected);
    const [subject, setSubject] = useState(state.subjects[state.subjects.length - 1]._id);
    const duplicate = kind === "subject" && !!title.trim() && !newSubject(state, title);
    const save = () => {
        if (kind === "subject") change({ type: kind, name: title });
        else change({ type: kind, title, subject, date });
        close();
    };

    return (
        <Reveal style={{ gap: 12 }}>
            <Note strong>{add(kind)}</Note>
            {kind !== "subject" && (
                <Choice value={subject} title={i18n.t("commonActions.chooseSubject")} change={setSubject}
                    options={state.subjects.map(item => ({ title: item.name, value: item._id }))} />
            )}
            <Field label={kind === "subject" ? t("name") : i18n.t("commonActions.title")}
                value={title} onChangeText={setTitle} maxLength={kind === "subject" ? 64 : 160} />
            {duplicate && <Note alert>{t("duplicate")}</Note>}
            {kind !== "subject" && <DateField value={date} onChange={setDate} />}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={close} />
                <Action label={t("save")} primary disabled={!title.trim() || duplicate}
                    icon="checkmark" onPress={save} />
            </Row>
        </Reveal>
    );
}

export default function SampleAgenda({ state, change }: Props) {
    const theme = useTheme();
    const [editor, edit] = useState<Editor | "menu">();
    const items = activitiesOn(state.items, state.selected);
    const homework = items.filter(item => item.kind === "homework");
    const count = homework.filter(item => item.completed).length;
    const date = state.selected.toLocaleDateString(i18n.locale, { dateStyle: "full" });

    return (
        <Section title={date} icon="calendar-outline">
            {homework.length > 0 && (
                <View accessibilityLiveRegion="polite">
                    <Text style={{ color: theme.link, fontWeight: "600", fontSize: 15 }}>
                        {i18n.t("sampleClass.progress", { count, total: homework.length })}
                    </Text>
                </View>
            )}
            {!items.length && <Note>{t("empty")}</Note>}
            {items.map(item => {
                const details = [timeKey(item.date), item.subject, i18n.t("planner." + item.kind)].join(" · ");
                return item.kind === "homework" ? (
                    <OptionLine key={item.id} title={item.title} detail={details} checked={item.completed}
                        onPress={() => change({ type: "complete", id: item.id })} />
                ) : (
                    <View key={item.id} style={{ gap: 3 }}>
                        <Note strong>{item.title}</Note>
                        <Note>{details}</Note>
                    </View>
                );
            })}
            {dayKey(state.selected) !== dayKey(state.day) && (
                <Action plain label={t("firstDay")} icon="today-outline" onPress={() => change({ type: "day", date: state.day })} />
            )}
            {editor && editor !== "menu" ? (
                <EditorForm kind={editor} state={state} change={change} close={() => edit(undefined)} />
            ) : (
                <View>
                    <OptionLine title={t("add")} detail={state.subjects.map(subject => subject.name).join(" · ")}
                        icon="add-circle-outline" expanded={!!editor} onPress={() => edit(editor ? undefined : "menu")} />
                    {editor && <Reveal style={{ paddingStart: 10 }}>
                        <OptionLine title={add("subject")} icon="library-outline" onPress={() => edit("subject")} />
                        <OptionLine title={add("lesson")} icon="easel-outline" onPress={() => edit("lesson")} />
                        <OptionLine title={add("homework")} icon="book-outline" onPress={() => edit("homework")} />
                    </Reveal>}
                </View>
            )}
        </Section>
    );
}
