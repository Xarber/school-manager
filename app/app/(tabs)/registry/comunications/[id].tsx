import Loading from "@/components/Loading";
import { DeleteRecord } from "@/components/ClassTrash";
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Action, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import { Choice, OptionLine } from "@/components/OptionList";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useCanQueue } from "@/components/QueuedWork";
import type { ComunicationData, ComunicationResponse } from "@/data/datamanager";
import { useClassmateData } from "@/data/ClassmateDataContext";
import { useClassData } from "@/data/ClassContext";
import { useComunicationData } from "@/data/ComunicationMapContext";
import { noticeDate, repliesFor, searchNotices } from "@/data/notices";
import { Member, memberLabel } from "@/data/register";
import { useRoster } from "@/data/useRegister";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("registry.comunications." + key);

function details(post: ComunicationData) {
    const date = noticeDate(post);
    const urgency = post.urgency !== "low" && post.urgency && i18n.t("modal.comunication.create.urgency.options." + post.urgency);
    return [urgency, date?.toLocaleDateString(i18n.locale), post.time && date?.toLocaleTimeString(i18n.locale,
        { hour: "2-digit", minute: "2-digit" })].filter(Boolean).join(" · ");
}

function Reply({ reply, member }: { reply: ComunicationResponse; member?: Member }) {
    const author = member || (typeof reply.user === "object" ? reply.user : null);
    return (
        <View style={{ gap: 4 }}>
            {author && <Note strong>{memberLabel(author)}</Note>}
            <Note>{reply.message || t(reply.state ? "responses.accepted" : "responses.rejected")}</Note>
        </View>
    );
}

function Replies({ id }: { id: string }) {
    const { self, teacher, student } = useRoster();
    const { findMember } = useClassmateData();
    const query = useSchoolQuery<{ data: ComunicationData }>("classes/comunications/get", { comunicationid: id });
    const { run, request, error, busy } = useSchoolAction();
    const [message, setMessage] = useState("");
    const [choice, setChoice] = useState<"" | "accept" | "reject">("");
    const post = query.data?.data;
    if (query.error || query.loading || !post) return <QueryStatus query={query} />;
    if (!post.requiresConfirmation) return null;
    const replies = repliesFor(post, self, teacher);
    const writing = post.confirmationType === "message";
    const submit = () => run(async () => {
        await request("classes/comunications/responses/add", {
            comunicationid: id, ...(writing ? { message: message.trim() } : { state: choice === "accept" }),
        });
        query.reload();
    }, cause => {
        if (cause.status === 409) query.reload();
        return t("reply.failed");
    });

    return (
        <Section icon="chatbubbles-outline" title={t(teacher ? "responses.title" : "reply.title")}>
            {teacher && <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={query.reload} />}
            {replies.map(reply => <Reply key={reply._id} reply={reply} member={findMember(reply.user)} />)}
            {teacher && !replies.length && <Note>{t("responses.none")}</Note>}
            {student && !teacher && !replies.length && (
                <>
                    {writing ? (
                        <Field multiline value={message} editable={!busy} label={t("reply.message")}
                            onChangeText={setMessage} maxLength={300} />
                    ) : (
                        <Choice value={choice} disabled={busy} change={setChoice} title={t("reply.choose")} options={[
                            { value: "accept", title: t("reply.accept") },
                            { value: "reject", title: t("reply.reject") },
                        ]} />
                    )}
                    <Note>{t("reply.once")}</Note>
                    {!!error && <Note alert>{error}</Note>}
                    <Action label={t("reply.send")} disabled={writing ? !message.trim() : !choice}
                        primary icon="send-outline" busy={busy} onPress={submit} />
                </>
            )}
        </Section>
    );
}

function Board({ entries, refresh }: { entries: ComunicationData[]; refresh: () => void }) {
    const [query, setQuery] = useState("");
    const { classid, teacher, name } = useRoster();
    const { serverReachable } = useNetworkContext();
    const canQueue = useCanQueue();
    const visible = searchNotices(entries, query);
    return (
        <Section title={name} icon="megaphone-outline">
            <Row>
                {teacher && <Action label={t("create.title")} primary icon="add-circle-outline" disabled={!serverReachable && !canQueue}
                    onPress={() => router.push({ pathname: "/modal/comunication/[action]", params: { action: "create", classid } })} />}
                <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />
            </Row>
            {(entries.length > 4 || !!query) && <Field label={i18n.t("commonActions.search")} value={query} onChangeText={setQuery} />}
            {!visible.length && <Note>{entries.length ? i18n.t("commonActions.noResults") : t("warn.nocomunications.text")}</Note>}
            {visible.map(post => (
                <OptionLine key={post._id} title={post.title} detail={details(post)}
                    icon={post.requiresConfirmation ? "chatbox-outline" : "document-text-outline"}
                    onPress={() => router.push({ pathname: "/registry/comunications/[id]", params: { id: post._id } })} />
            ))}
        </Section>
    );
}

export default function Noticeboard() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const group = useClassData();
    const feed = useComunicationData();
    const { findMember } = useClassmateData();
    const { classid, local, teacher } = useRoster();
    const post: ComunicationData | undefined = feed.comunicationMap[id];
    const [refreshing, setRefreshing] = useState(false);

    const sender = findMember(post?.sender) || (typeof post?.sender === "object" ? post.sender : null);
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
                    <Board key={classid} entries={feed.comunications} refresh={reload} />
                </>
            ) : post ? (
                <>
                    <Section icon="megaphone-outline" title={post.title}>
                        <Note>{details(post)}</Note>
                        {sender && <Note strong>{memberLabel(sender)}</Note>}
                        <Note>{post.content}</Note>
                    </Section>
                    {post.requiresConfirmation && <Replies key={id} id={id} />}
                    {teacher && <DeleteRecord classid={classid} kind="comunications" name={post.title} record={post} />}
                </>
            ) : <Note alert>{t("warn.notfound.text")}</Note>}
        </Page>
    );
}
