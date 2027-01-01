// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { Text, useWindowDimensions } from "@/components/Typography";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Action, Note, Page, QueryStatus } from "@/components/SchoolControls";
import { type ClassSection, useChatColors } from "@/components/ChatIdentity";
import ClassNoticeRoom from "@/components/ClassNoticeRoom";
import { useNoticeDrafts } from "@/components/ClassNotices";
import ChatInbox from "@/components/ChatInbox";
import { retainDrafts } from "@/data/chatMedia";
import ChatRoom from "@/components/ChatRoom";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { Conversation, InboxEntry, ThreadChange, ThreadState, clearPreviews, threadKey, updateThread } from "@/data/chat";
import { DataManager } from "@/data/datamanager";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import { ownerScope } from "@/data/outbox";
import type { SchoolDirectory } from "@/data/school";
import { useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("chat." + key);
type Friend = { username: string; sub?: string };
type Target = { schoolId?: string; classId?: string };

function Chats({ schoolId, classId }: Target) {
    const [selected, setSelected] = useState<Conversation>();
    const [section, setSection] = useState<ClassSection>("chat");
    const noticeDrafts = useNoticeDrafts();
    const [fromDirectory, setFromDirectory] = useState(Boolean(schoolId || classId));
    const { data: user, loading } = useUserData();
    const [search, setSearch] = useState("");
    const [imported, setImported] = useState(false);
    const [width, setWidth] = useState(0);
    const { fontScale } = useWindowDimensions();
    const { left, right, top } = useSafeAreaInsets();
    const { muted, line, surface } = useChatColors();
    const [activity, setActivity] = useState(() => new Map<string, ThreadState>());
    const retained = useRef(new Set<() => void>());
    useEffect(() => {
        retained.current = retainDrafts(retained.current, activity.values());
    }, [activity]);
    useEffect(() => () => { retained.current = retainDrafts(retained.current, []); }, []);

    const classIds = recordIds(user.classes);
    const requested = fromDirectory && classId ? classIds.filter(id => id === classId) : classIds;
    const classes = useLinkedRecords(DataManager.classData, "classid", fromDirectory && schoolId ? [] : requested);
    const schools = useSchoolQuery<SchoolDirectory>("schools?view=mine", null, !(fromDirectory && classId));
    const friends = useSchoolQuery<{ friends: Friend[] }>("account/xcenter/friends", null, imported);
    const joined = useMemo(() => schools.data?.schools.filter(item => item.joined) ?? [], [schools.data]);
    const rooms = useMemo<InboxEntry[]>(() => [
        ...(friends.data?.friends ?? []).map(friend => ({
            kind: "direct" as const, title: "@" + friend.username,
            target: friend.sub ?? friend.username, unavailable: !friend.sub,
        })),
        ...classes.records.map(item => ({ kind: "class" as const, title: item.name, target: item._id })),
        ...joined.map(item => ({ kind: "school" as const, title: item.name, target: item.id })),
    ], [friends.data, classes.records, joined]);

    // A deep link may only open a room found in the user's own directory.
    const school = fromDirectory && joined.find(item => item.id === schoolId);
    const group = fromDirectory && classes.records.find(item => item._id === classId);
    const entry: Conversation | undefined = selected || (school ? {
        kind: "school", title: school.name, target: school.id,
    } : group ? {
        kind: "class", title: group.name, target: group._id,
    } : undefined);
    // Resolve a deep link once per account, just like tapping an inbox row.
    // A directory refresh must not unmount the composer mid-draft. The room
    // still checks membership on every operation.
    if (fromDirectory && entry && !selected) setSelected(entry);
    // Keep a single inbox row per class. Switching tabs remounts the
    // reader and composer, each with its own attachments and retry key.
    const room: Conversation | undefined = entry?.kind === "class" && section === "posts"
        ? { ...entry, kind: "classFeed" } : entry;
    const key = room && threadKey(room);
    const open = useCallback((item: Conversation) => {
        setSelected(item);
        setSection("chat");
    }, []);
    const showInbox = useCallback(() => {
        setSelected(undefined);
        setFromDirectory(false);
    }, []);

    // A feed opened from a class or school owns a stack entry. Pop it so
    // the previous screen keeps its current section and scroll position.
    const back = useCallback(() => {
        if (fromDirectory && router.canGoBack()) router.back();
        else showInbox();
    }, [fromDirectory, showInbox]);

    // Keep unsent work in this screen, but drop excerpts whenever the inbox
    // leaves the foreground. Each room rechecks membership when reopened.
    useFocusEffect(useCallback(() => {
        const hide = () => setActivity(clearPreviews);
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active") hide();
        });
        return () => { listener.remove(); hide(); };
    }, []));

    const update = useCallback((change: ThreadChange, receipt?: string) => {
        if (key) setActivity(current => updateThread(current, key, change, receipt));
    }, [key]);

    if (fromDirectory && !room) {
        const waiting = loading || (schoolId ? schools.loading : classes.loading);
        return (
            <Page title={t("title")}>
                {classes.loaders}
                {waiting ? <Note>{i18n.t("commonActions.loading")}</Note> : (
                    <>
                        <Note alert>{t("missing")}</Note>
                        <Action label={t("all")} icon="chevron-back-outline" onPress={showInbox} />
                    </>
                )}
            </Page>
        );
    }

    const split = !fromDirectory && (width - left - right) / fontScale >= 820;
    const showList = split || !room;
    const backLabel = fromDirectory ? i18n.t("commonActions.back") : t("all");
    const pending = schools.loading || classes.loading || friends.loading;

    return (
        <View onLayout={event => setWidth(event.nativeEvent.layout.width)}
            style={[styles.page, { paddingLeft: left, paddingRight: right, backgroundColor: surface,
                paddingTop: !showList && Platform.OS !== "ios" ? top : 0 }]}>
            <Stack.Screen options={{ title: t("title"), headerShown: showList }} />
            {classes.loaders}
            {showList && (
                <View style={split ? [styles.column, { borderRightColor: line }] : styles.single}>
                    <ChatInbox rooms={rooms} open={open} selected={entry} activity={activity}
                        imported={imported} refreshing={friends.loading} search={search} onSearch={setSearch}
                        importFriends={() => imported ? friends.reload() : setImported(true)}
                        pending={pending || !!schools.error || !!friends.error}
                        status={<>
                            <QueryStatus query={friends} />
                            <QueryStatus query={schools} />
                            {friends.data && !friends.data.friends.length && rooms.length > 0 && <Note>{t("noFriends")}</Note>}
                        </>} />
                </View>
            )}
            {room?.kind === "class" && section === "notices" ? (
                <ClassNoticeRoom key={room.target} conversation={room} back={back} backLabel={backLabel}
                    change={setSection} drafts={noticeDrafts}
                    group={classIds.includes(room.target) ? classes.records.find(item => item._id === room.target) : undefined} />
            ) : room && key ? (
                <ChatRoom key={key} conversation={room} back={back} state={activity.get(key)} update={update}
                    classTab={entry?.kind === "class" ? setSection : undefined} backLabel={backLabel} />
            ) : split && (
                <View style={styles.empty}>
                    <Ionicons name="chatbubbles-outline" aria-hidden accessible={false} color={muted} size={42} />
                    <Text style={{ color: muted, fontSize: 17, textAlign: "center" }}>{t("choose")}</Text>
                </View>
            )}
        </View>
    );
}

export default function ChatPage() {
    const { schoolId, classId } = useLocalSearchParams<Target>();
    const { data: account } = useAccountData();
    if (!account.xcenter || !account.active) return <Page title={t("title")} managed>{null}</Page>;
    return <Chats key={JSON.stringify([ownerScope(account), schoolId, classId])} schoolId={schoolId} classId={classId} />;
}

const styles = StyleSheet.create({
    page: { flexDirection: "row", flex: 1, minHeight: 0 },
    single: { flex: 1, width: "100%", maxWidth: 740, marginHorizontal: "auto" },
    column: { width: "35%", minWidth: 300, maxWidth: 385, borderRightWidth: StyleSheet.hairlineWidth },
    empty: { flex: 1, padding: 18, alignItems: "center", justifyContent: "center", gap: 12 },
});
