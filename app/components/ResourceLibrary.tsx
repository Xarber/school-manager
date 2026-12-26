import { useState } from "react";
import { Linking, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { readAccount } from "@/utils/accountStorage";
import { apiFetch } from "@/utils/apiFetch";
import { ApiError } from "@/utils/useSchoolApi";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { digestBytes, exportFile, linkAddress } from "@/utils/files";
import { Disclosure } from "./OptionList";
import StudyEditor from "./StudyEditor";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";

type Scope = { classid: string; schoolId?: never } | { schoolId: string; classid?: never };
type Category = "document" | "form";
export type Resource = {
    id: string;
    revision: number;
    type: "link" | "file";
    category?: Category;
    title: string;
    description?: string;
    url?: string;
    name?: string;
    size?: number;
    sha256?: string;
    mimetype?: string;
};
type Results = { resources: Resource[]; nextCursor?: string; maxBytes?: number };

const t = (key: string) => i18n.t("library." + key);
const formats = new Map([
    ["application/pdf", ".pdf"], ["image/png", ".png"], ["image/jpeg", ".jpg"],
]);

function Editor({ scope, maxBytes, done, cancel }: {
    scope: Scope; maxBytes?: number; done: () => void; cancel: () => void;
}) {
    const { request, run, error, busy } = useSchoolAction();
    const network = useNetworkContext();
    const [category, setCategory] = useState<Category>("document");
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [url, setUrl] = useState("");
    const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset>();
    const [upload, setUpload] = useState(false);
    const [mutation, setMutation] = useState(() => randomUUID());

    const pick = () => run(async () => {
        const result = await DocumentPicker.getDocumentAsync({
            type: [...formats.keys()], multiple: false, copyToCacheDirectory: true, base64: false,
        });
        if (result.canceled) return;
        const selected = result.assets[0];
        if (maxBytes && selected.size && selected.size > maxBytes) throw new ApiError(t("tooLarge"), 413);
        setMutation(randomUUID());
        setFile(selected);
        if (!title) setTitle(selected.name.slice(0, 100));
    });

    const publish = () => run(async () => {
        const fields = { ...scope, _mutation: mutation, title: title.trim(), description, category };
        if (upload && file) {
            const body = new FormData();
            for (const [key, value] of Object.entries(fields)) body.append(key, value);
            if (Platform.OS === "web") {
                if (!file.file) throw new ApiError(t("failed"), 0);
                body.append("file", file.file);
            } else {
                // React Native FormData resolves a content URI in the native adapter.
                body.append("file", { uri: file.uri, name: file.name, type: file.mimeType || "application/octet-stream" } as unknown as Blob);
            }
            await request("resources/file", body);
        } else {
            await request("resources/link", { ...fields, url: linkAddress(url)?.href });
        }
        done();
    }, cause => cause.status === 413 ? t("tooLarge") : undefined);
    return (
        <Section icon="folder-open-outline" title={t("add")}>
            {!!scope.schoolId && (
                <Row>
                    <Action label={t("document")} selected={category === "document"} onPress={() => setCategory("document")} />
                    <Action label={t("form")} selected={category === "form"} onPress={() => setCategory("form")} />
                </Row>
            )}
            <Row>
                <Action label={t("link")} selected={!upload} icon="link-outline" onPress={() => setUpload(false)} />
                {network.uploadsAllowed && <Action label={t("file")} selected={upload} icon="attach-outline" onPress={() => setUpload(true)} />}
            </Row>
            {upload ? (
                <>
                    <Note>PDF · PNG · JPEG{maxBytes ? " · " + maxBytes / 1048576 + " MB" : ""}</Note>
                    <Action label={file?.name || t("choose")} icon="document-attach-outline" disabled={busy} onPress={pick} />
                </>
            ) : <Field label={t("url")} value={url} onChangeText={setUrl}
                maxLength={2048} autoCapitalize="none" autoCorrect={false} keyboardType="url" />}
            <Field label={i18n.t("commonActions.title")} value={title} onChangeText={setTitle} maxLength={100} />
            <Field label={i18n.t("commonActions.description")} value={description}
                onChangeText={setDescription} multiline maxLength={4000} />
            {!!error && <Note alert>{error}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={cancel} disabled={busy} />
                <Action label={i18n.t("school.publish")} icon="cloud-upload-outline" primary busy={busy} onPress={publish}
                    disabled={!title.trim() || (upload ? !file || !network.uploadsAllowed : !linkAddress(url))} />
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

type LibraryProps = Scope & { canEdit: boolean; refreshSchool?: () => void };

export default function ResourceLibrary({ canEdit, refreshSchool, ...scope }: LibraryProps) {
    const account = useAccountData().data;
    const { serverPath } = useNetworkContext();
    const first = useSchoolQuery<Results>("resources/list", scope);
    const [pages, setPages] = useState<{ first: Results; rest: Results }>();
    const [adding, setAdding] = useState(false);
    const [filter, setFilter] = useState("");
    const { run, busy, error, request } = useSchoolAction();
    const school = scope.schoolId;
    const rest = pages && pages.first === first.data ? pages.rest : undefined;
    const cursor = rest ? rest.nextCursor : first.data?.nextCursor;
    const items = [...(first.data?.resources ?? []), ...(rest?.resources ?? [])];
    const visible = [...new Map(items.map(item => [item.id, item])).values()].filter(item =>
        [item.title, item.description, item.name].join(" ").toLowerCase().includes(filter.toLowerCase().trim()),
    );

    const loadMore = () => run(async () => {
        if (!first.data || !cursor) return;
        const result = await request<Results>("resources/list", { ...scope, cursor });
        setPages({ first: first.data, rest: { ...result, resources: [...(rest?.resources ?? []), ...result.resources] } });
    });
    const remove = (resource: Resource) => run(async () => {
        await request("resources/delete", { ...scope, id: resource.id, revision: resource.revision });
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

    if (adding && canEdit) return (
        <Editor scope={scope} maxBytes={first.data?.maxBytes}
            cancel={() => setAdding(false)} done={() => { setAdding(false); first.reload(); }} />
    );
    return (
        <>
            <Section icon="folder-open-outline" title={school ? i18n.t("school.documents") : t("title")}>
                <Row>
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline"
                        onPress={() => { refreshSchool?.(); first.reload(); }} />
                    {canEdit && <Action label={t("add")} primary icon="add-outline" onPress={() => setAdding(true)} />}
                </Row>
                {items.length > 0 && <Field label={i18n.t("commonActions.search")} value={filter} onChangeText={setFilter} />}
                <QueryStatus query={first} />
                {!!error && <Note alert>{error}</Note>}
                {first.data && !visible.length && <Note>{items.length ? i18n.t("commonActions.noResults") : t("empty")}</Note>}
            </Section>
            {visible.map(item => (
                <Section key={item.id + ":" + item.revision}>
                    <Disclosure keepDraft title={item.title} icon={item.type === "link" ? "link-outline" : "document-outline"}
                        detail={[school && t(item.category || "document"), item.type === "link" && linkAddress(item.url || "")?.host,
                            item.size && Math.ceil(item.size / 1024) + " KB"].filter(Boolean).join(" · ")}>
                        {!!item.description && <Note>{item.description}</Note>}
                        <Row>
                            <Action label={item.type === "file" ? t("download") : t("open")} disabled={busy}
                                icon={item.type === "file" ? "download-outline" : "open-outline"} onPress={() => open(item)} />
                            {canEdit && <ConfirmAction label={i18n.t("commonActions.remove")} danger prompt={t("remove")}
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
