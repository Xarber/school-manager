import { useState } from "react";
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import { Action, Note } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";
import { calendarFile, CalendarEntry } from "@/data/calendarExport";
import { dayKey, timeKey } from "@/utils/schoolDates";
import { exportFile } from "@/utils/files";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("calendarExport." + key);

async function exportCalendarFile(event: CalendarEntry) {
    const uid = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, event.key);
    const file = calendarFile(event, uid);
    const bytes = new TextEncoder().encode(file);
    await exportFile(bytes.buffer, "text/calendar;charset=utf-8", "School-Manager-" + dayKey(event.start) + ".ics");
}

export default function CalendarExport({ items }: { items: CalendarEntry[] }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [fallback, setFallback] = useState<CalendarEntry>();

    const add = async (item: CalendarEntry, download = Platform.OS === "web") => {
        if (busy) return;
        setBusy(true);
        setMessage("");
        setFallback(undefined);
        try {
            if (download) {
                await exportCalendarFile(item);
                return;
            }
            // SDK 58's system form is the only calendar surface we need.
            // Android and iOS 17+ do not require reading any calendars.
            if (Platform.OS === "ios" && parseInt(String(Platform.Version), 10) < 17) {
                const { requestCalendarPermissions } = await import("expo-calendar");
                if (!(await requestCalendarPermissions()).granted) {
                    setFallback(item);
                    setMessage(t("denied"));
                    return;
                }
            }
            const { createEventInCalendarAsync } = await import("expo-calendar/legacy");
            const result = await createEventInCalendarAsync({
                title: item.title, startDate: item.start, endDate: item.end,
            });
            // Android can report "done" without telling us whether the
            // user saved or cancelled. Only report an explicit save.
            if (result.action === "saved") setMessage(t("saved"));
        } catch {
            if (!download) setFallback(item);
            setMessage(t("error"));
        } finally {
            setBusy(false);
        }
    };
    if (!items.length) return null;
    return (
        <Disclosure title={t(Platform.OS === "web" ? "download" : "title")} icon="calendar-outline">
            <Note>{t("privacy")}</Note>
            {items.map(item => (
                <OptionLine key={item.key} title={item.title} icon="calendar-clear-outline" disabled={busy}
                    detail={timeKey(item.start) + " – " + timeKey(item.end) + (item.suggested ? " · " + t("suggested") : "")}
                    onPress={() => add(item)} />
            ))}
            {!!message && <Note alert>{message}</Note>}
            {fallback && items.some(item => item.key === fallback.key && item.start.getTime() === fallback.start.getTime()) && <Action label={t("download")} onPress={() => add(fallback, true)} busy={busy} />}
        </Disclosure>
    );
}
