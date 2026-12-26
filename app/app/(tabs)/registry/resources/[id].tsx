import { useLocalSearchParams } from "expo-router";
import { validResourceId } from "@/data/librarySearch";
import { Note, Page } from "@/components/SchoolControls";
import ResourceLibrary from "@/components/ResourceLibrary";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import { useUserData } from "@/data/UserDataContext";
import { localClassId } from "@/data/localClass";
import { recordIds } from "@/data/linkedRecords";

export default function ResourcesTab() {
    const { id, resourceId } = useLocalSearchParams<{ id: string; resourceId?: string }>();
    const { data: user } = useUserData();
    const { data: cls } = useClassData();
    const classid = user.settings.activeClassId;
    const selected = resourceId === undefined || (id === classid && validResourceId(resourceId));
    const teacher = recordIds(cls.teachers).includes(user.userInfo._id);
    return (
        <Page title={i18n.t("library.title")} managed>
            {!classid || classid === localClassId || cls._id !== classid ? (
                <Note>{i18n.t("library.select")}</Note>
            ) : !selected ? (
                <Note alert>{i18n.t("study.missing")}</Note>
            ) : <ResourceLibrary key={JSON.stringify([classid, resourceId])} classid={classid}
                canEdit={teacher} resourceId={resourceId} />}
        </Page>
    );
}
