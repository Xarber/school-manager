import { Note, Page } from "@/components/SchoolControls";
import ResourceLibrary from "@/components/ResourceLibrary";
import i18n from "@/constants/i18n";
import { useClassData } from "@/data/ClassContext";
import { useUserData } from "@/data/UserDataContext";
import { localClassId } from "@/data/localClass";
import { recordIds } from "@/data/linkedRecords";

export default function ResourcesTab() {
    const { data: user } = useUserData();
    const { data: cls } = useClassData();
    const classid = user.settings.activeClassId;
    const teacher = recordIds(cls.teachers).includes(user.userInfo._id);
    return (
        <Page title={i18n.t("library.title")} managed>
            {!classid || classid === localClassId || cls._id !== classid ? (
                <Note>{i18n.t("library.select")}</Note>
            ) : <ResourceLibrary key={classid} classid={classid} canEdit={teacher} />}
        </Page>
    );
}
