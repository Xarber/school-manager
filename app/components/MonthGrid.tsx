import { Ionicons } from "@expo/vector-icons";
import { Calendar } from "react-native-calendars";
import type { MonthProps } from "@/data/monthGrid";
import { dayKey, onDay } from "@/utils/schoolDates";
import { useMonthMarks } from "./useMonthMarks";

export default function MonthGrid(props: MonthProps) {
    const { day, select, calendarId = 0, changeMonth } = props;
    const { theme, locale, marked, muted } = useMonthMarks(props);
    const date = dayKey(day);

    // The calendar's PNG arrows can still be decoding when the month
    // appears. Keep its swipe and adjustable header, using our icon font.
    return (
        <Calendar key={[theme.type, theme.primary, locale, calendarId].join("-")} markingType="multi-dot"
            firstDay={1} current={date} enableSwipeMonths markedDates={marked}
            renderArrow={direction => (
                <Ionicons accessible={false} aria-hidden color={theme.link} size={22}
                    name={direction === "left" ? "chevron-back" : "chevron-forward"} />
            )}
            onMonthChange={month => changeMonth?.(month.dateString.slice(0, 7))}
            theme={{
                calendarBackground: "transparent", selectedDayTextColor: "#fff",
                monthTextColor: theme.text, dayTextColor: theme.text, textSectionTitleColor: theme.text,
                todayTextColor: theme.link, textDisabledColor: muted,
            }} onDayPress={choice => {
                const next = onDay(day, choice.dateString);
                if (next) select(next);
            }} />
    );
}
