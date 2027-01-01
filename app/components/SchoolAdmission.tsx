// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import Reveal from "./Reveal";
import { useTheme } from "@/constants/useThemes";
import { ApiError } from "@/utils/useSchoolApi";
import { Action, Field, Note, Section } from "./SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { SchoolEntry, type SchoolNavigation } from "./SchoolDirectory";
import { School, SchoolDirectory, schoolAddress } from "@/data/school";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("school." + key);

const steps = ["address", "email"] as const;
type Stage = typeof steps[number];

function AdmissionProgress({ stage }: { stage: Stage }) {
    const theme = useTheme();
    const current = steps.indexOf(stage) + 1;
    return (
        <View style={styles.progress}>
            <View style={styles.align}>
                <Ionicons aria-hidden accessible={false} color={theme.link} size={22}
                    name={stage === "email" ? "mail-open-outline" : "at-outline"} />
                <Text accessibilityLiveRegion="polite" style={[styles.stage, { color: theme.text }]}>
                    {i18n.t("badge." + stage)} · {i18n.t("badge.step", { step: current })}
                </Text>
            </View>
            <View aria-hidden accessible={false} style={styles.align}>
                {steps.map((key, index) => (
                    <View key={key} style={[styles.line, { backgroundColor: index < current ? theme.link : theme.disabled }]} />
                ))}
            </View>
        </View>
    );
}

type Enrollment = { joined: true } | { joined: false; review: true };
type Discovery = { missing: true; domain: string } | { schoolId?: string; joined?: boolean };

export function SchoolAdmission({ school, onJoined, navigation }: {
    school?: School;
    onJoined: (id: string) => void;
    navigation?: SchoolNavigation;
}) {
    const { run, request, busy, error, clear } = useSchoolAction();
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [recover, setRecover] = useState(false);
    const [review, setReview] = useState(false);
    const [step, setStep] = useState<Stage>("address");
    const [schoolId, setSchoolId] = useState(school?.id);
    const [missing, setMissing] = useState("");
    const address = email.trim().toLowerCase();

    const send = (input: string) => run(async () => {
        const submitted = input.trim().toLowerCase();
        if (!schoolAddress(submitted, school?.domain) || missing) return;
        setEmail(input);
        Keyboard.dismiss();
        // Resolve only on submission. Keep the mailbox out of URLs, logs
        // and suggestions while the student is still typing.
        const result = await request<Discovery>("schools/email", { schoolId, email: submitted });
        if ("missing" in result) {
            setMissing(result.domain);
            return;
        }
        const target = result.schoolId ?? schoolId;
        if (!target) throw new Error("Missing school");
        if (result.joined) return onJoined(target);
        setSchoolId(target);
        setOtp("");
        setRecover(false);
        setReview(false);
        setStep("email");
    }, cause => {
        if (cause.status === 400) return t("invalidAddress");
        if (cause.status === 403) return t("disabled");
        if (cause.status === 404) return t("unavailable");
        if (cause.status === 429) return t("limited");
    });

    const verify = (code: string) => run(async () => {
        if (!schoolId || !/^\d{6}$/.test(code)) return;
        const body = { schoolId, email: address };
        const finish = (result: Enrollment) => {
            setOtp("");
            setRecover(false);
            if (result.joined) onJoined(schoolId);
            else setReview(true);
        };
        if (!recover) {
            try {
                finish(await request<Enrollment>("schools/enroll", { ...body, otp: code }));
                return;
            } catch (cause) {
                if (cause instanceof ApiError && cause.status > 0 && cause.status < 500 && cause.status !== 429) throw cause;
                setRecover(true);
                if (cause instanceof ApiError && cause.status === 429) throw cause;
            }
        }

        // A lost response can mean the school already has our membership.
        // Resume only the verified request, never replay a one-time code.
        const current = await request<SchoolDirectory>("schools?view=mine&schoolId=" + encodeURIComponent(schoolId), null);
        if (current.schools.some(item => item.id === schoolId && item.joined && !item.suspended)) {
            onJoined(schoolId);
            return;
        }
        finish(await request<Enrollment>("schools/enroll", { ...body, resume: true }));
    }, cause => {
        if (cause.status === 403 || cause.status === 409) {
            setRecover(false);
            return t(cause.status === 403 ? "invalidOTP" : "taken");
        }
        if (cause.status === 429) return t("limited");
    });

    if (step === "address") return (
        <SchoolEntry navigation={navigation} email={email} domain={school?.domain} missing={missing}
            busy={busy} error={error} send={send} onChange={value => {
                clear();
                setMissing("");
                setEmail(value);
            }} />
    );

    return (
        <Section icon="shield-checkmark-outline" title={i18n.t("badge.title")}>
            <AdmissionProgress stage={step} />
            <Note strong>{address}</Note>
            {review ? (
                <Reveal key="review" duration={150} style={styles.form} accessibilityLiveRegion="polite">
                    <Note strong>{t("reviewSent")}</Note>
                    <Note>{t("reviewWait")}</Note>
                </Reveal>
            ) : (
                <Reveal key="email" duration={150} style={styles.form}>
                    <Field label={t("otp")} value={otp} onChangeText={value => { clear(); setRecover(false); setOtp(value.replace(/\D/g, "")); }}
                        returnKeyType="done" onSubmitEditing={({ nativeEvent }) => { void verify(nativeEvent.text); }}
                        keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} />
                    <Note>{t("reviewNotice")}</Note>
                    <Action label={t(recover ? "resume" : "check")} icon="checkmark-circle-outline" primary onPress={() => verify(otp)}
                        busy={busy} disabled={otp.length !== 6} />
                </Reveal>
            )}
            <Action label={t("resend")} icon="refresh-outline" onPress={() => send(address)} disabled={busy} />
            <Action label={t("restart")} plain icon="arrow-undo-outline" disabled={busy} onPress={() => {
                clear(); setRecover(false); setReview(false); setOtp(""); setSchoolId(school?.id); setStep("address");
            }} />
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

const styles = StyleSheet.create({
    form: { gap: 12 },
    progress: { gap: 10, paddingVertical: 5 },
    align: { flexDirection: "row", alignItems: "center", gap: 8 },
    line: { height: 4, flex: 1, borderRadius: 2 },
    stage: { flexShrink: 1, fontSize: 15, fontWeight: "600" },
});
