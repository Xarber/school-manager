// SPDX-License-Identifier: AGPL-3.0-only
import { router } from "expo-router";
import ClassPage from "@/components/ClassPage";
import Loading from "@/components/Loading";
import { OptionLine } from "@/components/OptionList";
import { Page, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useUserData } from "@/data/UserDataContext";

// Keep Registry's back stack. A saved shortcut should follow the class
// that is active now, even if it changed after the shortcut was created.
export default function RegistrySubjects() {
    const { data, loading } = useUserData();
    const id = data.settings?.activeClassId;
    if (id) return <ClassPage key={id} id={id} subjects />;
    return (
        <Page title={i18n.t("profile.class.subjects.header.title")}>
            {loading ? <Loading /> : (
                <Section>
                    <OptionLine icon="school-outline" title={i18n.t("commonActions.chooseClass")}
                        onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                </Section>
            )}
        </Page>
    );
}
