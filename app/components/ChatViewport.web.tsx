// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, PropsWithChildren, useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// React Native Web also calls its drag handler on programmatic scroll.
// Returning to a reply or revealing a filtered row must not blur the editor.
export const keyboardDismissMode = "none";

export default function ChatViewport({ children, onCompactChange }: PropsWithChildren<{ onCompactChange?: (compact: boolean) => void }>) {
    const frame = useRef<ComponentRef<typeof View>>(null);
    const { bottom } = useSafeAreaInsets();
    const [cover, setCover] = useState({ top: 0, bottom: 0 });

    // A mobile keyboard can shrink and pan the visible part of the page
    // without resizing the layout. Adjust only this room. Pinch zoom and
    // scrolling a magnified page should remain under the user's control.
    const measure = useCallback(() => {
        const viewport = window.visualViewport;
        if (!viewport || !(frame.current instanceof HTMLElement)) return;
        const bounds = frame.current.getBoundingClientRect();
        if (!bounds.height) return;
        const top = viewport.scale === 1 ? Math.max(0, viewport.offsetTop - bounds.top) : 0;
        const hidden = viewport.scale === 1 ? Math.max(0, bounds.bottom - viewport.offsetTop - viewport.height) : 0;
        // Keep class tabs and the draft reachable even if only one toolbar
        // fits above a landscape keyboard. Restore the title on dismissal.
        onCompactChange?.(bounds.height - top - Math.max(bottom, hidden) < 180);
        setCover(previous => previous.top === top && previous.bottom === hidden ? previous : { top, bottom: hidden });
    }, [bottom, onCompactChange]);

    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        measure();
        viewport.addEventListener("resize", measure);
        viewport.addEventListener("scroll", measure);
        return () => {
            viewport.removeEventListener("resize", measure);
            viewport.removeEventListener("scroll", measure);
        };
    }, [measure]);

    return (
        <View ref={frame} onLayout={measure} style={{
            flex: 1, minWidth: 0, minHeight: 0, paddingTop: cover.top, paddingBottom: Math.max(bottom, cover.bottom) + 8,
        }}>
            {children}
        </View>
    );
}
