import { useEffect, useRef, useState } from "react";
import i18n from "@/constants/i18n";
import { compareIdeas, Decision, Idea, mergeIdeas, validateIdeas } from "@/data/ideas";
import { useSchoolApi } from "@/utils/useSchoolApi";
import { chooseIdeas, shareIdeas } from "@/utils/ideaFiles";
import { Action, ConfirmAction, Note, Row, Section } from "./SchoolControls";
import { Choice, Disclosure } from "./OptionList";

const t = (key: string) => i18n.t("ideas." + key);
const common = (key: string) => i18n.t("commonActions." + key);
type Copy = { idea: Idea; revision: number };
type Review = { mode: "import" | "backup" | "restore" | "remote"; copies: Copy[] };
type Props = {
    ideas: Idea[];
    connected: boolean;
    close: (count?: number) => void;
    apply: (next: Idea[]) => Promise<boolean>;
};

function Preview({ label, item }: { label: string; item: Idea }) {
    return (
        <Disclosure title={label} detail={item.title}>
            <Note>{t(item.status)} · {t(item.category)} · {t(item.priority)}</Note>
            <Note>{new Date(item.updated).toLocaleString(i18n.locale)}</Note>
            {!!item.description && <Note>{item.description}</Note>}
            {!!item.steps && <Note>{item.steps}</Note>}
            {!!item.reference && <Note>{item.reference} · {item.version}</Note>}
        </Disclosure>
    );
}

export default function IdeaTransfer({ ideas, connected, close, apply }: Props) {
    const api = useSchoolApi();
    const [review, setReview] = useState<Review>();
    const [choices, setChoices] = useState<Record<string, Decision>>({});
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const operation = useRef<AbortController | null>(null);
    useEffect(() => () => operation.current?.abort(), []);

    const run = async (task: (signal: AbortSignal) => Promise<void>, failure: string) => {
        if (operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setMessage("");
        setBusy(true);
        try {
            await task(controller.signal);
        } catch {
            if (!controller.signal.aborted) setMessage(failure);
        } finally {
            operation.current = null;
            setBusy(false);
        }
    };
    const prepare = (mode: Review["mode"]) => run(async signal => {
        setChoices({});
        if (mode === "import") {
            const incoming = await chooseIdeas();
            if (incoming) setReview({ mode, copies: incoming.map(idea => ({ idea, revision: 0 })) });
            return;
        }
        const { data } = await api<{ data: Copy[] }>("ideas", null, signal);
        const normalized = validateIdeas(data.map(row => row.idea));
        setReview({ mode, copies: data.map((row, i) => ({ idea: normalized[i], revision: row.revision })) });
    }, t(mode === "import" ? "importError" : "syncError"));

    const upload = review?.mode === "backup";
    const remote = review?.copies.map(item => item.idea) || [];
    const current = upload ? remote : ideas;
    const incoming = upload ? ideas : remote;
    const { additions, conflicts, identical } = compareIdeas(current, incoming);
    const changed = additions.length + conflicts.filter(row => choices[row.incoming.id] && choices[row.incoming.id] !== "keep").length;

    const commit = () => run(async signal => {
        const merged = mergeIdeas(current, incoming, choices);
        if (!upload) {
            if (await apply(merged)) close(changed);
            return;
        }
        const versions = new Map(review?.copies.map(row => [row.idea.id, row.revision]));
        const saved = new Set(current);
        let count = 0;
        for (const idea of merged) {
            if (saved.has(idea) || signal.aborted) continue;
            try {
                await api("ideas/save", { idea, revision: versions.get(idea.id) || 0 }, signal);
                count++;
            } catch {
                setReview(undefined);
                setMessage(i18n.t("ideas.incomplete", { count }));
                return;
            }
        }
        close(count);
    }, t("saveError"));

    const remove = (copy: Copy) => run(async signal => {
        if (!review) return;
        await api("ideas/remove", { id: copy.idea.id, revision: copy.revision }, signal);
        setReview({ ...review, copies: review.copies.filter(row => row !== copy) });
    }, t("syncError"));

    return (
        <>
            <Section title={t(review ? review.mode : "tools")} icon="swap-horizontal-outline">
                <Action label={common("back")} icon="arrow-back-outline" disabled={busy}
                    onPress={() => review ? setReview(undefined) : close()} />
                {!!message && <Note alert>{message}</Note>}
                {!review && <>
                    <Note>{t("local")}</Note>
                    <Action label={t("export")} primary icon="download-outline" disabled={busy}
                        onPress={() => run(() => shareIdeas(ideas), common("error"))} />
                    <Action label={t("markdown")} icon="document-text-outline" disabled={busy || !ideas.length}
                        onPress={() => run(() => shareIdeas(ideas, true), common("error"))} />
                    <Action label={t("import")} icon="folder-open-outline" busy={busy} onPress={() => prepare("import")} />
                </>}
                {review?.mode === "remote" && <>
                    {!review.copies.length && <Note>{t("empty")}</Note>}
                    {review.copies.map(copy => (
                        <Disclosure key={copy.idea.id} title={copy.idea.title} detail={t(copy.idea.status)}>
                            <Preview label={t("existing")} item={copy.idea} />
                            <ConfirmAction danger icon="trash-outline" label={common("remove")} prompt={t("erase")}
                                onPress={() => remove(copy)} disabled={busy} />
                        </Disclosure>
                    ))}
                </>}
                {review && review.mode !== "remote" && <>
                    <Note>{t("new")} · {additions.length}   {t("same")} · {identical}   {t("conflicts")} · {conflicts.length}</Note>
                    {!!additions.length && <Disclosure title={t("new")} icon="add-circle-outline">
                        {additions.map(item => <Preview key={item.id} label={item.title} item={item} />)}
                    </Disclosure>}
                    {conflicts.map(row => (
                        <Disclosure key={row.current.id} title={row.incoming.title} icon="git-compare-outline"
                            detail={t(choices[row.incoming.id] || "keep")}>
                            <Preview label={t("existing")} item={row.current} />
                            <Preview label={t("incoming")} item={row.incoming} />
                            <Choice<Decision> value={choices[row.incoming.id] || "keep"} title={t("choice")}
                                options={choicesList()} change={value => setChoices({ ...choices, [row.incoming.id]: value })}
                                disabled={busy} />
                        </Disclosure>
                    ))}
                    {upload && <Note>{t("shared")}</Note>}
                    <Action label={t("apply") + " · " + changed} primary icon="checkmark-outline"
                        onPress={commit} disabled={!changed} busy={busy} />
                </>}
            </Section>
            {!review && connected && (
                <Section title={t("cloud")} icon="cloud-outline">
                    <Note>{t("shared")}</Note>
                    <Row>
                        <Action label={t("backup")} icon="cloud-upload-outline" disabled={busy || !ideas.length}
                            onPress={() => prepare("backup")} />
                        <Action label={t("restore")} icon="cloud-download-outline" disabled={busy}
                            onPress={() => prepare("restore")} />
                    </Row>
                    <Action label={t("remote")} disabled={busy} onPress={() => prepare("remote")} />
                </Section>
            )}
        </>
    );
}

function choicesList() {
    return (["keep", "replace", "both"] as const).map(value => ({ value, title: t(value) }));
}
