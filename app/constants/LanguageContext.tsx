import { getLocale, setLocale, systemLocale } from "@/constants/i18n";
import { useUserData } from "@/data/UserDataContext";
import { createContext, useContext, useEffect, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function setAppLocale(lang: string) {
    const next = !lang || lang === "system" ? systemLocale : lang;
    if (getLocale() === next) return;
    setLocale(next);
    for (const listener of listeners) listener();
}

// The isolated screenshot renderer changes locale between frames without
// a signed-in provider. Read the selected locale when that frame renders.
const LanguageContext = createContext({ get locale() { return getLocale(); }, setAppLocale });

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const locale = useSyncExternalStore(subscribe, getLocale, getLocale);
    const user = useUserData();
    const saved = user.data.settings?.language;
    useEffect(() => {
        if (!user.loading) setAppLocale(saved);
    }, [saved, user.loading]);

    return <LanguageContext.Provider value={{ locale, setAppLocale }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
    return useContext(LanguageContext);
}
