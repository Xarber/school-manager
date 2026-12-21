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

function Chats() {
    const { schoolId } = useLocalSearchParams<{ schoolId?: string }>();
    const [selected, setSelected] = useState<Conversation>();
    const [fromSchool, setFromSchool] = useState(Boolean(schoolId));
    const { data: user } = useUserData();
    const [search, setSearch] = useState("");
    const [imported, setImported] = useState(false);
    const classes = useLinkedRecords(DataManager.classData, "classid", recordIds(user.classes));
    const schools = useSchoolQuery<SchoolDirectory>("schools", null, !selected);
    const friends = useSchoolQuery<{ friends: Friend[] }>("account/xcenter/friends", null, imported && !selected);
    const joined = schools.data?.schools.filter(item => item.joined) ?? [];
    const school = fromSchool && joined.find(item => item.id === schoolId);
    const conversation: Conversation | undefined = selected || (school ? {
        kind: "school", title: school.name, target: school.id,
    } : undefined);
    const matches = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase().replace(/^@/, ""));
    const contacts = friends.data?.friends.filter(friend => matches(friend.username)) ?? [];

    if (conversation) return (
        <ChatRoom key={conversation.kind + conversation.target} conversation={conversation}
            back={() => { setSelected(undefined); setFromSchool(false); }} />
    );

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
    const { data: account } = useAccountData();
    if (!account.xcenter || !account.active) return <Page title={t("title")} managed>{null}</Page>;
    return <Chats key={account.userid} />;
}
