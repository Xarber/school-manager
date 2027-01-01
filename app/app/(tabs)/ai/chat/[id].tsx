import { Href, router, useLocalSearchParams } from "expo-router";
import { Action, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import { Disclosure } from "@/components/OptionList";
import { openPlan } from "@/components/PersonalEditor";
import StudyEditor from "@/components/StudyEditor";
import { useUserData } from "@/data/UserDataContext";
import { useSearch } from "@/data/useSearch";
import { useLibraryResults } from "@/data/useLibraryResults";
import { reviewNotes } from "@/data/reviewNotes";
import type { Source } from "@/data/search";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("study." + key);

function original(source: Source, active: string) {
    if (source.personal) return () => openPlan({ id: source.id });
    if (active !== source.classid) return;
    const routes: Partial<Record<Source["kind"], Href>> = {
        exam: { pathname: "/registry/lessons/[id]", params: { id: source.id } },
        lesson: { pathname: "/registry/lessons/[id]", params: { id: source.id } },
        homework: { pathname: "/registry/homework", params: { id: source.id } },
        announcement: { pathname: "/registry/comunications/[id]", params: { id: source.id } },
        attendance: "/registry/attendance", grade: "/registry/grades",
        resource: { pathname: "/registry/resources/[id]", params: { id: active, resourceId: source.id } },
        class: { pathname: "/profile/class/[id]", params: { id: active } },
    };
    const href = routes[source.kind];
    return href ? () => router.push(href, { withAnchor: true }) : undefined;
}

function RecordPage({ id, active }: { id: string; active: string }) {
    const index = useSearch();
    const resourceId = id.startsWith("resource-") ? id.slice("resource-".length) : undefined;
    const library = useLibraryResults(index.rows, resourceId !== undefined, resourceId);
    const source = library.rows.find(item => item.key === id);
    if (index.loading || index.failed) {
        return <QueryStatus query={{ ...index, error: index.failed ? i18n.t("commonActions.unavailable") : undefined }} />;
    }
    if (library.loading || library.failed) {
        return <QueryStatus query={{ ...library, error: library.failed ? t("libraryFailed") : undefined }} />;
    }
    if (!source) return <Note alert>{t("missing")}</Note>;
    const open = original(source, active);
    const related = source.kind === "grade" ? reviewNotes(source, index.rows) : undefined;
    return (
        <>
            <Section title={source.title} icon="document-text-outline">
                <Note>{[t("kind." + source.kind), source.group, source.subject, source.date?.slice(0, 10)].filter(Boolean).join(" · ")}</Note>
                {!!source.captured && <Note>{i18n.t("study.cached", { date: new Date(source.captured).toLocaleString(i18n.locale) })}</Note>}
                {!!source.notes && <Note>{source.notes}</Note>}
                {open && <Action label={t("sourceRecord")} icon="open-outline" onPress={open} />}
            </Section>
            {source.kind !== "attendance" && (
                <Section>
                    <Disclosure keepDraft title={t("open")} icon="school-outline"
                        detail={related?.length ? t("classNotes") + " · " + related.length : undefined}>
                        <StudyEditor key={source.key} source={source} related={related} />
                    </Disclosure>
                </Section>
            )}
        </>
    );
}

export default function Study() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { data } = useUserData();
    const active: string = data.settings.activeClassId || "";
    return (
        <Page title={t("workspace")}>
            {id === "new" ? <StudyEditor source={{ classid: active, title: "", notes: "" }} />
                : <RecordPage key={id} id={id} active={active} />}
        </Page>
    );
}
