import { View } from "react-native";
import { Note } from "./SchoolControls";
import i18n from "@/constants/i18n";
import { Attendance, Result } from "@/data/register";

export const formatMark = (value: number) => value.toLocaleString(i18n.locale, { maximumFractionDigits: 2 });

export function ResultLine({ result }: { result: Result }) {
    const { grade, maximum, title, type, addedAt } = result;
    const date = new Date(addedAt);
    const posted = Number.isFinite(date.getTime()) ? date.toLocaleDateString(i18n.locale) : "";
    return (
        <View style={{ gap: 4 }}>
            <Note strong>{title} · {formatMark(grade)}{maximum ? " / " + formatMark(maximum) : ""}</Note>
            <Note>{[i18n.t("register." + type), posted].filter(Boolean).join(" · ")}</Note>
        </View>
    );
}

export function AttendanceLine({ entry }: { entry: Attendance }) {
    const day = new Date(entry.date + "T12:00:00");
    return (
        <Note>{day.toLocaleDateString(i18n.locale, { dateStyle: "long" })} · {i18n.t("register." + entry.status)}</Note>
    );
}
