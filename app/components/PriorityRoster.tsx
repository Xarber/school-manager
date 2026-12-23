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

function RosterForm({ classid, students, initial, reload }: Group & { initial: Priority; reload: () => void }) {
    const [selected, setSelected] = useState(initial.students);
    const { run, request, busy, error } = useSchoolAction();
    const changed = selected.length !== initial.students.length || selected.some(id => !initial.students.includes(id));
    const submit = () => run(async () => {
        await request("classes/priority/update", { classid, students: selected, _revision: initial._revision });
        refreshData(DataManager.classData.app + ":" + classid);
        reload();
    }, cause => cause.status === 409 ? t("conflict") : undefined);
    return (
        <>
            <Note>{t("private")}</Note>
            <StudentChoices students={students} value={selected} change={setSelected} disabled={busy} />
            {!!error && <Note alert>{error}</Note>}
            <Row>
                {error && <Action label={i18n.t("commonActions.refresh")} onPress={reload} />}
                {changed && <Action label={i18n.t("commonActions.save")} primary onPress={submit} busy={busy} />}
            </Row>
        </>
    );
}

export function PriorityEditor({ classid, students }: Group) {
    const query = useSchoolQuery<Priority>("classes/priority/get", { classid });
    return (
        <>
            <QueryStatus query={query} />
            {query.data && <RosterForm key={classid + ":" + query.data._revision} classid={classid}
                students={students} initial={query.data} reload={query.reload} />}
        </>
    );
}

export default function PriorityRoster(props: Group) {
    return (
        <Disclosure title={t("priority")} icon="people-outline">
            <PriorityEditor {...props} />
        </Disclosure>
    );
}
