import { apiFetch } from "@/utils/apiFetch";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View } from "react-native";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";

type Slot = { day: string; availability: number; students: (string | number)[] };
type Schedule = { _revision?: number; dates: Slot[]; lock: boolean; exclude: string[] };

export default function ExamSchedule({ lessonid, teacher }: { lessonid: string; teacher: boolean }) {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const network = useNetworkContext();
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const [schedule, setSchedule] = useState<Schedule>();
    const [date, setDate] = useState("");
    const [capacity, setCapacity] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const server = network.serverPath;
    const token = account.token;

    useEffect(() => {
        if (!server || !token) return;
        const abort = new AbortController();
        const load = async () => {
            try {
                const response = await apiFetch(server + "/api/classes/scheduled/get", {
                    method: "POST", signal: abort.signal,
                    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                    body: JSON.stringify({ lessonid }),
                });
                if (response.status === 404) return;
                const body = await response.json();
                if (!response.ok) throw new Error(body.error);
                if (!abort.signal.aborted) setSchedule(body.data);
            } catch {
                if (!abort.signal.aborted) setError(i18n.t("examSchedule.loadFailed"));
            }
        };
        void load();
        return () => abort.abort();
    }, [lessonid, server, token]);

    async function save(next: Schedule, booking?: Slot) {
        if (!server || !token || busy) return;
        setBusy(true);
        setError("");
        try {
            const response = await apiFetch(server + "/api/classes/scheduled/" + (booking ? "update" : "add"), {
                method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify(booking ? { lessonid, day: booking.day } : { lessonid, ...next }),
            });
            if (!response.ok) {
                const body = await response.json().catch(() => ({}));
                throw new Error(body.error ?? i18n.t("components.saveFailed"));
            }
            const saved = await response.json();
            setSchedule(saved.data?.dates ? saved.data : next);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : i18n.t("components.saveFailed"));
        } finally {
            setBusy(false);
        }
    }

    const current = schedule ?? { dates: [], lock: false, exclude: [] };
    const student = user.userInfo._id;
    const booked = current.dates.some(slot => slot.students.includes(student));
    const inputStyle = [style.text, { borderWidth: 1, borderColor: theme.disabled, borderRadius: 10, padding: 10 }];

    return (
        <View style={[style.card, { gap: 12 }]}>
            <Text accessibilityRole="header" style={style.headerText}>{i18n.t("examSchedule.title")}</Text>
            <Text style={style.text}>{i18n.t(current.lock ? "examSchedule.locked" : current.dates.length ? "examSchedule.open" : "examSchedule.empty")}</Text>
            {!!error && <Text style={style.text} accessibilityRole="alert">{error}</Text>}
            {[...current.dates].sort((a, b) => a.day.localeCompare(b.day)).map(slot => {
                const mine = slot.students.includes(student);
                const full = slot.availability >= 0 && slot.students.length >= slot.availability;
                const excluded = current.exclude.includes(student);
                return (
                    <View key={slot.day} style={{ gap: 6 }}>
                        <Text style={style.text}>{new Date(slot.day).toLocaleString(i18n.locale)}</Text>
                        {slot.availability >= 0 && <Text style={style.text}>{slot.students.length} / {slot.availability}</Text>}
                        {mine && <Text style={style.text}>{i18n.t("examSchedule.booked")}</Text>}
                        {!teacher && !current.lock && !booked && !full && !excluded && (
                            <Pressable disabled={busy || !server} style={style.button} accessibilityRole="button"
                                onPress={() => save({ ...current, dates: current.dates.map(item =>
                                    item.day === slot.day ? { ...item, students: [...item.students, student] } : item) }, slot)}>
                                <Text style={style.buttonText}>{i18n.t("examSchedule.book")}</Text>
                            </Pressable>
                        )}
                    </View>
                );
            })}
            {teacher && <>
                <TextInput value={date} onChangeText={setDate} accessibilityLabel={i18n.t("examSchedule.date")}
                    autoCorrect={false} autoCapitalize="none" placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={theme.disabled} style={inputStyle} />
                <TextInput value={capacity} onChangeText={setCapacity} accessibilityLabel={i18n.t("examSchedule.capacity")}
                    keyboardType="number-pad" placeholder={i18n.t("examSchedule.capacity")} placeholderTextColor={theme.disabled} style={inputStyle} />
                <Pressable style={style.button} accessibilityRole="button" disabled={busy || !server} onPress={() => {
                    const localDate = new Date(date.trim().replace(" ", "T"));
                    const seats = capacity.trim() ? Number(capacity) : -1;
                    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(date.trim())
                        || Number.isNaN(localDate.getTime()) || !Number.isInteger(seats) || seats === 0 || seats < -1) {
                        setError(i18n.t("examSchedule.invalid"));
                        return;
                    }
                    const day = localDate.toISOString();
                    if (current.dates.some(slot => slot.day === day)) {
                        setError(i18n.t("examSchedule.duplicate"));
                        return;
                    }
                    void save({ ...current, dates: [...current.dates, { day, availability: seats, students: [] }] });
                }}>
                    <Text style={style.buttonText}>{i18n.t("examSchedule.add")}</Text>
                </Pressable>
                {current.dates.length > 0 && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Text style={style.text}>{i18n.t("examSchedule.lock")}</Text>
                    <Switch accessibilityLabel={i18n.t("examSchedule.lock")} value={current.lock} disabled={busy || !server}
                        onValueChange={lock => save({ ...current, lock })} />
                </View>}
            </>}
            {busy && <ActivityIndicator />}
        </View>
    );
}
