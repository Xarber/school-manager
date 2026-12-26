import { useState } from "react";
import { router } from "expo-router";
import { Action, Field, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import { Disclosure, OptionLine } from "@/components/OptionList";
import { openPlan } from "@/components/PersonalEditor";
import { useOwnRegister, useRoster } from "@/data/useRegister";
import { usePersonal } from "@/data/PersonalContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { reviewTopics, studyProgress } from "@/data/study";
import { normalizeText } from "@/data/agenda";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("study." + key);

function Review() {
    const grades = useOwnRegister("grades");
    const { subjectMap } = useSubjectData();
    const topics = reviewTopics(grades.rows);
    return (
        <Section>
            <Disclosure title={t("review")} icon="bar-chart-outline">
                <Note>{t("reviewHint")}</Note>
                <QueryStatus query={grades} />
                {grades.cached && grades.captured && (
                    <Note>{i18n.t("study.cached", { date: new Date(grades.captured).toLocaleString() })}</Note>
                )}
                {!grades.loading && !grades.error && !topics.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
                {topics.map(topic => (
                    <OptionLine key={topic._id} title={topic.title} icon="ribbon-outline"
                        detail={[subjectMap[topic.subject]?.name, (100 * topic.average).toFixed(1) + "%",
                            i18n.t("study.marks", { count: topic.count })].filter(Boolean).join(" · ")}
                        onPress={() => router.push({ pathname: "/ai/chat/[id]", params: { id: "grade-" + topic._id } })} />
                ))}
            </Disclosure>
        </Section>
    );
}

function Journal() {
    const { entries, loading, stale, unavailable, refresh } = usePersonal();
    const { student } = useRoster();
    const [query, setQuery] = useState("");
    const [limit, setLimit] = useState(20);
    const saved = entries.filter(item => item.category === "study" && !item.removed);
    const progress = studyProgress(saved);
    const results = saved.filter(item => normalizeText(item.title + " " + item.description).includes(normalizeText(query)))
        .sort((a, b) => b.date.localeCompare(a.date));
    return (
        <>
            <Section title={t("sessions")} icon="timer-outline">
                <QueryStatus query={{ loading, error: unavailable ? i18n.t("planner.unavailable") : undefined, reload: refresh }} />
                {stale && <Note>{i18n.t("planner.stale")}</Note>}
                {!loading && !unavailable && (
                    <>
                        <Note>{i18n.t("study.completed", { done: progress.completed, total: progress.total })}</Note>
                        {progress.minutes !== null && <Note>{i18n.t("study.time", { minutes: progress.minutes })}</Note>}
                        <Action label={t("new")} primary icon="add-outline" onPress={() => openPlan({ add: "session" })} />
                    </>
                )}
            </Section>
            {student && <Review />}
            {!loading && !unavailable && (
                <Section title={t("library")} icon="bookmarks-outline">
                    {saved.length > 5 && <Field label={i18n.t("commonActions.search")} value={query} onChangeText={setQuery} />}
                    {!saved.length && <Note>{t("none")}</Note>}
                    {!!saved.length && !results.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
                    {results.slice(0, limit).map(item => (
                        <OptionLine key={item.id} title={item.title}
                            detail={[t("kind." + item.kind), new Date(item.date).toLocaleDateString(),
                                item.progress !== undefined && item.progress + "%",
                                item.pending && i18n.t(item.pending === "review" ? "planner.review" : "planner.pending")]
                                .filter(Boolean).join(" · ")}
                            icon={item.completed ? "checkmark-circle-outline" : item.kind === "session" ? "time-outline" : "reader-outline"}
                            onPress={() => openPlan({ id: item.id })} />
                    ))}
                    {results.length > limit && <Action label={i18n.t("library.more")} onPress={() => setLimit(limit + 20)} />}
                </Section>
            )}
        </>
    );
}

export default function History() {
    return <Page title={t("progress")}><Journal /></Page>;
}
