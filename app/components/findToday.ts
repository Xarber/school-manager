import { dayKey } from "@/utils/schoolDates";
import { localeMap } from "@/constants/i18n";

function capitalizeFirst(str: string) {
    if (!str) return str;
    return str[0].toUpperCase() + str.slice(1);
}

export default function findToday(language: any, day?: string) {
    day ??= dayKey(new Date());

    const locale = language.locale;
    const dateLocale = localeMap[locale];
    const deviceLocale = dateLocale ?? Intl.DateTimeFormat().resolvedOptions().locale;

    return capitalizeFirst(new Date(day.length === 10 ? day + "T12:00" : day).toLocaleDateString(deviceLocale, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }));
}