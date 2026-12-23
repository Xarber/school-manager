import { useState } from "react";
import { View } from "react-native";
import i18n from "@/constants/i18n";
import { Member, memberLabel } from "@/data/register";
import { DataManager } from "@/data/datamanager";
import { refreshData } from "@/data/sync";
import { normalizeText } from "@/data/agenda";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, Field, Note, QueryStatus, Row } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";

const t = (key: string) => i18n.t("booking." + key);
export type Priority = { students: string[]; _revision: number };
type Group = { classid: string; students: Member[] };

export function StudentChoices({ students, value, change, disabled }: {
    students: Member[]; value: string[]; change: (ids: string[]) => void; disabled?: boolean;
}) {
    const [search, setSearch] = useState("");
    const matches = students.filter(person => normalizeText(memberLabel(person)).includes(normalizeText(search)));
    return (
        <View style={{ gap: 4 }}>
            {students.length > 8 && (
                <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
            )}
            {matches.map(person => {
                const id = person._id;
                const checked = value.includes(id);
                return (
                    <OptionLine key={id} title={memberLabel(person)} checked={checked} disabled={disabled}
                        onPress={() => change(checked ? value.filter(item => item !== id) : [...value, id])} />
                );
            })}
            {!matches.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
        </View>
    );
}

export function usePriorityRoster(classid: string, enabled = true) {
    const query = useSchoolQuery<Priority>("classes/priority/get", { classid }, enabled);
    const [draft, setDraft] = useState<Priority>();
    const { run, request, busy, error, clear } = useSchoolAction();
    const saved = query.data?.students || [];
    const selected = draft?.students || saved;
    const changed = selected.length !== saved.length || selected.some(id => !saved.includes(id));
    const conflict = draft && query.data && draft._revision !== query.data._revision;
    const reload = () => {
        setDraft(undefined);
        clear();
        query.reload();
    };
    const submit = () => run(async () => {
        if (!draft || conflict || !query.data || busy) return;
        await request("classes/priority/update", { ...draft, classid });
        refreshData(DataManager.classData.app + ":" + classid);
        reload();
    }, cause => cause.status === 409 ? t("conflict") : undefined);
    const change = (students: string[]) => {
        if (query.data) setDraft({ students, _revision: draft?._revision ?? query.data._revision });
    };
    return { query, changed, selected, change, reload, busy, submit, error: conflict ? t("conflict") : error };
}

export function PriorityOptions({ students, list }: {
    students: Member[]; list: ReturnType<typeof usePriorityRoster>;
}) {
    const { query, changed, selected, change, reload, busy, submit, error } = list;
    return (
        <Disclosure title={t("priority")} icon="people-outline"
            detail={changed ? t("pendingChanges") : undefined}>
            <QueryStatus query={query} />
            {query.data && (
                <>
                    <Note>{t("private")}</Note>
                    <StudentChoices students={students} value={selected} change={change}
                        disabled={busy || query.loading || !!error} />
                    {!!error && <Note alert>{error}</Note>}
                    <Row>
                        {(changed || error) && <Action label={i18n.t("commonActions.cancel")} onPress={reload} disabled={busy} />}
                        {changed && <Action label={i18n.t("commonActions.save")} primary onPress={submit}
                            disabled={query.loading || !!error} busy={busy} />}
                    </Row>
                </>
            )}
        </Disclosure>
    );
}

export default function PriorityRoster({ classid, students }: Group) {
    const list = usePriorityRoster(classid);
    return <PriorityOptions students={students} list={list} />;
}
