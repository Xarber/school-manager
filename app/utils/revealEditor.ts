// SPDX-License-Identifier: AGPL-3.0-only
import { Platform, type ScrollViewInstance, TextInput } from "react-native";

// Keyboard avoidance resizes the board after the input has taken focus.
// Move just enough to expose that field, leaving the inbox and zoom alone.
export function revealEditor(board: ScrollViewInstance | null) {
    const frame = board?.getNativeScrollRef();
    if (!frame) return;

    let field;
    if (Platform.OS === "web") {
        const target = document.activeElement;
        if (window.visualViewport && window.visualViewport.scale !== 1) return;
        if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
        if (!(frame instanceof HTMLElement) || !frame.contains(target)) return;
        field = target.getBoundingClientRect();
    } else {
        const target = TextInput.State.currentlyFocusedInput();
        if (!target || !frame.contains(target)) return;
        field = target.getBoundingClientRect();
    }

    const bounds = frame.getBoundingClientRect();
    if (!bounds.height || !field.height) return;
    const top = field.top - bounds.top;
    const bottom = field.bottom - bounds.bottom;
    // For oversized fields, keep the first line at the top.
    const delta = Math.min(top, Math.max(0, bottom));
    if (delta) frame.scrollTo({ y: Math.max(0, frame.scrollTop + delta), animated: false });
}
