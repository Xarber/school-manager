import { useState } from "react";
import i18n from "@/constants/i18n";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Disclosure } from "./OptionList";
import ArchiveRemoval from "./ArchiveRemoval";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";

const t = (key: string) => i18n.t("management." + key);
const sections = [
    ["requests", "school-outline"], ["accounts", "people-outline"], ["schools", "business-outline"],
    ["classes", "library-outline"], ["feedback", "chatbubble-outline"],
] as const;
type Kind = typeof sections[number][0];
type Assignment = "rainbow" | "redgradient" | null;
type Entry = {
    assignedTheme?: Assignment;
    themeRevision?: number;
    id: string;
    revision: number;
    name: string;
    detail?: string;
    role?: string;
    disabled?: boolean;
    archived?: boolean;
    canErase?: boolean;
    erasing?: boolean;
    resolved?: boolean;
};

function actions(kind: Kind, entry: Entry) {
    if (entry.erasing) return [];
    switch (kind) {
        case "requests": return entry.disabled ? [] : ["approve", "reject"];
        case "accounts": return entry.role === "admin" ? [] : [entry.disabled ? "enable" : "disable"];
        case "feedback": return [entry.resolved ? "reopen" : "resolve"];
        default: return [entry.archived ? "restore" : "archive"];
    }
}

function Directory({ kind }: { kind: Kind }) {
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [limit, setLimit] = useState(20);
    const [notice, setNotice] = useState("");
    const list = useSchoolQuery<{ data: Entry[] }>("management/directory", { kind, query });
    const { request, run, error, busy, clear } = useSchoolAction();
    const update = (entry: Entry, action: string) => run(async () => {
        setNotice("");
        await request("management/action", { kind, id: entry.id, revision: entry.revision, action });
        setNotice(i18n.t("commonActions.saved"));
        list.reload();
    }, cause => cause.status === 409 ? t("conflict") : undefined);
    const assignTheme = (entry: Entry, theme: Assignment) => run(async () => {
        setNotice("");
        const { id, revision, themeRevision } = entry;
        await request("management/theme", { id, revision, themeRevision, theme });
        setNotice(i18n.t("commonActions.saved"));
        list.reload();
    }, cause => {
        if (cause.code === "RAINBOW_IN_USE") return t("theme.taken");
        if (cause.status === 409) return t("conflict");
    });
    const filter = () => {
        setLimit(20);
        clear();
        setNotice("");
        if (query === search.trim()) list.reload();
        else setQuery(search.trim());
    };

    return (
        <>
            <Section title={t(kind)}>
                <Field label={t("filter")} maxLength={100} value={search} onChangeText={setSearch}
                    onSubmitEditing={filter} returnKeyType="search" autoCapitalize="none" />
                <Row>
                    <Action label={i18n.t("commonActions.search")} icon="search-outline" primary onPress={filter}
                        disabled={list.loading || busy} />
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={list.reload}
                        disabled={list.loading || busy} />
                </Row>
                {!!notice && <Note strong>{notice}</Note>}
                {!!error && <Note alert>{error}</Note>}
                <QueryStatus query={list} />
                {list.data?.data.length === 0 && <Note>{t("empty")}</Note>}
            </Section>
            {list.data?.data.slice(0, limit).map(entry => (
                <Section key={[entry.id, entry.revision, entry.themeRevision].join(":")} title={kind === "feedback" ? t(entry.name) : entry.name}>
                    {!!entry.detail && <Note>{entry.detail}</Note>}
                    {!!entry.role && <Note>{t(entry.role)}</Note>}
                    {entry.disabled && <Note strong>{t("disabled")}</Note>}
                    {entry.archived && <Note strong>{t("archived")}</Note>}
                    {entry.resolved && <Note strong>{t("resolved")}</Note>}
                    {kind === "accounts" && entry.themeRevision !== undefined && (!entry.disabled || entry.assignedTheme) && (
                        <Disclosure title={t("theme.title")} icon="color-palette-outline"
                            detail={t("theme." + (entry.assignedTheme || "none"))}>
                            {(["redgradient", "rainbow", null] as const).map(value => {
                                if (value === entry.assignedTheme || (entry.disabled && value)) return null;
                                const key = value || "clear";
                                return <ConfirmAction key={key} label={t("theme." + key)}
                                    prompt={i18n.t("management.theme." + key + "Prompt", { name: entry.name })}
                                    disabled={list.loading || busy} onPress={() => assignTheme(entry, value)} />;
                            })}
                        </Disclosure>
                    )}
                    {(kind === "classes" || kind === "schools") && entry.archived && entry.canErase ? (
                        <ArchiveRemoval kind={kind} entry={entry} disabled={list.loading || busy}
                            restore={() => update(entry, "restore")} onChange={list.reload} />
                    ) : (
                        <Row>
                            {actions(kind, entry).map(action => (
                                <ConfirmAction key={action} label={t(action)} prompt={t(action + "Prompt")}
                                    disabled={list.loading || busy} danger={["reject", "disable", "archive"].includes(action)}
                                    onPress={() => update(entry, action)} />
                            ))}
                        </Row>
                    )}
                </Section>
            ))}
            {(list.data?.data.length ?? 0) > limit && (
                <Action label={t("more")} onPress={() => setLimit(limit + 20)} icon="chevron-down-outline" />
            )}
        </>
    );
}

export default function Administration() {
    const [kind, setKind] = useState<Kind>("requests");
    return (
        <>
            <Section title={t("adminTitle")} icon="shield-checkmark-outline">
                <Note>{t("scope")}</Note>
                <Row>
                    {sections.map(([key, icon]) => (
                        <Action key={key} label={t(key)} selected={kind === key} icon={icon} onPress={() => setKind(key)} />
                    ))}
                </Row>
            </Section>
            <Directory key={kind} kind={kind} />
        </>
    );
}
