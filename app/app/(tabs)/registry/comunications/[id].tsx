import Loading from "@/components/Loading";
import { DeleteRecord } from "@/components/ClassTrash";
import { useState } from "react";
import { randomUUID } from "expo-crypto";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Action, Field, Note, Page, QueryStatus, Row, Section } from "@/components/SchoolControls";
import { Choice, OptionLine } from "@/components/OptionList";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { PendingRequest, useCanQueue } from "@/components/QueuedWork";
import { replyPath } from "@/data/outbox";
import { usePendingSubmission } from "@/data/usePendingChanges";
import type { ComunicationData, ComunicationResponse } from "@/data/datamanager";
import { useClassmateData } from "@/data/ClassmateDataContext";
import { useClassData } from "@/data/ClassContext";
import { useComunicationData } from "@/data/ComunicationMapContext";
import { noticeDate, repliesFor, searchNotices } from "@/data/notices";
import { Member, memberLabel } from "@/data/register";
import { useRoster } from "@/data/useRegister";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { useOfflineDelivery } from "@/utils/useSchoolApi";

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
            {reply.previousVersion && <Note strong>{t("reply.earlier")}</Note>}
            <Note>{reply.message || t(reply.state ? "responses.accepted" : "responses.rejected")}</Note>
        </View>
    );
}

function Replies({ notice, refresh }: { notice: ComunicationData; refresh: () => void }) {
    const id = notice._id;
    const { self, teacher, student } = useRoster();
    const { findMember } = useClassmateData();
    const { serverReachable } = useNetworkContext();
    const offline = serverReachable === false && !teacher && student && !!notice._revision;
    const query = useSchoolQuery<{ data: ComunicationData }>("classes/comunications/get", { comunicationid: id }, !offline);
    const pending = usePendingSubmission(replyPath, "comunicationid", id, query.reload);
    const queue = useOfflineDelivery();
    const { run, request, error, busy } = useSchoolAction();
    const [message, setMessage] = useState("");
    const [choice, setChoice] = useState<"" | "accept" | "reject">("");
    const post = offline ? notice : query.data?.data;
    if (pending.item) {
        const { body } = pending.item;
        const answer = typeof body.message === "string" ? body.message : t(body.state ? "reply.accept" : "reply.reject");
        return (
            <Section icon="time-outline" title={t("reply.title")}>
                <PendingRequest item={pending.item} description={answer} conflict={t("reply.changed")} />
            </Section>
        );
    }
    if (query.error || query.loading || !post) return <QueryStatus query={query} />;
    if (post._revision !== notice._revision) {
        return (
            <Section>
                <Note alert>{t("reply.changed")}</Note>
                <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />
            </Section>
        );
    }
    if (!post.requiresConfirmation) return null;
    const replies = repliesFor(post, self, teacher);
    const writing = post.confirmationType === "message";
    const submit = () => run(async () => {
        const mutation = randomUUID();
        const path = replyPath.slice(5);
        const fields = { comunicationid: id, _revision: notice._revision,
            ...(writing ? { message: message.trim() } : { state: choice === "accept" }) };
        try {
            await request(path, { ...fields, _mutation: mutation });
        } catch (cause) {
            await queue(cause, path, fields, mutation);
        }
        setMessage("");
        setChoice("");
        query.reload();
    }, cause => {
        if (cause.status === 409) query.reload();
        if (cause.code === "NOTICE_CHANGED") return t("reply.changed");
        if (!cause.status) return cause.message;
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
                    <Note>{t(offline ? "reply.offline" : "reply.once")}</Note>
                    {(!!error || pending.failed) && <Note alert>{error || i18n.t("commonActions.error")}</Note>}
                    <Action label={t("reply.send")} disabled={!pending.ready || (writing ? !message.trim() : !choice)}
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
                    {post.requiresConfirmation && <Replies key={id + ":" + post._revision} notice={post} refresh={reload} />}
                    {teacher && <DeleteRecord classid={classid} kind="comunications" name={post.title} record={post} />}
                </>
            ) : <Note alert>{t("warn.notfound.text")}</Note>}
        </Page>
    );
}
