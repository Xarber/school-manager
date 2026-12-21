import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useSubjectData } from "@/data/SubjectMapContext";
import type { SubjectData } from "@/data/datamanager";
import { Action, Field, Note, Row } from "./SchoolControls";

type Props = { selected: string[]; choose: (id: string) => void; classid?: string };

export default function SubjectChoices({ selected, choose, classid }: Props) {
    const { subjects, loading } = useSubjectData() as { subjects: SubjectData[]; loading: boolean };
    const [query, setQuery] = useState("");
    const available = subjects.filter(subject => subject.name.toLowerCase().includes(query.trim().toLowerCase()));
    return (
        <View style={{ gap: 8 }}>
            {subjects.length > 8 && (
                <Field label={i18n.t("commonActions.search")} value={query} onChangeText={setQuery} />
            )}
            <Row>
                {available.map(subject => (
                    <Action key={subject._id} label={subject.name} selected={selected.includes(subject._id)}
                        icon={selected.includes(subject._id) ? "checkmark-circle" : "book-outline"}
                        onPress={() => choose(subject._id)} />
                ))}
                {!available.length && (loading ? <ActivityIndicator /> : (
                    <Note>{i18n.t(subjects.length ? "commonActions.noResults" : "components.noSubjects")}</Note>
                ))}
            </Row>
            {!!classid && !subjects.length && !loading && (
                <Action label={i18n.t("modal.subject.create.stack.title")} icon="add-circle-outline" primary
                    onPress={() => router.push({ pathname: "/modal/subject/[action]", params: { action: "create", classid } })} />
            )}
        </View>
    );
}
