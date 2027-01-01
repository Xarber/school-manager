// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import Reveal from "./Reveal";
import { useTheme } from "@/constants/useThemes";
import { ApiError } from "@/utils/useSchoolApi";
import { Action, Field, Note, Section } from "./SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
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

export function SchoolAdmission({ school, onJoined }: { school: School; onJoined: () => void }) {
    const { run, request, busy, error, clear } = useSchoolAction();
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [recover, setRecover] = useState(false);
    const [review, setReview] = useState(false);
    const [step, setStep] = useState<Stage>("address");
    const schoolId = school.id;
    const address = email.trim().toLowerCase();
    const validAddress = schoolAddress(address, school.domain);

    const send = () => run(async () => {
        await request("schools/email", { schoolId, email: address });
        setOtp("");
        setRecover(false);
        setReview(false);
        setStep("email");
    }, cause => cause.status === 429 ? t("limited") : undefined);

    const verify = () => run(async () => {
        const body = { schoolId, email: address };
        const finish = (result: Enrollment) => {
            setOtp("");
            setRecover(false);
            if (result.joined) onJoined();
            else setReview(true);
        };
        if (!recover) {
            try {
                finish(await request<Enrollment>("schools/enroll", { ...body, otp }));
                return;
            } catch (cause) {
                if (cause instanceof ApiError && cause.status > 0 && cause.status < 500 && cause.status !== 429) throw cause;
                setRecover(true);
                if (cause instanceof ApiError && cause.status === 429) throw cause;
            }
        }

        // A lost response can mean the school already has our membership.
        // Resume only the verified request, never replay a one-time code.
        const current = await request<SchoolDirectory>("schools?schoolId=" + encodeURIComponent(schoolId), null);
        if (current.schools.some(item => item.id === schoolId && item.joined && !item.suspended)) {
            onJoined();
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

    return (
        <Section icon="shield-checkmark-outline" title={i18n.t("badge.title")}>
            <AdmissionProgress stage={step} />
            {step === "address" ? (
                <Reveal duration={150} style={styles.form}>
                    <Note>{i18n.t("school.explain", { domain: school.domain })}</Note>
                    <Field label={t("address")} value={email} onChangeText={value => { clear(); setEmail(value); }}
                        editable={!busy} maxLength={254} returnKeyType="send" onSubmitEditing={() => { if (validAddress) void send(); }}
                        keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
                    <Action label={t("send")} icon="mail-outline" primary busy={busy} onPress={send}
                        disabled={!validAddress} />
                </Reveal>
            ) : (
                <>
                    <Note strong>{address}</Note>
                    {review ? (
                        <Reveal key="review" duration={150} style={styles.form} accessibilityLiveRegion="polite">
                            <Note strong>{t("reviewSent")}</Note>
                            <Note>{t("reviewWait")}</Note>
                        </Reveal>
                    ) : (
                        <Reveal key="email" duration={150} style={styles.form}>
                            <Field label={t("otp")} value={otp} onChangeText={value => { clear(); setRecover(false); setOtp(value.replace(/\D/g, "")); }}
                                returnKeyType="done" onSubmitEditing={() => { if (otp.length === 6) void verify(); }}
                                keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} />
                            <Note>{t("reviewNotice")}</Note>
                            <Action label={t(recover ? "resume" : "check")} icon="checkmark-circle-outline" primary onPress={verify}
                                busy={busy} disabled={otp.length !== 6} />
                        </Reveal>
                    )}
                    <Action label={t("resend")} icon="refresh-outline" onPress={send} disabled={busy} />
                    <Action label={t("restart")} plain icon="arrow-undo-outline" disabled={busy} onPress={() => {
                        clear(); setRecover(false); setReview(false); setOtp(""); setStep("address");
                    }} />
                </>
            )}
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
