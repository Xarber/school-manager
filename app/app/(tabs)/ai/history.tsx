import { router, useLocalSearchParams } from "expo-router";
import { Action, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import { Disclosure, OptionLine, useOptionPage } from "@/components/OptionList";
import { openPlan } from "@/components/PersonalEditor";
import { useOwnRegister, useRoster } from "@/data/useRegister";
import { usePersonal } from "@/data/PersonalContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { reviewTopics, studyProgress } from "@/data/study";
import { savedFirst } from "@/data/personal";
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

function Journal({ saved }: { saved?: string }) {
    const { entries, loading, stale, unavailable, refresh } = usePersonal();
    const { student } = useRoster();
    const journal = entries.filter(item => item.category === "study" && !item.removed)
        .sort((a, b) => b.date.localeCompare(a.date));
    const progress = studyProgress(journal);
    const page = useOptionPage(savedFirst(journal, saved), item => item.title + " " + item.description, 5);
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
                    {page.field}
                    {!journal.length && <Note>{t("none")}</Note>}
                    {!!journal.length && !page.rows.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
                    {page.rows.map(item => (
                        <OptionLine key={item.id} title={item.title}
                            detail={[t("kind." + item.kind), new Date(item.date).toLocaleDateString(),
                                item.progress !== undefined && item.progress + "%",
                                item.pending && i18n.t(item.pending === "review" ? "planner.review" : "planner.pending")]
                                .filter(Boolean).join(" · ")}
                            icon={item.completed ? "checkmark-circle-outline" : item.kind === "session" ? "time-outline" : "reader-outline"}
                            onPress={() => openPlan({ id: item.id })} />
                    ))}
                    {page.more}
                </Section>
            )}
        </>
    );
}

export default function History() {
    const { saved } = useLocalSearchParams<{ saved?: string }>();
    return <Page key={saved} title={t("progress")}><Journal saved={saved} /></Page>;
}
