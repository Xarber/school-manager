// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, useWindowDimensions } from "@/components/Typography";
import i18n from "@/constants/i18n";
import { CalendarDay, MonthProps } from "@/data/monthGrid";
import { onDay } from "@/utils/schoolDates";
import { useMonthMarks, weekdays } from "./useMonthMarks";

const t = (key: string) => i18n.t("monthGrid." + key);
const adjust = [{ name: "increment" }, { name: "decrement" }];

type CellProps = {
    day: CalendarDay;
    selected: boolean;
    today: boolean;
    color: string;
    fill: string;
    choose: (day: CalendarDay) => void;
};

const Day = memo(function Day({ day, selected, today, color, fill, choose }: CellProps) {
    const label = today ? i18n.t("agenda.today") + ", " + day.label : day.label;
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label}
            onPress={() => choose(day)} style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
            <View style={[styles.number, {
                backgroundColor: selected ? fill : undefined,
                borderColor: today && !selected ? color : "transparent",
            }]}>
                <Text style={{ color: selected ? "#fff" : color, fontSize: 16,
                    fontWeight: selected || today ? "700" : "500", fontVariant: ["tabular-nums"] }}>
                    {day.date.getDate()}
                </Text>
                <View style={styles.dots}>
                    {day.dots.map(dot => (
                        <View key={dot.key} style={[styles.dot, { backgroundColor: selected ? "#fff" : dot.color }]} />
                    ))}
                </View>
            </View>
        </Pressable>
    );
});

function Month(props: MonthProps) {
    const { day, select } = props;
    const { theme, weeks, heading, month, cursor, setCursor, page, selected, today, muted } = useMonthMarks(props);
    const { fontScale } = useWindowDimensions();
    const [width, setWidth] = useState(0);
    const viewport = useRef<ComponentRef<typeof ScrollView>>(null);
    const names = i18n.t("components.calendar.localeconfig.dayNamesShort") as unknown as string[];
    const minimum = 7 * Math.ceil(24 * fontScale + 4);
    const scroll = width > 0 && width < minimum;
    const compact = width > 0 && width < 7 * 33 * fontScale;

    // Keep an entire week visible whenever possible. At very large type
    // sizes let the week scroll, keeping the chosen column in view.
    const column = (cursor.getDay() + 6) % 7;
    useLayoutEffect(() => {
        if (scroll) viewport.current?.scrollTo({ x: Math.max(0, (column + 0.5) * minimum / 7 - width / 2), animated: false });
    }, [scroll, column, minimum, width]);

    const choose = useCallback((cell: CalendarDay) => {
        setCursor(cell.date);
        select(onDay(day, cell.key) ?? cell.date);
    }, [day, select, setCursor]);

    // Claim only a deliberate horizontal swipe. The containing page still
    // handles vertical movement, including a pull to refresh.
    const swipe = useMemo(() => PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
            numberActiveTouches === 1 && Math.abs(dx) > Math.max(12, Math.abs(dy) * 2),
        onPanResponderRelease: (_, { dx, dy }) => {
            if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 2)) page(dx < 0 ? 1 : -1);
        },
    }), [page]);

    function arrow(by: number) {
        return (
            <Pressable accessibilityRole="button" accessibilityLabel={t(by < 0 ? "previous" : "next")}
                style={({ pressed }) => [styles.arrow, pressed && styles.pressed]} onPress={() => page(by)}>
                <Ionicons accessible={false} aria-hidden color={theme.link} size={22}
                    name={by < 0 ? "chevron-back" : "chevron-forward"} />
            </Pressable>
        );
    }

    const grid = (
        <View style={scroll && { width: minimum }}>
            <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {weekdays.map(index => (
                    <Text key={index} style={[styles.weekday, { color: muted }]}>
                        {compact ? names[index].slice(0, 2) : names[index]}
                    </Text>
                ))}
            </View>
            {weeks.map(week => (
                <View key={week[0].key} style={styles.week}>
                    {week.map(cell => (
                        <Day key={cell.key} day={cell} selected={selected === cell.key} today={cell.key === today}
                            color={cell.key === today ? theme.link : cell.date.getMonth() === month ? theme.text : muted}
                            fill={theme.primary} choose={choose} />
                    ))}
                </View>
            ))}
        </View>
    );

    return (
        <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={styles.month}
            {...(!scroll && swipe.panHandlers)}>
            <View style={styles.week}>
                {arrow(-1)}
                <Text accessibilityRole="adjustable" accessibilityActions={adjust} accessibilityLiveRegion="polite"
                    onAccessibilityAction={({ nativeEvent }) => {
                        if (nativeEvent.actionName === "increment") page(1);
                        if (nativeEvent.actionName === "decrement") page(-1);
                    }} style={[styles.heading, { color: theme.text }]}>
                    {heading}
                </Text>
                {arrow(1)}
            </View>
            {scroll ? (
                <>
                    <Text style={[styles.hint, { color: muted }]}>{t("scroll")}</Text>
                    <ScrollView horizontal ref={viewport}>{grid}</ScrollView>
                </>
            ) : grid}
        </View>
    );
}

export default function MonthGrid(props: MonthProps) {
    // Only explicit jumps, such as Today, reset month browsing.
    return <Month key={props.calendarId} {...props} />;
}

const styles = StyleSheet.create({
    month: { marginHorizontal: -6, gap: 4 },
    week: { flexDirection: "row", alignItems: "center" },
    heading: { flex: 1, textAlign: "center", fontSize: 19, fontWeight: "600", letterSpacing: -0.3 },
    arrow: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
    hint: { fontSize: 14, textAlign: "center" },
    weekday: { flex: 1, fontSize: 13, fontWeight: "600", paddingVertical: 5, textAlign: "center" },
    cell: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingVertical: 2 },
    number: { minWidth: 38, minHeight: 38, maxWidth: "100%", paddingTop: 4, paddingBottom: 8,
        borderRadius: 28, borderWidth: 1, alignItems: "center", justifyContent: "center" },
    dots: { flexDirection: "row", gap: 2, position: "absolute", bottom: 3 },
    dot: { width: 4, height: 4, borderRadius: 2 },
    pressed: { opacity: 0.6 },
});
