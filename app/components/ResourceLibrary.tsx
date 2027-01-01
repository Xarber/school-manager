import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { randomUUID } from "expo-crypto";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager, type SubjectData } from "@/data/datamanager";
import { useSubjectData } from "@/data/SubjectMapContext";
import type { LocalMedia } from "@/data/chatMedia";
import { documentBody, editMaterial, libraryPaths, materialLink, resourceFile, resourceLink } from "@/data/libraryDelivery";
import { usePendingChanges } from "@/data/usePendingChanges";
import { readAccount } from "@/utils/accountStorage";
import { apiFetch } from "@/utils/apiFetch";
import { ApiError, useOfflineDelivery } from "@/utils/useSchoolApi";
import { pickMedia } from "@/utils/localMedia";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { digestBytes, exportFile, linkAddress } from "@/utils/files";
import { Choice, Disclosure } from "./OptionList";
import { PendingRequest } from "./QueuedWork";
import StudyEditor from "./StudyEditor";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";

type Scope = { classid: string; schoolId?: never } | { schoolId: string; classid?: never };
type Category = "document" | "form";
export type Resource = {
    id: string;
    revision: number;
    type: "link" | "file";
    category?: Category;
    subjectid?: string | null;
    recoverable?: boolean;
    title: string;
    description?: string;
    url?: string;
    name?: string;
    size?: number;
    sha256?: string;
    mimetype?: string;
};
type Results = { resources: Resource[]; nextCursor?: string; maxBytes?: number; classMaterials?: boolean };
type SubjectOption = { value: string; title: string };

const t = (key: string) => i18n.t("library." + key);
const formats = new Map([
    ["application/pdf", ".pdf"], ["image/png", ".png"], ["image/jpeg", ".jpg"],
]);

type EditorProps = {
    scope: Scope;
    maxBytes?: number;
    subjects?: SubjectOption[];
    original?: Resource;
    done: () => void;
    cancel: () => void;
};

function Editor({ scope, maxBytes, subjects, original, done, cancel }: EditorProps) {
    const { request, run, error, busy } = useSchoolAction();
    const network = useNetworkContext();
    const saveOffline = useOfflineDelivery();
    const uploadsAllowed = !!maxBytes && (!network.serverReachable || network.uploadsAllowed === true);
    const [category, setCategory] = useState<Category>("document");
    const [subjectid, setSubject] = useState(original?.subjectid ?? "");
    const [title, setTitle] = useState(original?.title ?? "");
    const [description, setDescription] = useState(original?.description ?? "");
    const [url, setUrl] = useState(original?.url ?? "");
    const [file, setFile] = useState<LocalMedia>();
    const [upload, setUpload] = useState(false);
    const retry = useRef<{ key: string; id: string } | undefined>(undefined);
    const active = useRef(false);

    useEffect(() => {
        active.current = true;
        return () => { active.current = false; };
    }, []);
    useEffect(() => () => file?.dispose(), [file]);

    const pick = () => run(async () => {
        const [selected] = await pickMedia("files", 1, [...formats.keys()]);
        if (!selected) return;
        if (!active.current || !maxBytes || selected.size > maxBytes) {
            selected.dispose();
            if (active.current) throw new ApiError(t("tooLarge"), 413);
            return;
        }
        retry.current = undefined;
        setFile(selected);
        if (!title) setTitle(selected.name.slice(0, 100));
    });

    const publish = () => run(async () => {
        const address = linkAddress(url);
        if (upload ? !file || !uploadsAllowed : !address) return;
        const attachment = upload ? file : undefined;
        const path = attachment ? resourceFile : original ? editMaterial : subjects ? materialLink : resourceLink;
        const fields = {
            ...scope, title: title.trim(), description, category,
            ...(!attachment && { url: address?.href }),
            ...(!attachment && subjects && { type: "link", subjectid: subjectid || undefined }),
            ...(original && { materialid: original.id, _revision: original.revision }),
        };
        // A retry after a lost response must refer to the very same document.
        // Changing the file or any submitted field starts a new publication.
        const key = JSON.stringify([path, fields]);
        if (retry.current?.key !== key) retry.current = { key, id: randomUUID() };
        const id = retry.current.id;
        const body = attachment ? documentBody(fields, id, attachment) : { ...fields, _mutation: id };
        try {
            await request(path.slice(5) + (path === materialLink ? "/add" : ""), body);
        } catch (cause) {
            await saveOffline(cause, path.slice(5), fields, id, attachment && [attachment]);
        }
        done();
    }, cause => cause.status === 413 ? t("tooLarge") : undefined);
    return (
        <Section icon="folder-open-outline" title={original ? t("editLink") : t("add")}>
            {!!scope.schoolId && (
                <Row>
                    <Action label={t("document")} disabled={busy} selected={category === "document"} onPress={() => setCategory("document")} />
                    <Action label={t("form")} disabled={busy} selected={category === "form"} onPress={() => setCategory("form")} />
                </Row>
            )}
            {!original && (uploadsAllowed || upload) && (
                <Row>
                    <Action label={t("link")} disabled={busy} selected={!upload} icon="link-outline" onPress={() => setUpload(false)} />
                    <Action label={t("file")} disabled={busy || !uploadsAllowed} selected={upload} icon="attach-outline" onPress={() => setUpload(true)} />
                </Row>
            )}
            {!original && !upload && !!subjects?.length && (
                <Choice title={t("subject")} icon="book-outline" value={subjectid} change={setSubject}
                    options={[{ value: "", title: t("general") }, ...subjects]} disabled={busy} />
            )}
            {upload ? (
                <>
                    <Note>PDF · PNG · JPEG{maxBytes ? " · " + maxBytes / 1048576 + " MB" : ""}</Note>
                    <Action label={file?.name || t("choose")} icon="document-attach-outline" disabled={busy || !uploadsAllowed} onPress={pick} />
                    {!uploadsAllowed && <Note alert>{i18n.t("commonActions.unavailable")}</Note>}
                </>
            ) : <Field label={t("url")} value={url} onChangeText={setUrl}
                editable={!busy} maxLength={2048} autoCapitalize="none" autoCorrect={false} keyboardType="url" />}
            <Field label={i18n.t("commonActions.title")} value={title} onChangeText={setTitle} editable={!busy} maxLength={100} />
            <Field label={i18n.t("commonActions.description")} value={description}
                onChangeText={setDescription} editable={!busy} multiline maxLength={4000} />
            {network.serverReachable === false && <Note>{i18n.t("accountSync.queueHint")}</Note>}
            {!!error && <Note alert>{error}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={cancel} disabled={busy} />
                <Action label={i18n.t(original ? "commonActions.save" : "school.publish")}
                    icon={original ? "checkmark-outline" : "cloud-upload-outline"} primary busy={busy} onPress={publish}
                    disabled={!title.trim() || (upload ? !file || !uploadsAllowed : !linkAddress(url))} />
            </Row>
        </Section>
    );
}

type Extracted = { text: string; truncated: boolean };

function StudyDocument({ scope, item }: { scope: Scope; item: Resource }) {
    const { run, busy, error, request } = useSchoolAction();
    const [extracted, setExtracted] = useState<Extracted>();
    const extract = () => run(async () => {
        const result = await request<Extracted>("resources/text", { ...scope, id: item.id, revision: item.revision });
        setExtracted(result);
    }, cause => cause.status === 422 ? i18n.t("study.noText") : undefined);
    if (!extracted) {
        return (
            <>
                <Action label={i18n.t("study.fromPdf")} icon="reader-outline" busy={busy} onPress={extract} />
                {!!error && <Note alert>{error}</Note>}
            </>
        );
    }
    return (
        <>
            {extracted.truncated && <Note alert>{i18n.t("study.truncated")}</Note>}
            <StudyEditor source={{ classid: scope.classid || "", title: item.title, notes: extracted.text }} />
        </>
    );
}

type LibraryProps = Scope & { canEdit: boolean; refreshSchool?: () => void; resourceId?: string };

export default function ResourceLibrary({ canEdit, refreshSchool, resourceId, ...scope }: LibraryProps) {
    const account = useAccountData().data;
    const { serverPath, serverReachable } = useNetworkContext();
    const [selected, setSelected] = useState(resourceId);
    const first = useSchoolQuery<Results>("resources/list", { ...scope, resourceId: selected });
    const [pages, setPages] = useState<{ first: Results; rest: Results }>();
    // Keep an open form on its original route while connectivity changes.
    // A cold offline start only has the class link editor, never file access.
    const [editor, setEditor] = useState<Pick<EditorProps, "original" | "maxBytes"> & { materials: boolean }>();
    const offline = serverReachable === false || first.temporary;
    const supportsMaterials = editor?.materials ?? Boolean(scope.classid && (first.data?.classMaterials ?? offline));
    const start = (original?: Resource) => setEditor({ original, materials: supportsMaterials, maxBytes: first.data?.maxBytes });
    const { subjects }: { subjects: SubjectData[] } = useSubjectData(supportsMaterials);
    const subjectOptions = supportsMaterials ? subjects.map(subject => ({ value: subject._id, title: subject.name })) : undefined;
    const names = new Map(subjectOptions?.map(subject => [subject.value, subject.title]));
    const [filter, setFilter] = useState("");
    const { run, busy, error, request } = useSchoolAction();
    const school = scope.schoolId;
    const queue = usePendingChanges();
    const pending = queue?.changes.filter(item => item.submission && libraryPaths.has(item.path) &&
        (school ? item.body.schoolId === school : item.body.classid === scope.classid)) ?? [];
    const previous = useRef(0);
    const { reload } = first;
    useEffect(() => {
        if (!queue || queue.failed) return;
        if (previous.current > pending.length) reload();
        previous.current = pending.length;
    }, [queue, pending.length, reload]);
    const rest = pages && pages.first === first.data ? pages.rest : undefined;
    const cursor = selected ? undefined : rest ? rest.nextCursor : first.data?.nextCursor;
    const items = [...(first.data?.resources ?? []), ...(rest?.resources ?? [])];
    const visible = [...new Map(items.map(item => [item.id, item])).values()].filter(item =>
        selected ? item.id === selected : [item.title, item.description, item.name, names.get(item.subjectid || "")].join(" ")
            .toLocaleLowerCase().includes(filter.toLocaleLowerCase().trim()),
    );

    const loadMore = () => run(async () => {
        if (!first.data || !cursor) return;
        const result = await request<Results>("resources/list", { ...scope, cursor });
        setPages({ first: first.data, rest: { ...result, resources: [...(rest?.resources ?? []), ...result.resources] } });
    });
    const remove = (resource: Resource) => run(async () => {
        await request("resources/delete", { ...scope, id: resource.id, revision: resource.revision });
        setSelected(undefined);
        first.reload();
    });
    const open = (resource: Resource) => run(async () => {
        if (resource.type === "link") {
            const link = linkAddress(resource.url || "");
            if (!link) throw new ApiError(t("failed"), 0);
            await Linking.openURL(link.href);
            return;
        }
        const target = school ? "school/" + school : scope.classid;
        const format = resource.mimetype || "";
        const extension = format === "video/mp4" ? ".mp4" : formats.get(format);
        if (!serverPath || !extension || !resource.sha256) throw new ApiError(t("failed"), 0);
        const response = await apiFetch(serverPath + "/api/resources/" + target + "/" + encodeURIComponent(resource.id) + "/download", {
            headers: { Authorization: "Bearer " + account.token },
        });
        if (!response.ok) throw new ApiError(t("failed"), response.status);
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength !== resource.size || await digestBytes(bytes) !== resource.sha256) {
            throw new ApiError(t("integrity"), 0);
        }
        if ((await readAccount(DataManager.accountData.app)).token !== account.token) return;
        const base = (resource.name || resource.title).replace(/\.[^.]*$/, "").slice(0, 112);
        await exportFile(bytes, format, base + extension);
    });

    if (editor && canEdit) return (
        <Editor scope={scope} maxBytes={first.data?.maxBytes ?? editor.maxBytes} subjects={subjectOptions}
            original={editor.original}
            cancel={() => setEditor(undefined)} done={() => { setEditor(undefined); first.reload(); }} />
    );
    return (
        <>
            <Section icon="folder-open-outline" title={school ? i18n.t("school.documents") : t("title")}>
                <Row>
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline"
                        onPress={() => { refreshSchool?.(); first.reload(); }} />
                    {selected && <Action label={t("all")} icon="list-outline" onPress={() => setSelected(undefined)} />}
                    {canEdit && !selected && <Action label={t("add")} primary icon="add-outline"
                        disabled={!first.data && !offline} onPress={() => start()} />}
                </Row>
                {!!pending.length && (
                    <Disclosure title={i18n.t("accountSync.pending") + " · " + pending.length}
                        detail={i18n.t("accountSync." + (pending.some(item => item.issue) ? "attention" : "waiting"))}
                        icon="cloud-upload-outline">
                        {pending.map(item => (
                            <Section key={item.id} title={String(item.body.title)}>
                                <PendingRequest item={item} conflict={i18n.t("accountSync.conflict")}
                                    description={String(item.attachments?.[0]?.name ?? item.body.url)} />
                            </Section>
                        ))}
                    </Disclosure>
                )}
                {!selected && items.length > 0 && <Field label={i18n.t("commonActions.search")} value={filter} onChangeText={setFilter} />}
                <QueryStatus query={first} />
                {!!error && <Note alert>{error}</Note>}
                {first.data && !visible.length && <Note>{selected ? i18n.t("study.missing") : items.length ? i18n.t("commonActions.noResults") : t("empty")}</Note>}
            </Section>
            {visible.map(item => (
                <Section key={item.id + ":" + item.revision}>
                    <Disclosure keepDraft initial={!!selected} title={item.title} icon={item.type === "link" ? "link-outline" : "document-outline"}
                        detail={[school && t(item.category || "document"), names.get(item.subjectid || ""),
                            item.type === "link" && linkAddress(item.url || "")?.host,
                            item.size && Math.ceil(item.size / 1024) + " KB"].filter(Boolean).join(" · ")}>
                        {!!item.description && <Note>{item.description}</Note>}
                        <Row>
                            <Action label={item.type === "file" ? t("download") : t("open")} disabled={busy}
                                icon={item.type === "file" ? "download-outline" : "open-outline"} onPress={() => open(item)} />
                            {canEdit && item.recoverable && (
                                <Action label={t("editLink")} icon="pencil-outline" onPress={() => start(item)}
                                    disabled={busy || pending.some(change => change.body.materialid === item.id)} />
                            )}
                            {canEdit && <ConfirmAction label={i18n.t("commonActions.remove")} danger
                                prompt={item.recoverable ? i18n.t("trash.itemPrompt", { name: item.title }) : t("remove")}
                                onPress={() => remove(item)} icon="trash-outline" disabled={busy} />}
                        </Row>
                        {item.mimetype === "application/pdf" && <StudyDocument scope={scope} item={item} />}
                    </Disclosure>
                </Section>
            ))}
            {!!cursor && <Action label={t("more")} onPress={loadMore} busy={busy} />}
        </>
    );
}
