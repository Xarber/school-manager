import { Fragment, useState } from "react";
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import { Note } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";
import { calendarFile, CalendarEntry } from "@/data/calendarExport";
import { dayKey, timeKey } from "@/utils/schoolDates";
import { exportFile } from "@/utils/files";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("calendarExport." + key);

type Feedback = {
    key: string;
    start: number;
    message?: "saved" | "denied" | "error" | "fileError";
};

async function exportCalendarFile(event: CalendarEntry) {
    const uid = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, event.key);
    const file = calendarFile(event, uid);
    const bytes = new TextEncoder().encode(file);
    const type = Platform.OS === "web" ? "text/calendar;charset=utf-8" : "text/calendar";
    await exportFile(bytes.buffer, type, "School-Manager-" + dayKey(event.start) + ".ics");
}

export default function CalendarExport({ items }: { items: CalendarEntry[] }) {
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState<Feedback>();

    const add = async (item: CalendarEntry, download = Platform.OS === "web") => {
        if (busy) return;
        setBusy(true);
        setFeedback(undefined);
        // The event can change while the system editor is open. Keep a
        // reference to this occurrence and export only the latest data.
        const event = { key: item.key, start: item.start.getTime() };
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
                    setFeedback({ ...event, message: "denied" });
                    return;
                }
            }
            const { createEventInCalendarAsync } = await import("expo-calendar/legacy");
            const result = await createEventInCalendarAsync({
                title: item.title, startDate: item.start, endDate: item.end,
            });
            // Android also returns "done" when the receiving app exits
            // before showing its editor. Offer a file without claiming a save.
            if (result.action === "saved") setFeedback({ ...event, message: "saved" });
            else if (Platform.OS === "android") setFeedback(event);
        } catch {
            setFeedback({ ...event, message: download ? "fileError" : "error" });
        } finally {
            setBusy(false);
        }
    };
    if (!items.length) return null;
    return (
        <Disclosure title={t(Platform.OS === "web" ? "download" : "title")} icon="calendar-outline">
            <Note>{t("privacy")}</Note>
            {items.map(item => {
                const current = feedback?.key === item.key && feedback.start === item.start.getTime();
                return (
                    <Fragment key={item.key}>
                        <OptionLine title={item.title} icon="calendar-clear-outline" disabled={busy}
                            detail={timeKey(item.start) + " – " + timeKey(item.end) + (item.suggested ? " · " + t("suggested") : "")}
                            onPress={() => add(item)} />
                        {current && feedback.message && <Note alert>{t(feedback.message)}</Note>}
                        {current && Platform.OS !== "web" && feedback.message !== "saved" && (
                            <OptionLine title={t("share")} icon="share-outline" detail={item.title}
                                onPress={() => add(item, true)} disabled={busy} />
                        )}
                    </Fragment>
                );
            })}
        </Disclosure>
    );
}
