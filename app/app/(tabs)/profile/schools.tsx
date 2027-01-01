import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { Action, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import SchoolHeader from "@/components/SchoolHeader";
import { SchoolAdmission } from "@/components/SchoolAdmission";
import { CheckSchoolBadge, SchoolBadge } from "@/components/SchoolBadge";
import SchoolEvents from "@/components/SchoolEvents";
import { CreateSchool, SchoolOffice } from "@/components/SchoolOffice";
import ResourceLibrary from "@/components/ResourceLibrary";
import { School, SchoolDirectory, schoolPanel, SchoolPanel } from "@/data/school";
import { useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("school." + key);

function Directory() {
    const { schoolId } = useLocalSearchParams<{ schoolId?: string }>();
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState(schoolId);
    const schools = useSchoolQuery<SchoolDirectory>(selected ? "schools?schoolId=" + encodeURIComponent(selected) : "schools");
    const [checking, setChecking] = useState(false);
    const [adding, setAdding] = useState(false);
    const [page, setPage] = useState<SchoolPanel>();
    const match = schools.data?.schools.find(item => item.id === selected);
    // The account and server both key this component. Keep just the open
    // school header during a disconnect, never a directory or member list.
    const [last, setLast] = useState<School>();
    const publishing = page === "documents" || page === "events" || !page;
    const hold = publishing && !!selected && !schools.data && (schools.loading || schools.temporary);
    const school = match ?? (hold && last?.id === selected ? last : undefined);
    const currentHeader = publishing && school?.joined && !school.suspended ? school : undefined;
    if (last !== currentHeader) setLast(currentHeader);
    const admin = schools.data?.admin === true;

    const refresh = schools.reload;
    useFocusEffect(useCallback(() => {
        if (!selected) return;
        const subscription = AppState.addEventListener("change", status => {
            if (status === "active") refresh();
        });
        return () => subscription.remove();
    }, [selected, refresh]));

    if (checking) return <CheckSchoolBadge back={() => setChecking(false)} />;
    if (!schools.data && !school) return (
        <>
            <QueryStatus query={schools} />
            {selected && schools.error && <Action label={t("all")} icon="chevron-back" onPress={() => setSelected(undefined)} />}
        </>
    );
    if (adding && admin) return <CreateSchool close={() => setAdding(false)} created={id => {
        setAdding(false);
        setSelected(id);
        setPage("office");
    }} />;

    if (!school) {
        const matches = (schools.data?.schools ?? []).filter(item =>
            [item.name, item.city, item.domain].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
        ).sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name));
        return (
            <>
                <Section title={t("title")} icon="school-outline">
                    <Field label={t("find")} value={query} onChangeText={setQuery} autoCorrect={false} />
                    <Row>
                        <Action label={t("checkBadge")} icon="scan-outline" onPress={() => setChecking(true)} />
                        <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={schools.reload} />
                        {admin && <Action label={t("create")} icon="add-circle-outline" primary onPress={() => setAdding(true)} />}
                    </Row>
                    {!matches.length && <Note>{t("noSchool")}</Note>}
                </Section>
                {matches.map(item => (
                    <Section key={item.id} title={item.name} icon={item.joined ? "checkmark-circle-outline" : "school-outline"}>
                        <Note>{[item.city, item.domain].filter(Boolean).join(" · ")}</Note>
                        {item.suspended && <Note alert>{t("disabled")}</Note>}
                        <Action label={t(item.joined || item.staff || item.suspended ? "open" : "verify")} icon="chevron-forward-outline"
                            onPress={() => { setPage(undefined); setSelected(item.id); }} />
                    </Section>
                ))}
            </>
        );
    }

    const current = schoolPanel(school, page);
    return (
        <>
            <SchoolHeader school={school} current={current} select={setPage} back={() => setSelected(undefined)}
                refresh={refresh} loading={schools.loading} feed={() => router.push({
                    pathname: "/profile/chat", params: { schoolId: school.id },
                })} />
            {current === "join" && !school.joined && <SchoolAdmission school={school}
                onJoined={() => { schools.reload(); setPage("events"); }} />}
            {current === "badge" && school.joined && <SchoolBadge key={school.id} schoolId={school.id} />}
            {current === "events" && school.joined && <SchoolEvents key={school.id} school={school} />}
            {current === "documents" && school.joined && (
                <ResourceLibrary key={school.id} schoolId={school.id} canEdit={school.canPublish} refreshSchool={refresh} />
            )}
            {current === "office" && school.staff && <SchoolOffice schoolId={school.id} admin={admin} />}
        </>
    );
}

export default function SchoolPage() {
    return <Page title={t("title")} managed><Directory /></Page>;
}
