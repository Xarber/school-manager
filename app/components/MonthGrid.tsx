import { Calendar } from "react-native-calendars";
import type { MonthProps } from "@/data/monthGrid";
import { dayKey, onDay } from "@/utils/schoolDates";
import { useMonthMarks } from "./useMonthMarks";

export default function MonthGrid(props: MonthProps) {
    const { day, select, calendarId = 0, changeMonth } = props;
    const { theme, locale, marked, muted } = useMonthMarks(props);
    const date = dayKey(day);

    return (
        <Calendar key={[theme.type, theme.primary, locale, calendarId].join("-")} markingType="multi-dot"
            firstDay={1} current={date} enableSwipeMonths markedDates={marked}
            onMonthChange={month => changeMonth?.(month.dateString.slice(0, 7))}
            theme={{
                calendarBackground: "transparent", selectedDayTextColor: "#fff",
                monthTextColor: theme.text, dayTextColor: theme.text, textSectionTitleColor: theme.text,
                todayTextColor: theme.link, arrowColor: theme.link, textDisabledColor: muted,
            }} onDayPress={choice => {
                const next = onDay(day, choice.dateString);
                if (next) select(next);
            }} />
    );
}
