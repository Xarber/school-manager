import { useEffect, useRef, useState } from "react";
import { ActivityIndicator } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { categories, duplicate, Idea, ideaMarkdown, initialFilter, revise, Status, statuses, visibleIdeas } from "@/data/ideas";
import { Collection, ideasKey, readIdeas, saveIdeas, StaleCollection } from "@/data/ideaStorage";
import { releaseHistory } from "@/data/releaseHistory";
import { shareIdeas } from "@/utils/ideaFiles";
import { Action, ConfirmAction, Field, Note, Page, Row, Section } from "./SchoolControls";
import { Choice, Disclosure, OptionLine } from "./OptionList";
import { CopyText } from "./ServerSwitcher";
import IdeaEditor, { optionsFor } from "./IdeaEditor";
import IdeaTransfer from "./IdeaTransfer";

const t = (key: string) => i18n.t("ideas." + key);
const common = (key: string) => i18n.t("commonActions." + key);
const icons = {
    feature: "bulb-outline", improvement: "trending-up-outline", bug: "bug-outline",
    design: "color-palette-outline", performance: "speedometer-outline", other: "bookmark-outline",
} as const;

function IdeaDetails({ item }: { item: Idea }) {
    const release = item.status === "implemented" && releaseHistory.find(entry => entry.version === item.version);
    return (
        <>
            <Note>{t(item.category)} · {t(item.priority)} · {new Date(item.updated).toLocaleString(i18n.locale)}</Note>
            {!!item.description && <Note>{item.description}</Note>}
            {!!item.steps && <Disclosure title={t("steps")}><Note>{item.steps}</Note></Disclosure>}
            <Disclosure title={t("history")} icon="time-outline">
                {item.history.map((change, index) => (
                    <Note key={index}>{new Date(change.at).toLocaleString(i18n.locale)} · {t(change.status)}
                        {change.reference ? " · " + change.reference + " · " + change.version : ""}
                    </Note>
                ))}
            </Disclosure>
            {release && <Action label={t("viewRelease")} icon="book-outline" onPress={() =>
                router.push({ pathname: "/profile/settings/[page]", params: { page: "changelog-" + release.identity } })} />}
        </>
    );
}

function IdeasList({ storage, connected }: { storage: string; connected: boolean }) {
    const [collection, setCollection] = useState<Collection>();
    const [readError, setReadError] = useState(false);
    const [reload, setReload] = useState(0);
    const [editing, setEditing] = useState<Idea | "new">();
    const [transfer, setTransfer] = useState(false);
    const [filter, setFilter] = useState(initialFilter);
    const [selected, setSelected] = useState<string[]>();
    const [status, setStatus] = useState<Status>("pending");
    const [limit, setLimit] = useState(30);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [notice, setNotice] = useState("");
    const writing = useRef(false);

    useEffect(() => {
        let active = true;
        void readIdeas(storage).then(result => {
            if (active) {
                setCollection(result);
                setReadError(false);
                setMessage("");
            }
        }, () => { if (active) setReadError(true); });
        return () => { active = false; };
    }, [storage, reload]);

    const ideas = collection?.ideas || [];
    const results = visibleIdeas(ideas, filter);
    const picked = ideas.filter(item => selected?.includes(item.id));
    const submit = async (next: () => Idea[]) => {
        if (!collection || writing.current) return false;
        writing.current = true;
        setBusy(true);
        setMessage("");
        setNotice("");
        try {
            setCollection(await saveIdeas(collection, next()));
            setEditing(undefined);
            setSelected(undefined);
            setNotice(common("saved"));
            return true;
        } catch (error) {
            const stale = error instanceof StaleCollection;
            setReadError(stale);
            setMessage(t(stale ? "stale" : "saveError"));
            return false;
        } finally {
            writing.current = false;
            setBusy(false);
        }
    };
    const share = (rows: Idea[]) => shareIdeas(rows).catch(() => setMessage(common("error")));
    const remove = (rows: Idea[]) => submit(() => ideas.filter(item => !rows.includes(item)));

    if (readError) return (
        <Section>
            <Note alert>{message || t("readError")}</Note>
            <Action label={common("refresh")} onPress={() => {
                setEditing(undefined);
                setTransfer(false);
                setSelected(undefined);
                setReload(value => value + 1);
            }} />
        </Section>
    );
    if (!collection) return <ActivityIndicator />;
    const error = message && <Note alert>{message}</Note>;
    if (editing) {
        const previous = editing === "new" ? undefined : editing;
        return (
            <>
                {error}
                <IdeaEditor item={previous} busy={busy} cancel={() => { setEditing(undefined); setMessage(""); }}
                    save={fields => submit(() => {
                        const idea = revise(fields, previous);
                        return previous ? ideas.map(item => item === previous ? idea : item) : [idea, ...ideas];
                    })} />
            </>
        );
    }
    if (transfer) return (
        <>
            {error}
            <IdeaTransfer ideas={ideas} connected={connected} apply={next => submit(() => next)}
                close={count => {
                    setTransfer(false);
                    if (count !== undefined) setNotice(i18n.t("ideas.result", { count }));
                }} />
        </>
    );

    return (
        <>
            <Section title={t("title") + " · " + ideas.length} icon="bulb-outline">
                {error}
                {!!notice && <Note>{notice}</Note>}
                {!selected && (
                    <Row>
                        <Action primary label={t("add")} icon="add-outline" onPress={() => setEditing("new")} />
                        <Action label={t("tools")} icon="swap-horizontal-outline" onPress={() => setTransfer(true)} />
                    </Row>
                )}
                {!!ideas.length && <>
                    <Field label={common("search")} value={filter.text} maxLength={160}
                        onChangeText={text => setFilter({ ...filter, text })} />
                    <Disclosure title={t("filters")} icon="options-outline">
                        <Choice title={t("category")} value={filter.category} options={optionsFor(["all", ...categories] as const)}
                            change={category => setFilter({ ...filter, category })} />
                        <Choice title={t("status")} value={filter.status} options={optionsFor(["all", ...statuses] as const)}
                            change={value => setFilter({ ...filter, status: value })} />
                        <Choice title={t("sort")} value={filter.sort}
                            options={optionsFor(["updated", "created", "priority", "title"] as const)}
                            change={sort => setFilter({ ...filter, sort })} />
                    </Disclosure>
                    {!selected && <Action label={t("select")} icon="checkbox-outline" onPress={() => setSelected([])} />}
                </>}
                {!!selected && <>
                    <Note strong>{t("selected")} · {picked.length}</Note>
                    <Action label={common("cancel")} disabled={busy} onPress={() => setSelected(undefined)} />
                    {!!picked.length && <>
                        <Choice title={t("applyStatus")} value={status}
                            options={optionsFor(statuses.filter(value => value !== "implemented"))} change={setStatus} />
                        <Action label={t("apply")} primary busy={busy}
                            onPress={() => submit(() => ideas.map(item => picked.includes(item) ? revise({ ...item, status }, item) : item))} />
                        <Action label={common("share")} icon="share-outline" onPress={() => share(picked)} />
                        <ConfirmAction label={common("remove")} prompt={t("remove")} danger disabled={busy}
                            icon="trash-outline" onPress={() => remove(picked)} />
                    </>}
                </>}
            </Section>
            <Section>
                {!results.length && <Note>{ideas.length ? common("noResults") : t("empty")}</Note>}
                {results.slice(0, limit).map(item => {
                    const summary = { title: item.title, detail: t(item.status) + " · " + t(item.priority), icon: icons[item.category] };
                    const checked = selected?.includes(item.id);
                    return selected ? (
                        <OptionLine key={item.id} {...summary} checked={checked} disabled={busy}
                            onPress={() => setSelected(checked ? selected.filter(id => id !== item.id) : [...selected, item.id])} />
                    ) : (
                        <Disclosure key={item.id} {...summary}>
                            <IdeaDetails item={item} />
                            <Action label={common("edit")} icon="create-outline" onPress={() => setEditing(item)} />
                            <Disclosure title={t("manage")} icon="ellipsis-horizontal">
                                <Action label={t("duplicate")} disabled={busy} onPress={() => submit(() => [duplicate(item), ...ideas])} />
                                <CopyText value={ideaMarkdown([item])} label={t("copy")} />
                                <Action label={common("share")} icon="share-outline" onPress={() => share([item])} />
                                <ConfirmAction label={common("remove")} prompt={t("remove")} icon="trash-outline"
                                    danger disabled={busy} onPress={() => remove([item])} />
                            </Disclosure>
                        </Disclosure>
                    );
                })}
                {results.length > limit && <Action label={t("more")} onPress={() => setLimit(limit + 30)} />}
            </Section>
        </>
    );
}

export default function DeveloperIdeas() {
    const account = useAccountData();
    const key = ideasKey(account.data);
    return (
        <Page title={t("title")}>
            {account.loading ? <ActivityIndicator /> :
                <IdeasList key={key} storage={key} connected={account.data.xcenter && account.data.active} />}
        </Page>
    );
}
