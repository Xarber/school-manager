// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, Platform, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import Reveal from "./Reveal";
import { useTheme } from "@/constants/useThemes";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect } from "expo-router";
import BadgeCodeField from "./BadgeCodeField";
import Loading from "./Loading";
import { Action, Note, Row, Section } from "./SchoolControls";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { badgeGroups, validSchoolCode, schoolPerson, type SchoolPerson } from "@/data/school";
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
            ) : <Action label={t("scan")} icon="scan-outline" primary busy={opening} onPress={scan} />}
            {!!message && <Note alert>{message}</Note>}
        </View>
    );
}

type Receipt = {
    school: { name: string; domain: string };
    member: SchoolPerson;
    checkedAt: number;
};

// Keep both sides of an in-person check in memory only. An answer that
// arrives after leaving the view must not reveal a name on return.
export function CheckSchoolBadge({ back }: { back: () => void }) {
    const { request, run, busy, error, clear } = useSchoolAction();
    const [receipt, setReceipt] = useState<Receipt>();
    const [manual, setManual] = useState(false);
    const generation = useRef(0);

    const reset = useCallback(() => {
        generation.current++;
        setReceipt(undefined);
        setManual(false);
    }, []);

    useFocusEffect(useCallback(() => {
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active") reset();
        });
        return () => { listener.remove(); reset(); };
    }, [reset]));

    useEffect(() => {
        if (!receipt) return;
        const timer = setTimeout(reset, 60_000);
        return () => clearTimeout(timer);
    }, [receipt, reset]);

    const check = (value: string) => run(async () => {
        const attempt = ++generation.current;
        const result = await request<Receipt>("schools/check-badge", { code: value });
        if (attempt === generation.current && AppState.currentState === "active") setReceipt(result);
    }, cause => [403, 404, 409].includes(cause.status) ? t("expired") : cause.status === 429 ? t("limited") : undefined);

    return (
        <Section icon={receipt ? "checkmark-circle-outline" : "scan-outline"}
            title={t(receipt ? "confirmed" : "checkBadge")}>
            {receipt ? (
                <Reveal duration={150} style={styles.form} accessibilityLiveRegion="polite">
                    <Note strong>{schoolPerson(receipt.member)}</Note>
                    <Note>{receipt.school.name} · {receipt.school.domain}</Note>
                    <Note>{i18n.t("school.checked", { time: new Date(receipt.checkedAt).toLocaleTimeString(i18n.locale) })}</Note>
                    <Action label={t("checkAnother")} icon="scan-outline" primary onPress={reset} />
                </Reveal>
            ) : (
                <>
                    <Note>{t("qrInstructions")}</Note>
                    {manual ? <BadgeCodeField busy={busy} clear={clear} submit={check} />
                        : busy ? <Loading accessibilityLabel={t("validate")} />
                        : <Scanner submit={check} />}
                    {!!error && <Note alert>{error}</Note>}
                    <Action label={t(manual ? "useCamera" : "typeCode")} plain disabled={busy}
                        icon={manual ? "camera-outline" : "keypad-outline"}
                        onPress={() => { clear(); setManual(!manual); }} />
                </>
            )}
            <Action label={t("all")} icon="chevron-back" plain onPress={back} />
        </Section>
    );
}

type Ticket = { qr: string; code: string; expiresIn: number };

export function SchoolBadge({ schoolId }: { schoolId: string }) {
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
        const result = await request<Ticket>("schools/badge", { schoolId });
        if (attempt !== generation.current || AppState.currentState !== "active") return;
        if (!validSchoolCode(result.code) || !Number.isFinite(result.expiresIn) ||
            typeof result.qr !== "string" || !result.qr.startsWith("data:image/png;base64,")) {
            throw new Error("Invalid badge response");
        }
        const until = started + Math.min(result.expiresIn, 60) * 1000;
        if (until <= Date.now()) { setExpired(true); return; }
        setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
        setTicket({ ...result, until });
    });
    return (
        <Section title={t("badgeTitle")} icon="qr-code-outline">
            <Note>{t("badgeInfo")}</Note>
            {ticket && remaining > 0 && (
                <Reveal duration={150} style={[styles.ticket, { backgroundColor: theme.background }]}>
                    <View style={styles.align}>
                        <Ionicons aria-hidden accessible={false} name="time-outline" color={theme.link} size={20} />
                        <Text style={[styles.counter, { color: theme.text }]}>
                            {i18n.t("school.remaining", { seconds: remaining })}
                        </Text>
                    </View>
                    <Image accessibilityRole="image" source={{ uri: ticket.qr }} resizeMode="contain" accessibilityLabel={t("qr")}
                        style={styles.qr} />
                    <Text selectable style={[styles.code, { color: theme.text }]}>{badgeGroups(ticket.code)}</Text>
                </Reveal>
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
    align: { flexDirection: "row", alignItems: "center", gap: 8 },
    reader: { width: "100%", height: 245, borderRadius: 16, overflow: "hidden" },
    ticket: { alignItems: "center", padding: 14, gap: 12, borderRadius: 18 },
    counter: { flexShrink: 1, fontVariant: ["tabular-nums"], fontWeight: "600", fontSize: 16 },
    qr: { width: "100%", aspectRatio: 1, maxWidth: 265, backgroundColor: "#fff", borderRadius: 16 },
    code: { textAlign: "center", maxWidth: "100%", fontSize: 17, fontWeight: "600",
        fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
});
