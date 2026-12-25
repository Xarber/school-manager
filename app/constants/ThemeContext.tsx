import { createContext, useContext, useEffect, useMemo } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { useUserData } from "@/data/UserDataContext";
import { activeTheme, palette, schemeFor } from "./appearance";
import { colors } from "./colors";

const ThemeContext = createContext(palette(colors.light, {}));

function setMeta(name: string, value: string) {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="' + name + '"]');
    if (!meta) {
        meta = document.createElement("meta");
        meta.name = name;
        document.head.appendChild(meta);
    }
    meta.content = value;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const system = useColorScheme() === "dark" ? "dark" : "light";
    const { data, loading } = useUserData();
    const { accent, tintBackground } = data.settings || {};
    const theme = activeTheme(data.settings?.theme, data.themeGrant);
    const scheme = schemeFor(theme, system);
    const current = useMemo(() => ({ ...palette(colors[scheme], { theme, accent, tintBackground }), scheme }),
        [theme, scheme, accent, tintBackground]);

    useEffect(() => {
        if (loading) return;
        if (Platform.OS === "web") {
            setMeta("color-scheme", current.type);
            setMeta("theme-color", current.background);
            document.documentElement.style.colorScheme = current.type;
        } else {
            // Unknown values from an older app fall back to the system. Never
            // write a correction to the account while rendering a preference.
            Appearance.setColorScheme(theme && theme === scheme ? current.type : "auto");
        }
    }, [loading, current, scheme, theme]);

    return <ThemeContext.Provider value={current}>{children}</ThemeContext.Provider>;
}

// Keep content captures independent of the current user's custom colors.
export function PreviewTheme({ scheme, children }: { scheme: "light" | "dark"; children: React.ReactNode }) {
    const current = useMemo(() => palette(colors[scheme], {}), [scheme]);
    return <ThemeContext.Provider value={current}>{children}</ThemeContext.Provider>;
}

export function useThemeContext() {
    return useContext(ThemeContext);
}
