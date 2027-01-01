import { useState } from "react";
import { Platform, View } from "react-native";
import { Text } from "@/components/Typography";
import { Action, ConfirmAction, Field, Note, Row, Section } from "./SchoolControls";
import { Choice, Disclosure, OptionLine } from "./OptionList";
import { TaskSuggestion } from "./SearchActions";
import { openPlan } from "./PersonalEditor";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useTheme } from "@/constants/useThemes";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import { usePersonal } from "@/data/PersonalContext";
import { deviceOnly, newEntry } from "@/data/personal";
import { highlights, Level, levels, studyPrompt, StudyTool, worksheet } from "@/data/study";
import { appendPassage, type ReviewNote } from "@/data/reviewNotes";
import { useStudyModel } from "@/utils/useStudyModel";

type Tool = Exclude<StudyTool, "keywords">;
type Source = { classid: string; subjectid?: string; title: string; notes: string };
type Result = { title: string; content: string; tool: Tool; generated: boolean; saved?: string };
type Engine = ReturnType<typeof useStudyModel>;
const t = (key: string) => i18n.t("study." + key);

export function ModelOptions({ model }: { model: Engine }) {
    const [checksum, setChecksum] = useState("");
    return (
        <Disclosure title={t("about")} icon="information-circle-outline">
            <Note>{t("privacy")}</Note>
            <Note>{t(model.state === "ready" ? "limit" : "unavailable")}</Note>
            {Platform.OS === "android" && model.state === "missing" && (
                <>
                    <Note>{t("android")}</Note>
                    <Field label="SHA-256" value={checksum} maxLength={64} autoCapitalize="none" autoCorrect={false}
                        onChangeText={setChecksum} editable={!model.busy} />
                    <Action label={t("import")} icon="document-attach-outline"
                        disabled={!/^[a-f0-9]{64}$/i.test(checksum)} busy={model.busy} onPress={() => model.install(checksum)} />
                </>
            )}
            {Platform.OS === "android" && model.state === "ready" && (
                <ConfirmAction label={t("remove")} prompt={t("removePrompt")} danger
                    icon="trash-outline" disabled={model.busy} onPress={model.remove} />
            )}
        </Disclosure>
    );
}

function SavedWorksheet({ result }: { result: Result }) {
    const theme = useTheme();
    const title = t(result.tool);
    const text = (
        <Text selectable testID="study-reading" style={{ color: theme.text, fontSize: 16, lineHeight: 23 }}>
            {result.content}
        </Text>
    );

    // Let ordinary exercises grow with the text. A disabled editor hid
    // the last questions on small screens and trapped scrolling on web.
    if (result.content.length > 1200 || result.content.split("\n", 30).length === 30) {
        return <Disclosure title={title} icon="reader-outline">{text}</Disclosure>;
    }

    return (
        <View style={{ gap: 8 }}>
            <Note strong>{title}</Note>
            {text}
        </View>
    );
}

export function WorksheetContent({ result, change, busy }: {
    result: Result; change?: (content: string) => void; busy?: boolean;
}) {
    const provenance = result.generated ? "generated" : result.tool === "exercise" ? "template" : "fromSource";
    return (
        <>
            <Note>{t(provenance)}</Note>
            {change ? (
                <Field label={t(result.tool)} value={result.content} multiline maxLength={20000}
                    editable={!busy} style={{ maxHeight: 420, minHeight: 180 }} onChangeText={change} />
            ) : <SavedWorksheet result={result} />}
        </>
    );
}

function StudyResult({ result, update, source, working, setWorking }: {
    result: Result; update: (next: Result) => void; source: Source;
    working?: string; setWorking: (value?: string) => void;
}) {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const store = usePersonal();
    const [error, setError] = useState("");
    const local = deviceOnly(account, { classid: source.classid, subjectid: source.subjectid || "" });

    const save = async () => {
        if (working || result.saved || !result.content.trim()) return;
        setWorking("save");
        setError("");
        try {
            const item = newEntry(result.tool === "exercise" ? "exercise" : "summary", source.classid, source.subjectid);
            await store.save({ ...item, title: result.title, description: result.content });
            update({ ...result, saved: item.id });
        } catch {
            setError(i18n.t("commonActions.saveFailed"));
        } finally {
            setWorking();
        }
    };
    const download = async () => {
        if (working) return;
        setWorking("pdf");
        setError("");
        try {
            const { printStudy } = await import("@/utils/printStudy");
            await printStudy(t(result.tool), result.title, result.content);
        } catch {
            setError(t("failed"));
        } finally {
            setWorking();
        }
    };
    return (
        <Section title={result.title} icon="reader-outline">
            <WorksheetContent result={result} busy={!!working}
                change={!result.saved ? content => update({ ...result, content }) : undefined} />
            {result.saved ? (
                <OptionLine title={t("saved")} icon="checkmark-circle-outline"
                    onPress={() => openPlan({ id: result.saved })} />
            ) : <Note>{i18n.t("planner." + (local ? "local" : user.syncOptions?.study === false ? "paused" : "private"))}</Note>}
            {!!error && <Note alert>{error}</Note>}
            <Row>
                {!result.saved && <Action label={t("save")} icon="bookmark-outline" primary busy={working === "save"}
                    disabled={!!working || !result.content.trim() || store.loading || store.unavailable} onPress={save} />}
                <Action label={t("download")} icon="download-outline" busy={working === "pdf"}
                    disabled={!!working || !result.content.trim()} onPress={download} />
            </Row>
            {result.tool === "exercise" && !working && !!result.content.trim() && (
                <Disclosure title={i18n.t("searchActions.worksheet")} icon="add-circle-outline">
                    <TaskSuggestion source={source.classid} task={{
                        kind: "homework", title: result.title, description: result.content,
                        subjectid: source.subjectid || "",
                    }} />
                </Disclosure>
            )}
        </Section>
    );
}

function ClassNotes({ related, notes, change, busy }: {
    related: ReviewNote[]; notes: string; change: (text: string) => void; busy: boolean;
}) {
    const count = related.filter(item => notes.includes(item.passage)).length;
    return (
        <Disclosure title={t("classNotes")} icon="library-outline"
            detail={count ? i18n.t("study.inNotes", { count }) : t("chooseNote")}>
            {related.map(item => {
                const included = notes.includes(item.passage);
                const next = appendPassage(notes, item);
                return (
                    <View key={item.key} style={{ gap: 6 }}>
                        <Note strong>{item.title}</Note>
                        <Note>{[t("kind." + item.kind), item.date?.slice(0, 10),
                            item.linked && t("linked")].filter(Boolean).join(" · ")}</Note>
                        <Note>{item.passage}</Note>
                        {included ? <Note strong>{t("included")}</Note> : next === notes ? (
                            <Note alert>{t("noteLimit")}</Note>
                        ) : (
                            <Action label={i18n.t("study.addNote", { title: item.title })} icon="add-circle-outline"
                                disabled={busy} onPress={() => change(next)} />
                        )}
                    </View>
                );
            })}
        </Disclosure>
    );
}

export default function StudyEditor({ source, related }: { source: Source; related?: ReviewNote[] }) {
    const { locale } = useLanguage();
    const language = locale === "it" ? "it" : "en";
    const [title, setTitle] = useState(source.title.slice(0, 120));
    const [notes, setNotes] = useState(() => {
        const draft = source.notes.slice(0, 20_000);
        // Only a teacher's explicit assessment link starts in the draft.
        // Text matches need a choice before becoming study material.
        return related?.[0]?.linked ? appendPassage(draft, related[0]) : draft;
    });
    const [level, setLevel] = useState<Level>("guided");
    const [tool, setTool] = useState<Tool>(notes.trim() ? "summary" : "exercise");
    const [useModel, setUseModel] = useState(false);
    const [result, setResult] = useState<Result>();
    const [working, setWorking] = useState<string>();
    const model = useStudyModel();
    const ready = model.state === "ready";
    const tools: Tool[] = ready && useModel ? ["summary", "exercise", "related"] : ["summary", "exercise"];
    const activity = tools.includes(tool) ? tool : "summary";
    const disabled = !!working || !title.trim() || (activity === "summary" && !notes.trim());

    const generate = () => {
        const name = title.trim();
        if (disabled || model.busy) return;
        if (ready && useModel) {
            void model.generate(studyPrompt(language, activity, level, name, notes),
                content => setResult({ title: name, content, tool: activity, generated: true }));
            return;
        }
        const content = activity === "exercise" ? worksheet(language, name, notes, level) : highlights(name, notes);
        setResult({ title: name, content, tool: activity, generated: false });
    };
    const action = { label: t("generate"), icon: "create-outline" as const, disabled, onPress: generate, primary: true };
    return (
        <>
            <Section icon="pencil-outline" title={t("start")}>
                <Field label={t("topic")} value={title} onChangeText={setTitle} editable={!model.busy} maxLength={120} />
                <Field label={t("source")} value={notes} placeholder={t("sourceHint")} multiline
                    style={{ maxHeight: 250 }} editable={!model.busy} maxLength={20000} onChangeText={setNotes} />
                {!!related?.length && <ClassNotes related={related} notes={notes} change={setNotes} busy={model.busy} />}
                {ready && <OptionLine title={t("engine")} icon="hardware-chip-outline" checked={useModel}
                    disabled={model.busy} onPress={() => setUseModel(!useModel)} />}
                <Choice value={activity} title={t("tool")} icon="book-outline" disabled={model.busy} change={setTool}
                    options={tools.map(value => ({ value, title: t(value) }))} />
                {activity === "exercise" && <Choice value={level} title={t("level")} icon="bar-chart-outline"
                    disabled={model.busy} change={setLevel} options={levels.map(value => ({ value, title: t(value) }))} />}
                <ModelOptions model={model} />
                {model.failed && <Note alert>{t("modelFailed")}</Note>}
                {model.busy ? (
                    <Action label={i18n.t("commonActions.cancel")} onPress={model.cancel} icon="stop-circle-outline" />
                ) : result && !result.saved ? (
                    <ConfirmAction {...action} prompt={t("replace")} />
                ) : <Action {...action} />}
            </Section>
            {result && <StudyResult result={result} update={setResult} source={source}
                working={model.busy ? "generate" : working} setWorking={setWorking} />}
        </>
    );
}
