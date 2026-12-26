// SPDX-License-Identifier: AGPL-3.0-only
import { useMemo } from "react";
import i18n from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useTheme } from "@/constants/useThemes";
import { monthMarks, MonthProps } from "@/data/monthGrid";
import { dayKey } from "@/utils/schoolDates";

const labels = { lesson: "lesson", exam: "exam", homework: "homeworkList", personal: "private" };

export function useMonthMarks({ day, items, markers }: MonthProps) {
    const theme = useTheme();
    const { locale } = useLanguage();
    const format = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "full" }), [locale]);
    const marked = useMemo(() => monthMarks({ day, items, markers }, theme, (value, kinds) => [
        format.format(value),
        ...kinds.map(kind => i18n.t("agenda." + labels[kind])),
        dayKey(value) === dayKey(day) && i18n.t("seatCalendar.selected"),
    ].filter(Boolean).join(", ")), [day, format, items, markers, theme]);

    return { theme, locale, format, marked, muted: theme.type === "light" ? "#525b67" : "#cdd4df" };
}
