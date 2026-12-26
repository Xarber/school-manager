import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Action, Field, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import ChatRoom from "@/components/ChatRoom";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import type { Conversation } from "@/data/chat";
import { DataManager } from "@/data/datamanager";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import type { SchoolDirectory } from "@/data/school";
import { useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("chat." + key);
type Friend = { username: string; sub?: string };

type Target = { schoolId?: string; classId?: string };

function Chats({ schoolId, classId }: Target) {
    const [selected, setSelected] = useState<Conversation>();
    const [fromDirectory, setFromDirectory] = useState(Boolean(schoolId || classId));
    const { data: user, loading } = useUserData();
    const [search, setSearch] = useState("");
    const [imported, setImported] = useState(false);
    const classIds = recordIds(user.classes);
    const requested = fromDirectory && classId ? classIds.filter(id => id === classId) : classIds;
    const classes = useLinkedRecords(DataManager.classData, "classid", fromDirectory && schoolId ? [] : requested);
    const schools = useSchoolQuery<SchoolDirectory>("schools", null, !selected && !(fromDirectory && classId));
    const friends = useSchoolQuery<{ friends: Friend[] }>("account/xcenter/friends", null, imported && !selected);
    const joined = schools.data?.schools.filter(item => item.joined) ?? [];
    // A deep link may only open a room found in the user's own directory.
    const school = fromDirectory && joined.find(item => item.id === schoolId);
    const group = fromDirectory && classes.records.find(item => item._id === classId);
    const conversation: Conversation | undefined = selected || (school ? {
        kind: "school", title: school.name, target: school.id,
    } : group ? {
        kind: "class", title: group.name, target: group._id,
    } : undefined);
    const matches = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase().replace(/^@/, ""));
    const contacts = friends.data?.friends.filter(friend => matches(friend.username)) ?? [];

    if (conversation) return (
        <ChatRoom key={conversation.kind + conversation.target} conversation={conversation}
            back={() => { setSelected(undefined); setFromDirectory(false); }} />
    );

    if (fromDirectory) {
        const waiting = loading || (schoolId ? schools.loading : classes.loading);
        return (
            <Page title={t("title")}>
                {classes.loaders}
                {waiting ? <Note>{i18n.t("commonActions.loading")}</Note> : (
                    <>
                        <Note alert>{t("missing")}</Note>
                        <Action label={t("all")} icon="chevron-back-outline" onPress={() => setFromDirectory(false)} />
                    </>
                )}
            </Page>
        );
    }

    return (
        <Page title={t("title")}>
            {classes.loaders}
            <Field label={t("find")} value={search} onChangeText={setSearch} autoCorrect={false} />
            <Section icon="people-outline" title={t("friends")}>
                <Note>{t("about")}</Note>
                <Action label={t(imported ? "refresh" : "import")} icon={imported ? "refresh-outline" : "person-add-outline"}
                    primary={!imported} onPress={() => imported ? friends.reload() : setImported(true)} disabled={friends.loading} />
                <QueryStatus query={friends} />
                {friends.data && !contacts.length && <Note>{t("noFriends")}</Note>}
                {contacts.map(friend => (
                    <Action key={friend.username} icon="person-circle-outline" disabled={!friend.sub}
                        label={"@" + friend.username + (friend.sub ? "" : " · " + t("notLinked"))}
                        onPress={() => {
                            if (friend.sub) setSelected({ kind: "direct", target: friend.sub, title: "@" + friend.username });
                        }} />
                ))}
            </Section>
            <Section icon="school-outline" title={t("classes")}>
                {!classes.loading && !classes.records.length && <Note>{t("noClasses")}</Note>}
                {classes.records.filter(item => matches(item.name)).map(item => (
                    <Action key={item._id} icon="chatbubbles-outline" label={item.name}
                        onPress={() => setSelected({ kind: "class", target: item._id, title: item.name })} />
                ))}
            </Section>
            <Section icon="business-outline" title={t("schools")}>
                <QueryStatus query={schools} />
                {!joined.length && schools.data && <Note>{t("noSchools")}</Note>}
                {joined.filter(item => matches(item.name)).map(item => (
                    <Action key={item.id} icon="chatbubbles-outline" label={item.name}
                        onPress={() => setSelected({ kind: "school", target: item.id, title: item.name })} />
                ))}
            </Section>
        </Page>
    );
}

export default function ChatPage() {
    const { schoolId, classId } = useLocalSearchParams<Target>();
    const { data: account } = useAccountData();
    if (!account.xcenter || !account.active) return <Page title={t("title")} managed>{null}</Page>;
    return <Chats key={[account.userid, schoolId, classId].join(":")} schoolId={schoolId} classId={classId} />;
}
