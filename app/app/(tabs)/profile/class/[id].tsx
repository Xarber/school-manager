// SPDX-License-Identifier: AGPL-3.0-only
import { useLocalSearchParams } from "expo-router";
import ClassDirectory, { useClassDirectory } from "@/components/ClassDirectory";
import ClassPage from "@/components/ClassPage";
import { Page } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";

function AllClasses() {
    const directory = useClassDirectory();
    return (
        <Page title={i18n.t("profile.class.stack.title")} refresh={directory}>
            <ClassDirectory directory={directory} full />
        </Page>
    );
}

export default function ClassTab() {
    const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
    return id === "all" ? <AllClasses /> : <ClassPage key={id} id={id} subjects={page === "subjects"} />;
}
