import { useDeferredValue, useState } from "react";
import { router } from "expo-router";
import { Action, Field, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import { Choice, Disclosure, OptionLine } from "@/components/OptionList";
import { ScreenSuggestion, TaskSuggestion } from "@/components/SearchActions";
import { useSubjectData } from "@/data/SubjectMapContext";
import { searchAction } from "@/data/searchActions";
import { nearbyTitles, searchIndex, Source } from "@/data/search";
import { studyPrompt, suggestedTerms } from "@/data/study";
import { useSearch } from "@/data/useSearch";
import { useLibraryResults } from "@/data/useLibraryResults";
import { useStudyModel } from "@/utils/useStudyModel";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("study." + key);
const label = (source: Source) => t("kind." + source.kind);
const icons = {
    announcement: "megaphone-outline", lesson: "book-outline", homework: "create-outline", exam: "school-outline",
    subject: "library-outline", class: "people-outline", attendance: "calendar-outline", grade: "ribbon-outline",
    resource: "folder-open-outline", session: "timer-outline", exercise: "pencil-outline", summary: "reader-outline",
    goal: "flag-outline",
} as const;

// Only send the record identifier through navigation. Each destination
// rechecks its owner's index instead of trusting a deep link with content.
function open(key: string) {
    router.push({ pathname: "/ai/chat/[id]", params: { id: key } });
}

function Results({ title, rows }: { title: string; rows: Source[] }) {
    const [limit, setLimit] = useState(20);
    return (
        <Section title={title} icon="search-outline">
            {rows.slice(0, limit).map(row => (
                <OptionLine key={row.key} title={row.title} icon={icons[row.kind]}
                    detail={[label(row), row.subject !== row.title && row.subject, row.group !== row.title && row.group,
                        row.date?.slice(0, 10)].filter(Boolean).join(" · ")}
                    onPress={() => open(row.key)} />
            ))}
            {rows.length > limit && <Action label={i18n.t("library.more")} onPress={() => setLimit(limit + 20)} />}
        </Section>
    );
}

function SearchContent() {
    const index = useSearch();
    const { subjects } = useSubjectData();
    const model = useStudyModel();
    const { locale } = useLanguage();
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState<Source["kind"] | "all">("all");
    const [alternatives, setAlternatives] = useState<string[]>();
    const phrase = useDeferredValue(query.trim());
    const library = useLibraryResults(index.rows, !!phrase);
    const kinds = [...new Set(library.rows.map(row => row.kind))];
    const current = filter !== "all" && kinds.includes(filter) ? filter : "all";
    const rows = current === "all" ? library.rows : library.rows.filter(row => row.kind === current);
    const matches = searchIndex(rows, phrase, label);
    const action = current === "all" && !index.loading && phrase === query.trim()
        ? searchAction(phrase, subjects, new Date()) : null;
    const empty = !!phrase && !action && !index.loading && !index.failed && !library.loading && !library.failed && !matches.length;
    const similar = empty ? nearbyTitles(rows, phrase) : [];
    const related = empty ? alternatives?.flatMap(term => searchIndex(rows, term, label)) || [] : [];
    const suggestions = [...new Map(related.map(item => [item.key, item])).values()];
    const clear = () => {
        model.cancel();
        setAlternatives(undefined);
    };
    const suggest = () => model.generate(studyPrompt(locale === "it" ? "it" : "en", "keywords", "guided", phrase, ""),
        result => setAlternatives(suggestedTerms(result)));

    return (
        <>
            <Section>
                <Field label={t("search")} value={query} placeholder={t("hint")} maxLength={120} returnKeyType="search"
                    autoCorrect={false} clearButtonMode="while-editing" onChangeText={value => { clear(); setQuery(value); }} />
                {phrase && kinds.length > 1 ? (
                    <Choice title={t("type")} icon="filter-outline" value={current}
                        options={[{ value: "all", title: t("all") }, ...kinds.map(value => ({ value, title: t("kind." + value) }))]}
                        change={value => { clear(); setFilter(value); }} />
                ) : null}
                <QueryStatus query={{ ...index, error: index.failed ? i18n.t("commonActions.unavailable") : undefined }} />
                <QueryStatus query={{ ...library, error: library.failed ? t("libraryFailed") : undefined }} />
                {!phrase && (
                    <Disclosure title={i18n.t("searchActions.examples")} icon="information-circle-outline">
                        <Note>{i18n.t("searchActions.hint")}</Note>
                        <Note>{t("local")}</Note>
                    </Disclosure>
                )}
                {empty && (
                    <>
                        <Note>{i18n.t("commonActions.noResults")}</Note>
                        {model.state === "ready" && !!rows.length && !alternatives && (
                            <Action label={t("synonyms")} icon="hardware-chip-outline" busy={model.busy} onPress={suggest}
                                disabled={query.trim() !== phrase} />
                        )}
                        {model.failed && <Note alert>{t("modelFailed")}</Note>}
                        {alternatives && !suggestions.length && <Note>{alternatives.join(" · ") || t("modelFailed")}</Note>}
                    </>
                )}
            </Section>
            {action && (
                <Section title={i18n.t("searchActions.heading")} icon="flash-outline">
                    {"task" in action ? <TaskSuggestion task={action.task} />
                        : "screen" in action ? <ScreenSuggestion screen={action.screen} />
                            : <Note alert>{i18n.t("searchActions.invalidDate")}</Note>}
                </Section>
            )}
            {!!matches.length && <Results title={t("results")} rows={matches} key={current + phrase} />}
            {!!suggestions.length && <Results title={t("matches")} rows={suggestions} />}
            {!!similar.length && <Results title={t("similar")} rows={similar} />}
            <Section>
                <OptionLine title={t("workspace")} icon="pencil-outline" onPress={() => open("new")} />
                <OptionLine title={t("progress")} icon="journal-outline" onPress={() => router.push("/ai/history")} />
            </Section>
        </>
    );
}

export default function Search() {
    return <Page title={i18n.t("root.tabs.ai.label")}><SearchContent /></Page>;
}
