import { Fragment, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import { Disclosure, OptionLine, useOptionPage } from "@/components/OptionList";
import { openPlan } from "@/components/PersonalEditor";
import PlanDetails from "@/components/PlanDetails";
import { plannerKinds, savedFirst } from "@/data/personal";
import { usePersonal } from "@/data/PersonalContext";
import { useUserData } from "@/data/UserDataContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("planner." + key);

function Plans({ saved }: { saved?: string }) {
    const { entries, stale, refresh } = usePersonal();
    const { data: user } = useUserData();
    const { subjectMap } = useSubjectData();
    const [allClasses, setAllClasses] = useState(false);
    const [showDone, setShowDone] = useState(() => !!saved && entries.some(item =>
        item.id === saved && item.category === "planner" && item.completed));
    const group = user.settings.activeClassId;
    const filtered = entries.filter(entry => entry.category === "planner"
        && (allClasses || !entry.classid || entry.classid === group)
        && (showDone || !entry.completed));
    const page = useOptionPage(savedFirst(filtered, saved), entry =>
        [entry.title, entry.description, subjectMap[entry.subjectid]?.name].join(" "), 0);
    const filters = [showDone && t("showDone"), allClasses && t("allClasses")].filter(Boolean).join(" · ");
    return (
        <>
            <Section title={t("create")} icon="add-circle-outline">
                <Row>
                    {plannerKinds.map(kind => (
                        <Action key={kind} label={t(kind)} primary={kind === "homework"} onPress={() => openPlan({ add: kind })} />
                    ))}
                </Row>
            </Section>
            <Section>
                {page.field}
                <Disclosure title={i18n.t("agenda.filters")} detail={filters} icon="options-outline">
                    <OptionLine title={t("showDone")} checked={showDone} onPress={() => setShowDone(!showDone)} />
                    <OptionLine title={t("allClasses")} checked={allClasses} onPress={() => setAllClasses(!allClasses)} />
                    <OptionLine title={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />
                </Disclosure>
                {stale && <Note>{t("stale")}</Note>}
                {!page.rows.length && <Note>{t("empty")}</Note>}
                {page.rows.map(entry => (
                    <Fragment key={entry.id}>
                        <OptionLine title={entry.title}
                            icon={entry.completed ? "checkmark-circle" : entry.kind === "goal" ? "flag-outline"
                                : entry.kind === "exam" ? "school-outline" : "book-outline"}
                            detail={[entry.completed && t("completed"), t(entry.kind), subjectMap[entry.subjectid]?.name,
                                entry.target !== undefined && t("target") + " " + entry.target,
                                new Date(entry.date).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" })]
                                .filter(Boolean).join(" · ")}
                            onPress={() => openPlan({ id: entry.id })} />
                        {entry.pending && <Note alert={entry.pending === "review"}>
                            {t(entry.pending === "review" ? "review" : "pending")}
                        </Note>}
                    </Fragment>
                ))}
                {page.more}
            </Section>
        </>
    );
}

export default function Planner() {
    const { saved, add, id } = useLocalSearchParams<{ saved?: string; add?: string; id?: string }>();
    // A second launcher action can reuse this route. Start a new form at
    // its title, but preserve list position during ordinary sheet edits.
    const page = id ? "edit-" + id : add ? "add-" + add : saved;
    return (
        <Page key={page} title={t("title")}>
            <PlanDetails>
                <Plans saved={saved} />
            </PlanDetails>
        </Page>
    );
}
