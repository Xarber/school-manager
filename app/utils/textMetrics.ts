// SPDX-License-Identifier: AGPL-3.0-only
import type { TextStyle } from "react-native";

// Tables are indexed by the original sp size. Entries are measured in
// layout units (dp) by the activity, with one update per text size change.
export type TextMetrics = {
    scale: number;
    sizes: number[];
    heights: number[];
};

function points(value: unknown) {
    return typeof value === "number" ? value : 0;
}

export function measuredStyle(metrics: TextMetrics, style: TextStyle | null | undefined, editor: boolean) {
    const sp = style?.fontSize;
    if (!sp || !style) return;
    const fontSize = metrics.sizes[sp];
    if (!fontSize) return;

    const result: { fontSize: number; lineHeight?: number; letterSpacing?: number; minHeight?: number } = { fontSize };
    if (style.lineHeight) {
        const height = metrics.sizes[style.lineHeight];
        if (!height) return;
        result.lineHeight = height;
    }
    if (style.letterSpacing) result.letterSpacing = style.letterSpacing * metrics.sizes[1];

    // A filled input can retain its previous content measurement until
    // the next keystroke. Reserve a full line plus the existing insets.
    if (editor && style.height == null && typeof style.minHeight === "number") {
        const padding = style.paddingVertical ?? style.padding;
        const top = points(style.paddingTop ?? padding) + points(style.borderTopWidth ?? style.borderWidth);
        const bottom = points(style.paddingBottom ?? padding) + points(style.borderBottomWidth ?? style.borderWidth);
        const line = Math.max(metrics.heights[sp], result.lineHeight ?? 0);
        result.minHeight = Math.max(style.minHeight, Math.ceil(line + top + bottom));
    }
    return result;
}
