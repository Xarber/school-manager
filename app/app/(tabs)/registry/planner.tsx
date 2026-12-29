import { Fragment, useState } from "react";
import { Href, router, useLocalSearchParams } from "expo-router";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import { Disclosure, OptionLine, useOptionPage } from "@/components/OptionList";
import PersonalEditor, { openPlan } from "@/components/PersonalEditor";
import { Draft, newEntry, plannerKinds, savedFirst, studyKinds } from "@/data/personal";
import { usePersonal } from "@/data/PersonalContext";
import { useUserData } from "@/data/UserDataContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { onDay } from "@/utils/schoolDates";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("planner." + key);

type Params = { id?: string; add?: Draft["kind"]; day?: string; subjectid?: string; from?: string; saved?: string };

function PlanDetails({ params, item }: { params: Params; item?: Draft }) {
    const { data } = useUserData();
    const [initial] = useState(() => {
        if (item) return item;
        const time = new Date();
        time.setMinutes(0, 0, 0);
        time.setHours(time.getHours() + 1);
        const date = params.day && onDay(time, params.day);
        return newEntry(params.add || "homework", data.settings.activeClassId || "", params.subjectid, date || time);
    });
    const close = () => {
        if (router.canGoBack()) router.back();
        else router.replace("/registry/planner" as Href);
    };
    const showSaved = () => {
        const pathname = initial.category === "study" ? "/ai/history" : "/registry/planner";
        router.replace({ pathname, params: { saved: initial.id } });
    };
    return <PersonalEditor initial={initial} existing={!!item} close={close}
        onSave={!item && params.from === "shortcut" ? showSaved : undefined} />;
}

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

function PlannerContent() {
    const params = useLocalSearchParams<Params>();
    const store = usePersonal();
    const user = useUserData();
    const item = store.entries.find(entry => entry.id === params.id);
    if (store.loading || user.loading) return <Note>{i18n.t("commonActions.loading")}</Note>;
    if (store.unavailable) return <Note alert>{t("unavailable")}</Note>;
    if (params.id && !item) return <Note>{t("missing")}</Note>;
    if (item || params.add && [...plannerKinds, ...studyKinds].includes(params.add)) {
        return <PlanDetails key={params.id || params.add} params={params} item={item} />;
    }
    return <Plans key={params.saved} saved={params.saved} />;
}

export default function Planner() {
    return <Page title={t("title")}><PlannerContent /></Page>;
}
