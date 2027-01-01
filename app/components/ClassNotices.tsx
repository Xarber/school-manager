// SPDX-License-Identifier: AGPL-3.0-only
import { type PropsWithChildren, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import type { ComunicationData, ComunicationResponse } from "@/data/datamanager";
import type { useClassDirectory } from "@/data/ClassmateDataContext";
import type { useClassRoles } from "@/data/useRegister";
import { noticeDate, repliesFor, searchNotices } from "@/data/notices";
import { Member, memberLabel } from "@/data/register";
import { replyPath } from "@/data/outbox";
import { usePendingSubmission } from "@/data/usePendingChanges";
import { useConfirmedDelivery } from "@/data/useConfirmedDelivery";
import { revealEditor } from "@/utils/revealEditor";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { keyboardDismissMode } from "./ChatViewport";
import { DeleteRecord } from "./ClassTrash";
import { Action, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import { Choice, OptionLine } from "./OptionList";
import { PendingRequest, useCanQueue } from "./QueuedWork";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("registry.comunications." + key);
type Reader = ReturnType<typeof useClassRoles> & Pick<ReturnType<typeof useClassDirectory>, "findMember">;
type NoticeProps = {
    notice: ComunicationData;
    reader: Reader;
    refresh: () => void;
    drafts?: NoticeDrafts;
    compact?: boolean;
};

// Keep unsent replies in the account's Messages screen. Nothing from this
// store belongs in a group post, inbox preview or another notice revision.
export function useNoticeDrafts() {
    const [drafts, setDrafts] = useState(() => new Map<string, string>());
    function write(key: string, value: string) {
        setDrafts(previous => {
            const next = new Map(previous);
            if (value) next.set(key, value);
            else next.delete(key);
            return next;
        });
    }
    return { read: (key: string) => drafts.get(key) ?? "", write };
}
export type NoticeDrafts = ReturnType<typeof useNoticeDrafts>;

export function NoticeBoard({ children }: PropsWithChildren) {
    const board = useRef<ScrollViewInstance>(null);
    return (
        <ScrollView ref={board} testID="notice-board" onLayout={() => revealEditor(board.current)}
            keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
            contentContainerStyle={styles.board}>
            {children}
        </ScrollView>
    );
}

type AnswerProps = {
    value: string;
    change: (text: string) => void;
    compact?: boolean;
    busy?: boolean;
};

export function NoticeAnswer({ value, change, compact, busy }: AnswerProps) {
    return (
        <Field testID="notice-answer" multiline value={value} editable={!busy} label={t("reply.message")}
            onChangeText={change} maxLength={300} style={compact && styles.compactAnswer} />
    );
}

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

function Replies({ notice, refresh, reader, drafts, compact }: NoticeProps) {
    const id = notice._id;
    const { self, teacher, student, findMember } = reader;
    const { serverReachable } = useNetworkContext();
    const offline = serverReachable === false && !teacher && student && !!notice._revision;
    const query = useSchoolQuery<{ data: ComunicationData }>("classes/comunications/get", { comunicationid: id }, !offline);
    const pending = usePendingSubmission(replyPath, "comunicationid", id, query.reload);
    const deliver = useConfirmedDelivery(replyPath);
    const { run, error, busy } = useSchoolAction();
    const key = JSON.stringify([reader.classid, id, notice._revision]);
    const [local, setLocal] = useState("");
    const message = drafts?.read(key) ?? local;
    const setMessage = (value: string) => drafts ? drafts.write(key, value) : setLocal(value);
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
        const fields = { comunicationid: id, _revision: notice._revision,
            ...(writing ? { message: message.trim() } : { state: choice === "accept" }) };
        await deliver(fields);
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
                        <NoticeAnswer value={message} change={setMessage} compact={compact} busy={busy} />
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

export function NoticeDetail({ notice, reader, refresh, drafts, compact, close }: NoticeProps & { close?: () => void }) {
    const { teacher, classid, findMember } = reader;
    const sender = findMember(notice.sender) || (typeof notice.sender === "object" ? notice.sender : null);
    const body = (
        <>
            {sender && <Note strong>{memberLabel(sender)}</Note>}
            <Note>{notice.content}</Note>
        </>
    );

    return (
        <>
            {close ? body : (
                <Section icon="megaphone-outline" title={notice.title}>
                    <Note>{details(notice)}</Note>
                    {body}
                </Section>
            )}
            {notice.requiresConfirmation && (
                <Replies key={notice._id + ":" + notice._revision} notice={notice} reader={reader}
                    refresh={refresh} drafts={drafts} compact={compact} />
            )}
            {teacher && <DeleteRecord classid={classid} kind="comunications" name={notice.title}
                record={notice} onRemoved={close} />}
        </>
    );
}

type ListProps = {
    entries: ComunicationData[];
    reader: Reader;
    refresh: () => void;
    expanded?: string;
    compact?: boolean;
    drafts?: NoticeDrafts;
    expand?: (id?: string) => void;
};

function CreateNotice({ classid }: { classid: string }) {
    const { serverReachable } = useNetworkContext();
    const canQueue = useCanQueue();
    return (
        <Action label={t("create.title")} primary icon="add-circle-outline" disabled={!serverReachable && !canQueue}
            onPress={() => router.push({ pathname: "/modal/comunication/[action]", params: { action: "create", classid } })} />
    );
}

// Registry has addressable detail pages. In Messages, open the same notice
// under its title so search, scroll position and the class tabs stay put.
export function NoticeList({ entries, reader, refresh, expanded, expand, drafts, compact }: ListProps) {
    const [query, setQuery] = useState("");
    const { classid, teacher, name } = reader;
    const visible = searchNotices(entries, query);
    const controls = (
        <>
            {(teacher || !expand) && (
                <Row>
                    {teacher && <CreateNotice classid={classid} />}
                    {!expand && <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />}
                </Row>
            )}
            {(entries.length > 4 || !!query) && <Field label={i18n.t("commonActions.search")} value={query} onChangeText={setQuery} />}
            {!visible.length && <Note>{entries.length ? i18n.t("commonActions.noResults") : t("warn.nocomunications.text")}</Note>}
            {visible.map(post => {
                const open = expanded === post._id;
                return (
                    <View key={post._id}>
                        <OptionLine title={post.title} detail={details(post)} expanded={expand ? open : undefined}
                            icon={post.requiresConfirmation ? "chatbox-outline" : "document-text-outline"}
                            onPress={() => expand ? expand(open ? undefined : post._id)
                                : router.push({ pathname: "/registry/comunications/[id]", params: { id: post._id } })} />
                        {expand && open && (
                            <Reveal style={{ gap: 12, paddingVertical: 8 }}>
                                <NoticeDetail notice={post} reader={reader} refresh={refresh} close={() => expand()}
                                    drafts={drafts} compact={compact} />
                            </Reveal>
                        )}
                    </View>
                );
            })}
        </>
    );

    return expand ? controls : <Section title={name} icon="megaphone-outline">{controls}</Section>;
}

const styles = StyleSheet.create({
    board: { width: "100%", maxWidth: 680, alignSelf: "center", gap: 12, padding: 16, paddingBottom: 36 },
    compactAnswer: { minHeight: 52, height: 52 },
});
