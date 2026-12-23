export type Installation = "installed" | "prompt" | "ios" | "safari" | "menu" | "none";

export function installMethod(userAgent: string, touch: number, standalone: boolean, available: boolean): Installation {
    if (standalone) return "installed";
    if (available) return "prompt";
    if (/iPad|iPhone|iPod/.test(userAgent) || /Macintosh/.test(userAgent) && touch > 1) return "ios";
    if (/Macintosh/.test(userAgent) && /Version\/(1[7-9]|[2-9]\d).*Safari/.test(userAgent)) return "safari";
    if (/Android|Chrome\/|Edg\//.test(userAgent)) return "menu";
    return "none";
}
