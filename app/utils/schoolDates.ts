const two = (value: number) => String(value).padStart(2, "0");

// Calendar controls work with the local school day. Convert to an instant
// only at the API boundary, where older records can also carry a UTC suffix.
export function dayKey(date: Date) {
    return [String(date.getFullYear()).padStart(4, "0"), two(date.getMonth() + 1), two(date.getDate())].join("-");
}

export function timeKey(date: Date) {
    return two(date.getHours()) + ":" + two(date.getMinutes());
}

export function onDay(date: Date, day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const [year, month, number] = day.split("-").map(Number);
    const next = new Date(date.getTime());
    // Set all three fields together. Moving from March 31 to February
    // otherwise rolls forward into March before the day is applied.
    next.setFullYear(year, month - 1, number);
    return year >= 1000 && dayKey(next) === day && timeKey(next) === timeKey(date) ? next : null;
}

export function atTime(date: Date, time: string) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const [hours, minutes] = time.split(":").map(Number);
    const next = new Date(date.getTime());
    next.setHours(hours, minutes, 0, 0);
    return timeKey(next) === time && dayKey(next) === dayKey(date) ? next : null;
}

export function schoolDate(value: string) {
    return new Date(value.replace(" ", "T"));
}

export function addDays(date: Date, count: number) {
    const next = new Date(date.getTime());
    next.setDate(next.getDate() + count);
    return next;
}
