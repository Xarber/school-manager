// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import Loading from "@/components/Loading";
import { NoticeDetail, NoticeList } from "@/components/ClassNotices";
import { Note, Page, Section } from "@/components/SchoolControls";
import { OptionLine } from "@/components/OptionList";
import i18n from "@/constants/i18n";
import type { ComunicationData } from "@/data/datamanager";
import { useClassmateData } from "@/data/ClassmateDataContext";
import { useClassData } from "@/data/ClassContext";
import { useComunicationData } from "@/data/ComunicationMapContext";
import { useRoster } from "@/data/useRegister";

const t = (key: string) => i18n.t("registry.comunications." + key);

export default function Noticeboard() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const group = useClassData();
    const feed = useComunicationData();
    const { findMember } = useClassmateData();
    const reader = { ...useRoster(), findMember };
    const { classid, local } = reader;
    const post: ComunicationData | undefined = feed.comunicationMap[id];
    const [refreshing, setRefreshing] = useState(false);

    const reload = async () => {
        if (refreshing) return;
        setRefreshing(true);
        try {
            await group.load(true);
            feed.reload();
        } finally {
            setRefreshing(false);
        }
    };

    return (
        <Page title={post?.title || t("stack.title")} refresh={{ refreshing, reload }} managed>
            {group.loading || (feed.loading && !post) ? <Loading /> : !classid || local ? (
                <Section>
                    <Note>{i18n.t("commonActions.chooseClass")}</Note>
                    <OptionLine title={t("warn.noclass.button")} icon="people-outline"
                        onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                </Section>
            ) : id === "all" ? (
                <>
                    {!!feed.unloadedComunications.length && <Note alert>{i18n.t("components.unloaded.comunication.description")}</Note>}
                    <NoticeList key={classid} reader={reader} entries={feed.comunications} refresh={reload} />
                </>
            ) : post ? (
                <NoticeDetail notice={post} reader={reader} refresh={reload} />
            ) : <Note alert>{t("warn.notfound.text")}</Note>}
        </Page>
    );
}
