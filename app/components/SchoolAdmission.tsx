import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useTheme } from "@/constants/useThemes";
import { ApiError } from "@/utils/useSchoolApi";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect } from "expo-router";
import { Action, Field, Note, Row, Section } from "./SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { School, SchoolDirectory, schoolAddress, validSchoolCode } from "@/data/school";
import i18n from "@/constants/i18n";
import { prepareBadgeReader } from "@/utils/prepareBadgeReader";

const t = (key: string) => i18n.t("school." + key);

const appear = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const steps = ["address", "email", "qr"] as const;
type Stage = typeof steps[number];

function AdmissionProgress({ stage }: { stage: Stage }) {
    const theme = useTheme();
    const current = steps.indexOf(stage) + 1;
    return (
        <View style={styles.progress}>
            <View style={styles.align}>
                <Ionicons aria-hidden accessible={false} color={theme.link} size={22}
                    name={stage === "qr" ? "qr-code" : stage === "email" ? "mail-open-outline" : "at-outline"} />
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

function Scanner({ submit, primary }: { submit: (code: string) => void; primary: boolean }) {
    const [, request] = useCameraPermissions();
    const [open, setOpen] = useState(false);
    const [message, setMessage] = useState("");
    const active = useRef(false);
    const attempt = useRef(0);
    const [opening, setOpening] = useState(false);

    useFocusEffect(useCallback(() => {
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active") {
                if (stage === "background") {
                    attempt.current++;
                    setOpening(false);
                }
                active.current = false;
                setOpen(false);
            }
        });
        return () => {
            attempt.current++;
            active.current = false;
            setOpen(false);
            setOpening(false);
            listener.remove();
        };
    }, []));

    const scan = async () => {
        const current = ++attempt.current;
        let failure = "cameraFailed";
        setOpening(true);
        setMessage("");
        try {
            const access = await request();
            if (current !== attempt.current) return;
            if (!access.granted) return setMessage(t("cameraFailed"));
            failure = "readerFailed";
            await prepareBadgeReader();
            if (current !== attempt.current) return;
            active.current = true;
            setOpen(true);
        } catch {
            if (current === attempt.current) setMessage(t(failure));
        } finally {
            if (current === attempt.current) setOpening(false);
        }
    };
    const close = () => { active.current = false; setOpen(false); };

    return (
        <View style={{ gap: 8 }}>
            {open ? (
                <>
                    <CameraView style={styles.reader} facing="back" mode="picture" mute
                        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                        onMountError={() => { close(); setMessage(t("cameraFailed")); }}
                        onBarcodeScanned={event => {
                            if (!active.current) return;
                            close();
                            if (validSchoolCode(event.data)) submit(event.data);
                            else setMessage(t("invalidQR"));
                        }} />
                    <Action label={i18n.t("commonActions.cancel")} onPress={close} />
                </>
            ) : <Action label={t("scan")} icon="scan-outline" primary={primary} busy={opening} onPress={scan} />}
            {!!message && <Note alert>{message}</Note>}
        </View>
    );
}

export function SchoolAdmission({ school, onJoined }: { school: School; onJoined: () => void }) {
    const { run, request, busy, error, clear } = useSchoolAction();
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [code, setCode] = useState("");
    const [reviewCode, setReviewCode] = useState(false);
    const [step, setStep] = useState<Stage>("address");
    const schoolId = school.id;
    const address = email.trim().toLowerCase();
    const validAddress = schoolAddress(address, school.domain);
    const ready = validSchoolCode(code.trim());
    const editCode = (value: string) => {
        clear();
        setReviewCode(false);
        setCode(value);
    };

    const send = () => run(async () => {
        await request("schools/email", { schoolId, email: address });
        setOtp("");
        setStep("email");
    }, cause => cause.status === 429 ? t("limited") : undefined);
    const verify = () => run(async () => {
        await request("schools/verify-email", { schoolId, email: address, otp });
        setOtp("");
        setStep("qr");
    }, cause => cause.status === 403 ? t("invalidOTP") : undefined);
    const join = () => run(async () => {
        try {
            await request("schools/join", { schoolId, code: code.trim() });
        } catch (cause) {
            // A successful join consumes the badge. Recover a lost reply
            // by reading only this account's membership, never by resending.
            if (cause instanceof ApiError && cause.status > 0 && cause.status < 500) throw cause;
            const current = await request<SchoolDirectory>("schools?schoolId=" + encodeURIComponent(schoolId), null)
                .catch(() => undefined);
            if (!current?.schools.some(item => item.id === schoolId && item.joined && !item.suspended)) throw cause;
        }
        setCode("");
        onJoined();
    }, cause => cause.status === 409 ? t("taken") : cause.status === 403 ? t("expired")
        : cause.status === 429 ? t("limited") : undefined);

    return (
        <Section icon="shield-checkmark-outline" title={i18n.t("badge.title")}>
            <AdmissionProgress stage={step} />
            {step === "address" ? (
                <Animated.View entering={appear} style={styles.form}>
                    <Note>{i18n.t("school.explain", { domain: school.domain })}</Note>
                    <Field label={t("address")} value={email} onChangeText={value => { clear(); setEmail(value); }}
                        editable={!busy} maxLength={254} returnKeyType="send" onSubmitEditing={() => { if (validAddress) void send(); }}
                        keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
                    <Action label={t("send")} icon="mail-outline" primary busy={busy} onPress={send}
                        disabled={!validAddress} />
                </Animated.View>
            ) : (
                <>
                    <Note strong>{address}</Note>
                    {step === "email" ? (
                        <Animated.View key="email" entering={appear} style={styles.form}>
                            <Field label={t("otp")} value={otp} onChangeText={value => { clear(); setOtp(value.replace(/\D/g, "")); }}
                                returnKeyType="done" onSubmitEditing={() => { if (otp.length === 6) void verify(); }}
                                keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} />
                            <Action label={t("check")} icon="checkmark-circle-outline" primary onPress={verify}
                                busy={busy} disabled={otp.length !== 6} />
                            <Action label={t("resend")} icon="refresh-outline" onPress={send} disabled={busy} />
                        </Animated.View>
                    ) : (
                        <Animated.View key="qr" entering={appear} style={styles.form}>
                            <Note>{t("qrInstructions")}</Note>
                            {!busy && <Scanner submit={editCode} primary={!ready} />}
                            <Field label={t("manual")} autoCapitalize="none" autoCorrect={false}
                                value={code} onChangeText={editCode} editable={!busy} returnKeyType="done"
                                onBlur={() => setReviewCode(true)}
                                onSubmitEditing={() => { if (ready) void join(); else setReviewCode(true); }} />
                            {reviewCode && !!code.trim() && !ready && <Note alert>{t("invalidQR")}</Note>}
                            <Action label={t("join")} primary icon="school-outline" onPress={join}
                                disabled={!ready} busy={busy} />
                        </Animated.View>
                    )}
                    <Action label={t("restart")} plain icon="arrow-undo-outline" disabled={busy} onPress={() => {
                        editCode(""); setOtp(""); setStep("address");
                    }} />
                </>
            )}
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

type Ticket = { qr: string; code: string; expiresIn: number };

export function IssueSchoolCode({ schoolId }: { schoolId: string }) {
    const { request, run, busy, error } = useSchoolAction();
    const [ticket, setTicket] = useState<Ticket & { until: number }>();
    const [remaining, setRemaining] = useState(0);
    const [expired, setExpired] = useState(false);
    const generation = useRef(0);
    const theme = useTheme();

    const hide = useCallback(() => {
        generation.current++;
        setTicket(undefined);
        setRemaining(0);
        setExpired(false);
    }, []);

    useFocusEffect(useCallback(() => {
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active") hide();
        });
        return () => { listener.remove(); hide(); };
    }, [hide]));

    useEffect(() => {
        if (!ticket) return;
        const tick = () => {
            const left = Math.max(0, Math.ceil((ticket.until - Date.now()) / 1000));
            setRemaining(left);
            if (!left) { setTicket(undefined); setExpired(true); }
        };
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [ticket]);

    const issue = () => run(async () => {
        const attempt = ++generation.current;
        const started = Date.now();
        setExpired(false);
        const result = await request<Ticket>("schools/verification-code", { schoolId });
        if (attempt !== generation.current || AppState.currentState !== "active") return;
        const until = started + Math.min(result.expiresIn, 60) * 1000;
        if (until <= Date.now()) { setExpired(true); return; }
        setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
        setTicket({ ...result, until });
    });
    return (
        <Section title={t("admit")} icon="qr-code-outline">
            <Note>{t("admitInfo")}</Note>
            {ticket && remaining > 0 && (
                <Animated.View entering={appear} style={[styles.ticket, { backgroundColor: theme.background }]}>
                    <View style={styles.align}>
                        <Ionicons aria-hidden accessible={false} name="time-outline" color={theme.link} size={20} />
                        <Text style={[styles.counter, { color: theme.text }]}>
                            {i18n.t("school.remaining", { seconds: remaining })}
                        </Text>
                    </View>
                    <Image accessibilityRole="image" source={{ uri: ticket.qr }} resizeMode="contain" accessibilityLabel={t("qr")}
                        style={styles.qr} />
                    <Text selectable style={[styles.code, { color: theme.text }]}>{ticket.code}</Text>
                </Animated.View>
            )}
            {expired && <Note alert>{i18n.t("badge.expired")}</Note>}
            <Row>
                {ticket ? <Action label={t("hide")} icon="eye-off-outline" onPress={hide} />
                    : <Action label={t("generate")} icon="qr-code-outline" onPress={issue} busy={busy} primary />}
            </Row>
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
    reader: { width: "100%", height: 245, borderRadius: 16, overflow: "hidden" },
    ticket: { alignItems: "center", padding: 14, gap: 12, borderRadius: 18 },
    counter: { fontVariant: ["tabular-nums"], fontWeight: "600", fontSize: 16 },
    qr: { width: "100%", aspectRatio: 1, maxWidth: 265, backgroundColor: "#fff", borderRadius: 16 },
    code: { textAlign: "center", fontSize: 16, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
