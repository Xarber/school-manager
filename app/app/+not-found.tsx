import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Action, Note, Page, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";

export default function MissingPage() {
    const title = i18n.t("navigation.unavailable");

    return (
        <SafeAreaView style={{ flex: 1 }}>
            <Page title={title}>
                <Section title={title} icon="compass-outline">
                    <Note>{i18n.t("navigation.missing")}</Note>
                    <Action primary label={i18n.t("navigation.returnHome")} icon="home-outline"
                        onPress={() => router.replace("/home")} />
                </Section>
            </Page>
        </SafeAreaView>
    );
}
