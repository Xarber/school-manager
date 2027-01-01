// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import i18n from "@/constants/i18n";
import { badgeInput, validSchoolCode } from "@/data/school";
import { Action, Field, Note } from "./SchoolControls";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("school." + key);

type Props = {
    busy: boolean;
    clear: () => void;
    submit: (code: string) => void;
};

export default function BadgeCodeField({ busy, clear, submit }: Props) {
    const [code, setCode] = useState("");
    const [touched, setTouched] = useState(false);
    const [entry, setEntry] = useState(0);
    const ready = validSchoolCode(code);

    function check(input: string) {
        if (busy) return;
        const value = badgeInput(input);
        if (!validSchoolCode(value)) {
            setCode(value);
            setTouched(true);
            return;
        }
        // The native editor owns its text. Replace it on submission so
        // a rejected or used one-time code doesn't stay in the field.
        setEntry(current => current + 1);
        setTouched(false);
        setCode("");
        submit(value);
    }

    return (
        <Reveal duration={150} style={{ gap: 12 }}>
            <Field key={entry} testID="school-badge-code" label={t("manual")} autoCapitalize="none"
                autoCorrect={false} autoComplete="off" spellCheck={false} importantForAutofill="no"
                editable={!busy} returnKeyType="done" maxLength={64}
                onChangeText={value => { clear(); setCode(badgeInput(value)); setTouched(false); }}
                onBlur={() => setTouched(true)}
                onSubmitEditing={({ nativeEvent }) => check(nativeEvent.text)} />
            {touched && !!code && !ready && <Note alert>{t("invalidQR")}</Note>}
            <Action label={t("validate")} primary icon="checkmark-circle-outline"
                onPress={() => check(code)} disabled={!ready} busy={busy} />
        </Reveal>
    );
}
