import Constants from "expo-constants";
import { useState } from "react";
import i18n from "@/constants/i18n";
import { buildInfo } from "@/data/buildInfo";
import archive from "@/data/technicalNotes.json";
import { Action, Field, Note, Page, Section } from "./SchoolControls";
import { Choice, Disclosure } from "./OptionList";
import { CopyText } from "./ServerSwitcher";

const t = (key: string) => i18n.t("developer." + key);
type Range = {
    version: string;
    identity?: string;
    commit: string;
    from?: string | null;
    tagCommit?: string;
    entries: { commit: string; title: string; description: string }[];
};

function RangeNotes({ record }: { record: Range }) {
    const [count, setCount] = useState(20);
    const [term, setTerm] = useState("");
    const results = term ? record.entries.filter(item =>
        [item.title, item.description, item.commit].join(" ").toLowerCase().includes(term.trim().toLowerCase())) : record.entries;
    return (
        <Section title={record.version} icon="git-branch-outline">
            <Note>{t("reconstructed")}</Note>
            <Disclosure title={t("buildRecord")} detail={record.commit.slice(0, 10)} icon="code-outline">
                <Note>{record.from ? t("from") + " · " + record.from : t("initial")}</Note>
                <Note>{t("through")} · {record.commit}</Note>
                {record.tagCommit && record.tagCommit !== record.commit && <Note>{t("tag")} · {record.tagCommit}</Note>}
                <CopyText value={record.commit} label={t("copyCommit")} />
            </Disclosure>
            <Field label={i18n.t("commonActions.search")} value={term} autoCapitalize="none" autoCorrect={false}
                onChangeText={value => { setTerm(value); setCount(20); }} />
            {results.slice(0, count).map(entry => (
                <Disclosure key={entry.commit} title={entry.title || t("redacted")}
                    detail={entry.commit.slice(0, 10)} icon="git-commit-outline">
                    {!!entry.description && <Note>{entry.description}</Note>}
                    <Note>{entry.commit}</Note>
                    <CopyText value={entry.commit} label={t("copyCommit")} />
                </Disclosure>
            ))}
            {!results.length && <Note>{t("empty")}</Note>}
            {count < results.length && <Action label={t("earlier")} icon="chevron-down-outline"
                onPress={() => setCount(count + 20)} />}
        </Section>
    );
}

export default function DeveloperReleaseNotes({ version }: { version?: string }) {
    const current = Constants.expoConfig?.extra?.technicalNotes;
    const ranges: Range[] = [...archive];
    if (current?.commit === buildInfo.revision && Array.isArray(current?.entries) && current.entries.length) {
        ranges.unshift({ ...current, identity: buildInfo.identity, version: buildInfo.channel === "development"
            ? t("unpublished") + " · " + buildInfo.version : buildInfo.version });
    }
    const first = version ? ranges.find(item => (item.identity || item.version) === version) : ranges[0];
    const [selected, setSelected] = useState(first?.identity || first?.version || "");
    const record = ranges.find(item => (item.identity || item.version) === selected);

    return (
        <Page title={t("technical")}>
            <Section>
                <Choice value={selected} title={t("build")} options={ranges.map(item => ({
                    title: item.version, value: item.identity || item.version,
                }))} change={setSelected} />
            </Section>
            {record ? <RangeNotes key={record.version} record={record} /> : <Note>{t("empty")}</Note>}
        </Page>
    );
}
