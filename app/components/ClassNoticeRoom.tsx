// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useRef, useState } from "react";
import { BackHandler, ScrollView, type ScrollViewInstance, StyleSheet } from "react-native";
import { useFocusEffect } from "expo-router";
import i18n from "@/constants/i18n";
import type { Conversation } from "@/data/chat";
import { useClassDirectory } from "@/data/ClassmateDataContext";
import { DataManager, type ClassData } from "@/data/datamanager";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import { refreshData } from "@/data/sync";
import { useClassRoles } from "@/data/useRegister";
import { revealEditor } from "@/utils/revealEditor";
import { ChatHeader, ClassTabs, type ClassSection } from "./ChatIdentity";
import ChatViewport, { keyboardDismissMode } from "./ChatViewport";
import { NoticeList, type NoticeDrafts } from "./ClassNotices";
import Loading from "./Loading";
import { Note } from "./SchoolControls";

type Props = {
    conversation: Conversation;
    group?: ClassData;
    back: () => void;
    backLabel: string;
    drafts: NoticeDrafts;
    change: (tab: ClassSection) => void;
};

export default function ClassNoticeRoom({ conversation, group, back, backLabel, change, drafts }: Props) {
    // Use the inbox record. Opening another class must never change Home's
    // selection or borrow the teacher permissions of the active class.
    const current = group ?? DataManager.classData.default;
    const roles = useClassRoles(current);
    const { findMember } = useClassDirectory(current);
    const allowed = roles.classid === conversation.target && (roles.teacher || roles.student);
    const ids = allowed ? recordIds(current.comunications) : [];
    const feed = useLinkedRecords(DataManager.comunicationData, "comunicationid", ids);
    const board = useRef<ScrollViewInstance>(null);
    const [compact, setCompact] = useState(false);
    const [expanded, expand] = useState<string>();
    const opened = expanded && ids.includes(expanded) ? expanded : undefined;
    const leave = useCallback(() => opened ? expand(undefined) : back(), [back, opened]);

    useFocusEffect(useCallback(() => {
        const handler = BackHandler.addEventListener("hardwareBackPress", () => { leave(); return true; });
        return () => handler.remove();
    }, [leave]));

    const refresh = () => {
        refreshData(DataManager.classData.app + ":" + conversation.target);
        feed.reload();
    };

    return (
        <ChatViewport onCompactChange={setCompact}>
            {!compact && (
                <ChatHeader classTabs conversation={conversation} back={leave} refresh={refresh}
                    backLabel={opened ? i18n.t("chat.backToNotices") : backLabel} />
            )}
            <ClassTabs active="notices" change={change} />
            {feed.loaders}
            <ScrollView ref={board} onLayout={() => revealEditor(board.current)}
                keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
                contentContainerStyle={styles.board}>
                {!allowed ? <Note alert>{i18n.t("chat.unavailable")}</Note> : feed.loading && !feed.records.length ? <Loading /> : (
                    <>
                        {!feed.loading && !!feed.missing.length && <Note alert>{i18n.t("components.unloaded.comunication.description")}</Note>}
                        <NoticeList reader={{ ...roles, findMember }} entries={feed.records} refresh={refresh}
                            expanded={opened} expand={expand} drafts={drafts} compact={compact} />
                    </>
                )}
            </ScrollView>
        </ChatViewport>
    );
}

const styles = StyleSheet.create({
    board: { width: "100%", maxWidth: 680, alignSelf: "center", gap: 12, padding: 16, paddingBottom: 36 },
});
