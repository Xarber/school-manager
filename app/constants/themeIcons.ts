// SPDX-License-Identifier: AGPL-3.0-only
import type { Palette } from "./appearance";

// Always use the project's original artwork, including its appearance
// variants. The normal themes share School Manager's original icon.
export function themeIcon(theme: Palette): number {
    switch (theme.scheme) {
        case "rainbow": return require("@/assets/icons/icon-rainbow/icon-rainbow-light.png");
        case "redgradient": return require("@/assets/icons/icon-redgradient/icon-redgradient-dark.png");
        case "exams": return require("@/assets/icons/icon-exams/icon-exams-dark.png");
        default: return theme.type === "dark"
            ? require("@/assets/icons/icon-default/icon-default-dark.png")
            : require("@/assets/icons/icon-default/icon-default-light.png");
    }
}
