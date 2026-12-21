import { useState } from "react";
import { Action, Field, Note, Page, Row, Section } from "@/components/SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("management." + key);
const choices = [["problem", "bug-outline"], ["feature", "bulb-outline"], ["comment", "chatbubble-outline"]] as const;

function FeedbackForm() {
    const { request, run, busy, error, clear } = useSchoolAction();
    const [category, setCategory] = useState<typeof choices[number][0]>("problem");
    const [text, setText] = useState("");
    const [sent, setSent] = useState(false);
    const send = () => run(async () => {
        await request("management/feedback", { category, text: text.trim() });
        setSent(true);
        setText("");
    });
    return (
        <Section title={t("feedbackIntro")} icon="chatbubbles-outline">
            <Row>
                {choices.map(([key, icon]) => (
                    <Action key={key} label={t(key)} icon={icon} disabled={busy} selected={category === key}
                        onPress={() => { clear(); setCategory(key); setSent(false); }} />
                ))}
            </Row>
            <Field label={t(category + "Label")} multiline maxLength={2000} value={text} editable={!busy}
                onChangeText={value => { setText(value); setSent(false); }} />
            <Note>{t("privacy")}</Note>
            {!!error && <Note alert>{error}</Note>}
            {sent && <Note strong>{t("thanks")}</Note>}
            <Action label={i18n.t("commonActions.send")} icon="paper-plane-outline"
                onPress={send} primary busy={busy} disabled={!text.trim()} />
        </Section>
    );
}

export default function Feedback() {
    return <Page title={t("feedback")} managed><FeedbackForm /></Page>;
}
