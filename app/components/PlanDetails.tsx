// SPDX-License-Identifier: AGPL-3.0-only
import { ReactNode, useState } from "react";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { Note } from "./SchoolControls";
import PersonalEditor from "./PersonalEditor";
import { usePersonal } from "@/data/PersonalContext";
import { useUserData } from "@/data/UserDataContext";
import { Draft, newEntry, plannerKinds, studyKinds } from "@/data/personal";
import { onDay } from "@/utils/schoolDates";
import i18n from "@/constants/i18n";

type Params = { id?: string; add?: Draft["kind"]; day?: string; subjectid?: string; from?: string };
type Props = { params: Params; item?: Draft; modal: boolean };

function EditPlan({ params, item, modal }: Props) {
    const { data } = useUserData();
    const navigation = useNavigation();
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
        else router.replace("/registry/planner");
    };
    const showSaved = () => {
        const pathname = initial.category === "study" ? "/ai/history" : "/registry/planner";
        // The journal is in another tab. Switching to it leaves Registry
        // mounted, so retire the creation link once the write succeeds.
        if (initial.category === "study") navigation.replaceParams(undefined);
        router.replace({ pathname, params: { saved: initial.id } });
    };
    const shortcut = !modal && !item && params.from === "shortcut";
    return <PersonalEditor initial={initial} existing={!!item} close={close} headerCancel={modal}
        onSave={shortcut ? showSaved : undefined} />;
}

// Links and launcher shortcuts still open inside Registry. In-app edits
// use the same draft and conflict checks above the screen that opened them.
export default function PlanDetails({ children, modal = false }: { children?: ReactNode; modal?: boolean }) {
    const params = useLocalSearchParams<Params>();
    const store = usePersonal();
    const user = useUserData();
    if (store.loading || user.loading) return <Note>{i18n.t("commonActions.loading")}</Note>;
    if (store.unavailable) return <Note alert>{i18n.t("planner.unavailable")}</Note>;
    if (!params.id && !params.add && !modal) return children;

    const item = store.entries.find(entry => entry.id === params.id);
    const creating = !params.id && params.add && [...plannerKinds, ...studyKinds].includes(params.add);
    if (!item && !creating) return <Note>{i18n.t("planner.missing")}</Note>;
    return <EditPlan key={params.id || params.add} params={params} item={item} modal={modal} />;
}
