import { useState } from "react";
import { Href, router, useLocalSearchParams } from "expo-router";
import { Action, Field, Note, Page, Row, Section } from "@/components/SchoolControls";
import PersonalEditor, { openPlan } from "@/components/PersonalEditor";
import { Draft, newEntry, plannerKinds, studyKinds } from "@/data/personal";
import { usePersonal } from "@/data/PersonalContext";
import { useUserData } from "@/data/UserDataContext";
import { useSubjectData } from "@/data/SubjectMapContext";
import { normalizeText } from "@/data/agenda";
import { onDay } from "@/utils/schoolDates";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("planner." + key);

type Params = { id?: string; add?: Draft["kind"]; day?: string; subjectid?: string };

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
    return <PersonalEditor initial={initial} existing={!!item} close={close} />;
}

function Plans() {
    const { entries, stale, refresh } = usePersonal();
    const { data: user } = useUserData();
    const { subjectMap } = useSubjectData();
    const [search, setSearch] = useState("");
    const [allClasses, setAllClasses] = useState(false);
    const [showDone, setShowDone] = useState(false);
    const group = user.settings.activeClassId;
    const filtered = entries.filter(entry => entry.category === "planner"
        && (allClasses || !entry.classid || entry.classid === group)
        && (showDone || !entry.completed)
        && normalizeText([entry.title, entry.description, subjectMap[entry.subjectid]?.name].join(" ")).includes(normalizeText(search)));
    return (
        <>
            <Section title={t("create")} icon="add-circle-outline">
                <Row>
                    {plannerKinds.map(kind => (
                        <Action key={kind} label={t(kind)} primary={kind === "homework"} onPress={() => openPlan({ add: kind })} />
                    ))}
                </Row>
                <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
                <Row>
                    <Action label={t("showDone")} selected={showDone} onPress={() => setShowDone(!showDone)} />
                    <Action label={t("allClasses")} selected={allClasses} onPress={() => setAllClasses(!allClasses)} />
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />
                </Row>
                {stale && <Note>{t("stale")}</Note>}
            </Section>
            {!filtered.length && <Note>{t("empty")}</Note>}
            {filtered.map(entry => (
                <Section key={entry.id} title={entry.title} icon={entry.completed ? "checkmark-circle" : "lock-closed-outline"}>
                    <Note>{[t(entry.kind), subjectMap[entry.subjectid]?.name,
                        new Date(entry.date).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" })]
                        .filter(Boolean).join(" · ")}</Note>
                    {entry.target !== undefined && <Note>{t("target")} · {entry.target}</Note>}
                    {entry.pending && <Note alert={entry.pending === "review"}>
                        {t(entry.pending === "review" ? "review" : "pending")}
                    </Note>}
                    <Action label={i18n.t("commonActions.open")} icon="open-outline" onPress={() => openPlan({ id: entry.id })} />
                </Section>
            ))}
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
    return <Plans />;
}

export default function Planner() {
    return <Page title={t("title")}><PlannerContent /></Page>;
}
