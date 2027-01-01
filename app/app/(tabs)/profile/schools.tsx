import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { Action, Page, QueryStatus } from "@/components/SchoolControls";
import SchoolHeader from "@/components/SchoolHeader";
import { SchoolLinks } from "@/components/SchoolDirectory";
import { SchoolAdmission } from "@/components/SchoolAdmission";
import { CheckSchoolBadge, SchoolBadge } from "@/components/SchoolBadge";
import SchoolEvents from "@/components/SchoolEvents";
import { CreateSchool, ManageSchools, SchoolOffice } from "@/components/SchoolOffice";
import ResourceLibrary from "@/components/ResourceLibrary";
import { School, SchoolDirectory, schoolPanel, SchoolPanel } from "@/data/school";
import { useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("school." + key);

function Directory() {
    const { schoolId, view } = useLocalSearchParams<{ schoolId?: string; view?: string }>();
    const [managing, setManaging] = useState(view === "office");
    const [selected, setSelected] = useState(schoolId);
    const [checking, setChecking] = useState(false);
    const [adding, setAdding] = useState<string>();
    const [page, setPage] = useState<SchoolPanel>();
    const path = managing ? "schools?view=office" : "schools?view=mine";
    const schools = useSchoolQuery<SchoolDirectory>(selected ? path + "&schoolId=" + encodeURIComponent(selected) : path);
    const admin = schools.data?.admin === true;
    const match = schools.data?.schools.find(item => item.id === selected &&
        (item.joined || item.suspended || (managing && admin && item.staff)));
    // A transfer can invalidate an open screen. Drop back to the full
    // membership list without rendering a former school's details.
    if (selected && schools.data && !match) setSelected(undefined);

    // The account and server both key this component. Keep just the open
    // school header during a disconnect, never a directory or member list.
    const [last, setLast] = useState<School>();
    const publishing = page === "documents" || page === "events" || !page;
    const hold = publishing && !!selected && !schools.data && (schools.loading || schools.temporary);
    const school = match ?? (hold && last?.id === selected ? last : undefined);
    const currentHeader = publishing && school?.joined && !school.suspended ? school : undefined;
    if (last !== currentHeader) setLast(currentHeader);
    const refresh = schools.reload;
    useFocusEffect(useCallback(() => {
        const subscription = AppState.addEventListener("change", status => {
            if (status === "active") refresh();
        });
        return () => subscription.remove();
    }, [refresh]));

    if (checking) return <CheckSchoolBadge back={() => setChecking(false)} />;
    if (!schools.data && !school) return (
        <>
            <QueryStatus query={schools} />
            {(selected || managing) && schools.error && (
                <Action label={t("all")} icon="chevron-back" onPress={() => {
                    setSelected(undefined);
                    setManaging(false);
                }} />
            )}
        </>
    );

    const open = (id: string) => {
        setSelected(id);
        setPage(managing ? "office" : undefined);
    };
    if (adding !== undefined && admin) return (
        <CreateSchool suggestedDomain={adding} close={() => setAdding(undefined)} created={id => {
            setAdding(undefined);
            open(id);
        }} />
    );

    if (!school) {
        if (managing && admin && schools.data) return (
            <ManageSchools directory={schools.data} close={() => setManaging(false)}
                reload={refresh} add={setAdding} open={open} />
        );
        return (
            <SchoolAdmission onJoined={id => { setSelected(id); setPage("events"); refresh(); }}>
                <SchoolLinks schools={schools.data?.schools ?? []} open={open} checkBadge={() => setChecking(true)}
                    manage={admin ? () => setManaging(true) : undefined} />
            </SchoolAdmission>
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
