import { Stack } from "expo-router";
import SchoolStack from "@/components/SchoolStack";
import i18n from "@/constants/i18n";

const editors = ["class", "subject", "homework", "lesson", "material", "schedule", "grade", "comunication", "invitation"];

export default function EditorLayout() {
    return (
        <SchoolStack modal="editor">
            <Stack.Screen name="plan" options={{ title: i18n.t("planner.title") }} />
            <Stack.Screen name="review" options={{ title: i18n.t("searchActions.review") }} />
            {editors.map(name => (
                <Stack.Screen key={name} name={name + "/[action]"} options={{ title: i18n.t("modal." + name + ".stack.title") }} />
            ))}
        </SchoolStack>
    );
}
