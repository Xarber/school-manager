import { Calendar } from "react-native-calendars";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import type { Activity } from "@/data/agenda";
import { dayKey, onDay } from "@/utils/schoolDates";

type Marked = Record<string, { dots?: { key: string; color: string }[]; selected?: boolean; selectedColor?: string }>;

type Props = { day: Date; items: Activity[]; select: (date: Date) => void; calendarId?: number };

export default function MonthGrid({ day, items, select, calendarId = 0 }: Props) {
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
    marked[date] = { ...marked[date], selected: true, selectedColor: theme.primary };
    return (
        <Calendar key={[theme.type, theme.primary, locale, calendarId].join("-")} markingType="multi-dot"
            firstDay={1} current={date} enableSwipeMonths markedDates={marked}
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
