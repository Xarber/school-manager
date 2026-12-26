import Loading from "@/components/Loading";
import { View } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useSubjectData } from "@/data/SubjectMapContext";
import type { SubjectData } from "@/data/datamanager";
import { Action, Note } from "./SchoolControls";
import { Choice, OptionsList } from "./OptionList";

type Props = {
    selected: string[];
    choose: (id: string) => void;
    classid?: string;
    multiple?: boolean;
};

export default function SubjectChoices({ selected, choose, classid, multiple }: Props) {
    const { subjects, loading }: { subjects: SubjectData[]; loading: boolean } = useSubjectData();
    if (!subjects.length) return loading ? <Loading /> : (
        <View style={{ gap: 8 }}>
            <Note>{i18n.t("components.noSubjects")}</Note>
            {!!classid && (
                <Action label={i18n.t("modal.subject.create.stack.title")} icon="add-circle-outline" primary
                    onPress={() => router.push({ pathname: "/modal/subject/[action]", params: { action: "create", classid } })} />
            )}
        </View>
    );

    const options = subjects.map(subject => ({ value: subject._id, title: subject.name }));
    return multiple ? <OptionsList options={options} selected={selected} change={choose} /> : (
        <Choice title={i18n.t("commonActions.chooseSubject")} icon="library-outline"
            options={options} value={selected[0] || ""} change={choose} />
    );
}
