// SPDX-License-Identifier: AGPL-3.0-only
import { KeyboardEvent, TouchEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { calendarMove, calendarWeeks, MonthProps, shiftMonth } from "@/data/monthGrid";
import { dayKey } from "@/utils/schoolDates";
import { useMonthMarks } from "./useMonthMarks";
import "./monthGrid.css";

const t = (key: string) => i18n.t("monthGrid." + key);
const weekdays = [1, 2, 3, 4, 5, 6, 0];
const localNoon = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);

function Month(props: MonthProps) {
    const { day, select, changeMonth } = props;
    const { theme, locale, format, marked, muted } = useMonthMarks(props);
    const [cursor, setCursor] = useState(() => localNoon(day));
    const focusDay = useRef(false);
    const active = useRef<HTMLButtonElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const touch = useRef<{ x: number; y: number } | null>(null);
    const heading = useId();
    const help = useId();
    const today = dayKey(new Date());
    const names = i18n.t("components.calendar.localeconfig.dayNames") as unknown as string[];
    const short = i18n.t("components.calendar.localeconfig.dayNamesShort") as unknown as string[];

    // Navigation moves focus without choosing a date or changing a reservation.
    // Leave focus on the arrow buttons when paging through several months.
    useLayoutEffect(() => {
        const container = viewport.current;
        const button = active.current;
        if (button && container) {
            if (focusDay.current) button.focus();
            // With large text the week scrolls independently of the rest of the page.
            const bounds = container.getBoundingClientRect();
            const cell = button.getBoundingClientRect();
            if (cell.left < bounds.left) container.scrollLeft += cell.left - bounds.left;
            if (cell.right > bounds.right) container.scrollLeft += cell.right - bounds.right;
        }
        focusDay.current = false;
    }, [cursor]);

    function move(event: KeyboardEvent, date: Date) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const next = calendarMove(date, event.key, event.shiftKey);
        if (!next) return;
        event.preventDefault();
        if (next.getFullYear() < 1000 || next.getFullYear() > 9999) return;
        focusDay.current = true;
        setCursor(next);
    }

    function page(by: number) {
        const next = shiftMonth(cursor, by);
        if (next.getFullYear() < 1000 || next.getFullYear() > 9999) return;
        setCursor(next);
        changeMonth?.(dayKey(next).slice(0, 7));
    }

    function swipe(event: TouchEvent) {
        const start = touch.current;
        touch.current = null;
        if (!start || event.touches.length || event.changedTouches.length !== 1) return;
        const container = viewport.current;
        if (container && container.scrollWidth > container.clientWidth) return;
        const { clientX, clientY } = event.changedTouches[0];
        const distance = clientX - start.x;
        if (Math.abs(distance) > Math.max(50, Math.abs(clientY - start.y) * 2)) page(distance < 0 ? 1 : -1);
    }

    return (
        <div className="sm-month" style={{ color: theme.text }}>
            <div className="sm-month-title" style={{ color: theme.link }}>
                <button type="button" aria-label={t("previous")} onClick={() => page(-1)}>
                    <Ionicons aria-hidden name="chevron-back" color="currentColor" size={20} />
                </button>
                <h3 id={heading} aria-live="polite" aria-atomic="true" style={{ color: theme.text }}>
                    {cursor.toLocaleDateString(locale, { month: "long", year: "numeric" })}
                </h3>
                <button type="button" aria-label={t("next")} onClick={() => page(1)}>
                    <Ionicons aria-hidden name="chevron-forward" color="currentColor" size={20} />
                </button>
            </div>
            <span hidden id={help}>{t("help")}</span>
            <div className="sm-month-scroll-hint" style={{ color: muted }}>
                <Ionicons aria-hidden name="swap-horizontal-outline" size={18} color="currentColor" />
                <span>{t("scroll")}</span>
            </div>
            <div className="sm-month-viewport" ref={viewport}>
                <table role="grid" aria-labelledby={heading} aria-describedby={help}
                    onTouchStart={event => {
                        const point = event.touches[0];
                        touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
                    }}
                    onTouchCancel={() => { touch.current = null; }} onTouchEnd={swipe}>
                    <thead>
                        <tr style={{ color: muted }}>
                            {weekdays.map(index => (
                                <th key={index} scope="col" abbr={names[index]} aria-label={names[index]}>{short[index]}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {calendarWeeks(cursor).map(week => (
                            <tr key={dayKey(week[0])}>
                                {week.map(date => {
                                    const key = dayKey(date);
                                    const mark = marked[key];
                                    const current = key === today;
                                    const selected = !!mark?.selected;
                                    const focused = key === dayKey(cursor);
                                    const normal = date.getMonth() === cursor.getMonth() ? theme.text : muted;
                                    const color = selected ? "#fff" : current ? theme.link : normal;
                                    return (
                                        <td key={key} aria-selected={selected}>
                                            <button type="button" ref={focused ? active : undefined} tabIndex={focused ? 0 : -1}
                                                aria-label={mark?.accessibilityLabel || format.format(date)}
                                                aria-current={current ? "date" : undefined}
                                                style={{ color, backgroundColor: mark?.selectedColor }}
                                                onKeyDown={event => move(event, date)}
                                                onClick={() => { setCursor(date); select(date); }}>
                                                <time dateTime={key}>{date.getDate()}</time>
                                                <span aria-hidden="true">
                                                    {mark?.dots?.map(dot => <i key={dot.key}
                                                        style={{ backgroundColor: selected ? dot.selectedDotColor : dot.color }} />)}
                                                </span>
                                            </button>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export default function MonthGrid(props: MonthProps) {
    // Today and the exam calendar's next/previous date are explicit jumps.
    return <Month key={props.calendarId} {...props} />;
}
