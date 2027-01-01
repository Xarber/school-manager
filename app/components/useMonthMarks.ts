// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useMemo, useState } from "react";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useTheme } from "@/constants/useThemes";
import { calendarDays, MonthProps, shiftMonth } from "@/data/monthGrid";
import { dayKey } from "@/utils/schoolDates";

const labels = { lesson: "lesson", exam: "exam", homework: "homeworkList", personal: "private" };
export const weekdays = [1, 2, 3, 4, 5, 6, 0];

export function useMonthMarks({ day, items, markers, changeMonth }: MonthProps) {
    const theme = useTheme();
    const { locale } = useLanguage();
    // Browsing another month needn't change the selected day. A booking
    // calendar can opt into choosing the first session via changeMonth.
    const [cursor, setCursor] = useState(() => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12));
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = useMemo(() => new Date(year, month, 1, 12), [year, month]);
    const heading = useMemo(() => first.toLocaleDateString(locale, { month: "long", year: "numeric" }), [first, locale]);
    const weeks = useMemo(() => {
        const format = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
        return calendarDays(first, { items, markers }, theme.type, (date, kinds) => [
            format.format(date),
            ...kinds.map(kind => i18n.t("agenda." + labels[kind])),
        ].join(", "));
    }, [first, items, markers, locale, theme.type]);

    const page = useCallback((by: number) => {
        const next = shiftMonth(cursor, by);
        if (next.getFullYear() < 1000 || next.getFullYear() > 9999) return;
        setCursor(next);
        changeMonth?.(dayKey(next).slice(0, 7));
    }, [cursor, changeMonth]);

    return {
        theme, weeks, heading, month, cursor, setCursor, page,
        selected: dayKey(day), today: dayKey(new Date()),
        muted: theme.type === "light" ? "#525b67" : "#cdd4df",
    };
}
