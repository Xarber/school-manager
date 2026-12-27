// SPDX-License-Identifier: AGPL-3.0-only
import { ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { Member, memberLabel } from "@/data/register";
import { bookingDays, seatCards } from "@/data/seatCalendar";
import { Slot } from "@/data/examSeats";
import { dayKey, onDay } from "@/utils/schoolDates";
import MonthGrid from "./MonthGrid";
import { Action, Note, Row } from "./SchoolControls";

const t = (key: string) => i18n.t("seatCalendar." + key);
const enter = FadeIn.duration(140).reduceMotion(ReduceMotion.System);
const fullDate = (date: Date) => date.toLocaleDateString(i18n.locale, { dateStyle: "full" });

type Audience = { self: string; students?: never } | { self?: never; students: Member[] };

function Seats({ slot, self, students }: Audience & { slot: Slot }) {
    const theme = useTheme();
    const [limit, setLimit] = useState(8);
    const cards = seatCards(slot, self);

    return (
        <View style={{ gap: 8 }}>
            <View style={styles.grid}>
                {cards.slice(0, limit).map((seat, index) => {
                    const open = seat === "free";
                    const member = typeof seat === "object" ? students?.find(item => item._id === seat.member) : null;
                    const label = typeof seat === "string" ? t(seat)
                        : member ? memberLabel(member) : i18n.t("examSchedule.former");
                    const color = seat === "mine" ? theme.link : theme.text;
                    return (
                        <View key={index} accessible accessibilityRole="image"
                            accessibilityLabel={i18n.t("seatCalendar.seat", { index: index + 1, status: label })}
                            style={[styles.seat, { backgroundColor: theme.background,
                                borderColor: open ? theme.disabled : color, borderStyle: open ? "dashed" : "solid" }]}>
                            {!open && <>
                                <Ionicons accessible={false} aria-hidden name="person-outline" size={16} color={color} />
                                <Text style={{ flexShrink: 1, color, fontSize: 14 }}>{label}</Text>
                            </>}
                        </View>
                    );
                })}
            </View>
            {slot.availability === -1 && <Note>{t("unlimited")}</Note>}
            {cards.length > limit && <Action label={t("more")} onPress={() => setLimit(size => size + 12)} />}
        </View>
    );
}

type Props = Audience & {
    dates: Slot[];
    now: number;
    children: (slot: Slot) => ReactNode;
    onSelectDay?: () => void;
};

export default function ExamCalendar({ dates, now, children, onSelectDay, ...audience }: Props) {
    const theme = useTheme();
    const { days, first } = bookingDays(dates, now, audience.self);
    const [selected, setSelected] = useState<Date>();
    const [calendarId, reset] = useState(0);
    if (!first) return null;

    const day = selected || first.date;
    const key = dayKey(day);
    const current = days.find(item => item.key === key);
    const previous = days.filter(item => item.key < key).at(-1);
    const next = days.find(item => item.key > key);
    const colors = theme.type === "light"
        ? { full: "#b22939", open: "#167556", mine: "#145aa4" }
        : { full: "#ff939f", open: "#8ce0b8", mine: "#9cc9ff" };
    const markers = days.map(item => ({
        key: item.key, color: colors[item.status],
        label: [fullDate(item.date), t(item.status), item === current && t("selected")].filter(Boolean).join(", "),
    }));

    const choose = (value: Date, jump = false) => {
        if (dayKey(value) === key) return;
        onSelectDay?.();
        setSelected(value);
        if (jump) reset(value => value + 1);
    };

    return (
        <View style={styles.columns}>
            <View style={styles.column}>
                <MonthGrid day={day} calendarId={calendarId} markers={markers} select={choose}
                    changeMonth={month => {
                        if (key.startsWith(month)) return;
                        const target = days.find(entry => entry.key.startsWith(month))?.date || onDay(day, month + "-01");
                        if (target) choose(target);
                    }} />
                <Row>
                    {(["open", "full", "mine"] as const).filter(status => days.some(item => item.status === status)).map(status => (
                        <View key={status} style={styles.legend}>
                            <Ionicons aria-hidden accessible={false} name="ellipse" color={colors[status]} size={10} />
                            <Text style={{ color: theme.text, fontSize: 14 }}>{t(status)}</Text>
                        </View>
                    ))}
                </Row>
                {(previous || next) && <Row>
                    {previous && <Action label={t("previous")} icon="chevron-back" onPress={() => choose(previous.date, true)} />}
                    {next && <Action label={t("next")} icon="chevron-forward" onPress={() => choose(next.date, true)} />}
                </Row>}
            </View>
            {/* Show the initial reservation immediately. Only fade between days. */}
            <Animated.View style={styles.column} key={key} entering={selected ? enter : undefined}>
                <Text accessibilityLiveRegion="polite" accessibilityRole="header"
                    style={{ color: theme.text, fontSize: 17, fontWeight: "600" }}>{fullDate(day)}</Text>
                {!current && <Note>{t("empty")}</Note>}
                {current?.slots.map(slot => (
                    <View key={slot.day} style={{ gap: 8 }}>
                        {children(slot)}
                        <Seats slot={slot} {...audience} />
                    </View>
                ))}
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    columns: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 16 },
    column: { flex: 1, flexBasis: 290, minWidth: 0, maxWidth: "100%", gap: 10 },
    legend: { flexDirection: "row", alignItems: "center", gap: 6 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    seat: {
        flexDirection: "row", flexGrow: 1, flexBasis: 110, minHeight: 48, maxWidth: "100%",
        alignItems: "center", justifyContent: "center", padding: 8, gap: 6, borderWidth: 1, borderRadius: 10,
    },
});
