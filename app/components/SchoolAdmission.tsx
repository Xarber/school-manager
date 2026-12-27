import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect } from "expo-router";
import { Action, Field, Note, Row, Section } from "./SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { School, schoolAddress, validSchoolCode } from "@/data/school";
import i18n from "@/constants/i18n";
import { prepareBadgeReader } from "@/utils/prepareBadgeReader";

const t = (key: string) => i18n.t("school." + key);

function Scanner({ submit }: { submit: (code: string) => void }) {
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
                    <CameraView style={{ width: "100%", height: 245 }} facing="back" mode="picture"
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
            ) : <Action label={t("scan")} icon="scan-outline" busy={opening} onPress={scan} />}
            {!!message && <Note alert>{message}</Note>}
        </View>
    );
}

export function SchoolAdmission({ school, onJoined }: { school: School; onJoined: () => void }) {
    const { run, request, busy, error, clear } = useSchoolAction();
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [code, setCode] = useState("");
    const [step, setStep] = useState<"address" | "email" | "qr">("address");
    const schoolId = school.id;
    const address = email.trim().toLowerCase();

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
        await request("schools/join", { schoolId, code: code.trim() });
        setCode("");
        onJoined();
    }, cause => cause.status === 409 ? t("taken") : cause.status === 403 ? t("expired") : undefined);

    return (
        <Section icon="shield-checkmark-outline" title={t("verify")}>
            <Note>{i18n.t("school.explain", { domain: school.domain })}</Note>
            {step === "address" ? (
                <>
                    <Field label={t("address")} value={email} onChangeText={setEmail} editable={!busy} maxLength={254}
                        keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
                    <Action label={t("send")} icon="mail-outline" primary busy={busy} onPress={send}
                        disabled={!schoolAddress(address, school.domain)} />
                </>
            ) : (
                <>
                    <Note strong>{address}</Note>
                    {step === "email" ? (
                        <>
                            <Field label={t("otp")} value={otp} onChangeText={value => setOtp(value.replace(/\D/g, ""))}
                                keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} />
                            <Action label={t("check")} icon="checkmark-circle-outline" primary onPress={verify}
                                busy={busy} disabled={otp.length !== 6} />
                            <Action label={t("resend")} icon="refresh-outline" onPress={send} disabled={busy} />
                        </>
                    ) : (
                        <>
                            <Note>{t("qrInstructions")}</Note>
                            {!busy && <Scanner submit={setCode} />}
                            <Field label={t("manual")} autoCapitalize="none" autoCorrect={false}
                                value={code} onChangeText={setCode} editable={!busy} />
                            <Action label={t("join")} primary icon="school-outline" onPress={join}
                                disabled={!validSchoolCode(code.trim())} busy={busy} />
                        </>
                    )}
                    <Action label={t("restart")} disabled={busy} onPress={() => {
                        setCode(""); setOtp(""); clear(); setStep("address");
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

    useEffect(() => {
        if (!ticket) return;
        const tick = () => {
            const left = Math.max(0, Math.ceil((ticket.until - Date.now()) / 1000));
            setRemaining(left);
            if (!left) setTicket(undefined);
        };
        const timer = setInterval(tick, 1000);
        const listener = AppState.addEventListener("change", stage => { if (stage === "active") tick(); });
        return () => { clearInterval(timer); listener.remove(); };
    }, [ticket]);

    const issue = () => run(async () => {
        const started = Date.now();
        const result = await request<Ticket>("schools/verification-code", { schoolId });
        const until = started + result.expiresIn * 1000;
        setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
        setTicket({ ...result, until });
    });
    return (
        <Section title={t("admit")} icon="qr-code-outline">
            <Note>{t("admitInfo")}</Note>
            {ticket && remaining > 0 && (
                <>
                    <Image accessibilityRole="image" source={{ uri: ticket.qr }} resizeMode="contain" accessibilityLabel={t("qr")}
                        style={{ width: "100%", height: 244, backgroundColor: "white", borderRadius: 10 }} />
                    <Note strong>{ticket.code}</Note>
                    <Note>{i18n.t("school.remaining", { seconds: remaining })}</Note>
                </>
            )}
            <Row>
                <Action label={t("generate")} icon="qr-code-outline" onPress={issue} busy={busy} primary />
                {!!ticket && <Action label={t("hide")} icon="eye-off-outline" onPress={() => setTicket(undefined)} />}
            </Row>
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}
