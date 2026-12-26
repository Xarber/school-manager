import { Calendar } from "react-native-calendars";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import type { Activity } from "@/data/agenda";
import { dayKey, onDay } from "@/utils/schoolDates";

type Marked = Record<string, { dots?: { key: string; color: string }[]; selected?: boolean; selectedColor?: string; accessibilityLabel?: string }>;

type Props = {
    day: Date;
    items?: Activity[];
    markers?: { key: string; label: string; color: string }[];
    select: (date: Date) => void;
    calendarId?: number;
    changeMonth?: (month: string) => void;
};

export default function MonthGrid({ day, items = [], markers = [], select, calendarId = 0, changeMonth }: Props) {
    const theme = useTheme();
    const { locale } = useLanguage();
    const date = dayKey(day);
    const marked: Marked = {};
    const colors = theme.type === "light"
        ? { exam: "#b22939", homework: "#145aa4", lesson: "#167556", personal: "#6d43b0" }
        : { exam: "#ff939f", homework: "#9cc9ff", lesson: "#8ce0b8", personal: "#d8baff" };
    for (const item of items) {
        const key = dayKey(item.date);
        const kind = item.personal || item.kind === "goal" || item.kind === "session" ? "personal" : item.kind;
        const dots = marked[key]?.dots || [];
        if (!dots.some(dot => dot.key === kind)) dots.push({ key: kind, color: colors[kind] });
        marked[key] = { dots };
    }
    for (const { key, label, color } of markers) {
        marked[key] = { dots: [{ key, color }], accessibilityLabel: label };
    }
    marked[date] = { ...marked[date], selected: true, selectedColor: theme.primary };
    return (
        <Calendar key={[theme.type, theme.primary, locale, calendarId].join("-")} markingType="multi-dot"
            firstDay={1} current={date} enableSwipeMonths markedDates={marked}
            onMonthChange={month => changeMonth?.(month.dateString.slice(0, 7))}
            theme={{
                calendarBackground: "transparent", selectedDayTextColor: "#fff",
                monthTextColor: theme.text, dayTextColor: theme.text, textSectionTitleColor: theme.text,
                todayTextColor: theme.link, arrowColor: theme.link, textDisabledColor: theme.disabled,
            }} onDayPress={choice => {
                const next = onDay(day, choice.dateString);
                if (next) select(next);
            }} />
    );
}
