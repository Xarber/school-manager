import { router } from "expo-router";
import { useOwnRegister, useRoster } from "@/data/useRegister";
import { useSubjectData } from "@/data/SubjectMapContext";
import i18n from "@/constants/i18n";
import { Action, Note, Section } from "./SchoolControls";
import { formatMark } from "./Results";
import UserGrades from "./gradesComponent";

export function CachedReport({ captured }: { captured?: number }) {
    return <Note>{i18n.t("register.cached", { date: captured ? new Date(captured).toLocaleString(i18n.locale) : "" })}</Note>;
}

export default function GradeSummary() {
    const roster = useRoster();
    const query = useOwnRegister("grades");
    const { subjectMap } = useSubjectData();
    const open = () => router.push("/registry/grades", { withAnchor: true });
    if (roster.teacher) return (
        <Section title={i18n.t("register.team")} icon="school-outline">
            <Action label={i18n.t("register.new")} icon="create-outline" onPress={open} />
            <Action label={i18n.t("register.attendance")} icon="people-outline"
                onPress={() => router.push("/registry/attendance" as import("expo-router").Href, { withAnchor: true })} />
        </Section>
    );
    if (!roster.student) return null;
    return (
        <>
            {query.cached && <CachedReport captured={query.captured} />}
            <UserGrades items={query.rows.map(row => ({
                title: [subjectMap[row.subject]?.name, row.title].filter(Boolean).join(" · "),
                grade: formatMark(row.grade) + (row.maximum ? "/" + formatMark(row.maximum) : ""),
            }))} maxItems={3} noItemsText={query.error || i18n.t(query.loading ? "commonActions.loading" : "register.noGrades")}
                expand={open} />
        </>
    );
}
