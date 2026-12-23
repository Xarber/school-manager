import { useUserData } from "@/data/UserDataContext";
import { createContext, useContext, useEffect } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { colors, Scheme, themeList } from "./colors";
import { isExpoGo } from "@/data/datamanager";

let getAppIconName = ()=>null as string | null;
let setAlternateAppIcon = (name: string | null)=>Promise.resolve(null) as Promise<string | null>;
let supportsAlternateIcons = false;

const ThemeContext = createContext<Scheme>("light");

export function pascalCase(s: string) {
    s = s.replace(/(\w)(\w*)/g,
        function(g0,g1,g2){return g1.toUpperCase() + g2.toLowerCase();});
    return s.replaceAll("-", "").replaceAll(" ", "");
}

export function rgbStringToHex(input: string): string | null {
    if (input.startsWith("#")) return input; // already hex
    const match = input
        .replace(/rgba?\(/, "")
        .replace(")", "")
        .split(/[\s,]+/)
        .filter(Boolean);

    if (match.length < 3) return null;

    const [r, g, b, a] = match.map(Number);

    const clamp = (v: number) =>
        Math.max(0, Math.min(255, Math.round(v)));

    const toHex = (v: number) =>
        clamp(v).toString(16).padStart(2, "0");

    const hex =
        "#" +
        toHex(r) +
        toHex(g) +
        toHex(b) +
        (a !== undefined ? toHex(a * 255) : "");

    return hex;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const systemScheme = useColorScheme() ?? "light";
    const userData = useUserData();
    const userTheme = userData.data.settings?.theme;
    const scheme = (userTheme === "system" ? systemScheme : userTheme ?? systemScheme) as Scheme;

    useEffect(() => {
        if (isExpoGo) return;

        (async () => {
            try {
                const mod = require("expo-alternate-app-icons");
                if (mod && Platform.OS != "web") {
                    getAppIconName = mod.getAppIconName;
                    setAlternateAppIcon = mod.setAlternateAppIcon;
                    supportsAlternateIcons = true;
                }
            } catch (e) {
                if (e instanceof Error) console.warn("[THEMES] Failed to load expo-alternate-app-icons", e.message);
            }
        })();
    }, []);

    useEffect(() => {
        if (!userTheme) return;
        const lightOrDark = colors[scheme].type;

        if (Platform.OS !== "web") {
            Appearance.setColorScheme(userTheme === "system" ? "unspecified" : lightOrDark);
        }

        if (Platform.OS === "web") {
            // rimuovi vecchio meta se esiste
            const existingColor = document.querySelector('meta[name="color-scheme"]');
            if (existingColor) document.head.removeChild(existingColor);
            const existingTheme = document.querySelector('meta[name="theme-color"]');
            if (existingTheme) document.head.removeChild(existingTheme);


            const metaColor = document.createElement("meta");
            metaColor.name = "color-scheme";
            metaColor.content = lightOrDark;
            document.head.appendChild(metaColor);

            const metaTheme = document.createElement("meta");
            metaTheme.name = "theme-color";
            metaTheme.content = rgbStringToHex(colors[scheme].background) as string;
            document.head.appendChild(metaTheme);
        }
    }, [scheme, userTheme]);

    useEffect(() => {
        if (!supportsAlternateIcons) return;

        const userTheme = userData.data.settings?.theme;
        if (!userTheme || userData.loading === true) return;

        const updateIcon = async () => {
            const currentAppIcon = getAppIconName();
            await new Promise(r => setTimeout(r, 500));
            try {
                if (themeList.special.includes(userTheme) || themeList.hidden.includes(userTheme)) {
                    let specialIconName = pascalCase(`icon-${userTheme}`);
                    if (currentAppIcon != specialIconName) {
                        console.warn(`[THEMES] ${currentAppIcon ?? "Default"} -> ${specialIconName}`);
                        await setAlternateAppIcon(specialIconName);
                    }
                } else {
                    if (currentAppIcon != null) {
                        console.warn(`[THEMES] ${currentAppIcon} -> Default`);
                        await setAlternateAppIcon(null);
                    }
                }
            } catch (e) {
                console.warn("[THEMES]", e);
            }
        };

        updateIcon();
    }, [userData.data.settings?.theme, userData.loading]);

    return (
        <ThemeContext.Provider value={scheme}>
            {children}
        </ThemeContext.Provider>
    );
}

// Preview a color scheme without changing device appearance or its app icon.
export function PreviewTheme({ scheme, children }: { scheme: "light" | "dark"; children: React.ReactNode }) {
    return <ThemeContext.Provider value={scheme}>{children}</ThemeContext.Provider>;
}

export function useThemeContext() {
    return useContext(ThemeContext);
}
