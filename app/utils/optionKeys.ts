// SPDX-License-Identifier: AGPL-3.0-only
import { Platform, type PressableProps } from "react-native";

// React Native Web handles Enter on Pressable, but only treats Space
// as a press for buttons. Use the same click path as a pointer so an
// option keeps its existing validation and disabled state.
const onKeyDown: PressableProps["onKeyDown"] = press => {
    const event: unknown = press.nativeEvent;
    const row: unknown = press.currentTarget;
    if (!(event instanceof KeyboardEvent) || !(row instanceof HTMLElement)) return;
    if (event.defaultPrevented || event.target !== row || event.isComposing
        || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey
        || row.matches('button, input, [aria-disabled="true"]')) return;

    if (event.key === " ") {
        event.preventDefault();
        if (!event.repeat) row.click();
        return;
    }

    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step || row.getAttribute("role") !== "radio") return;

    // Keep arrow navigation inside this group. In particular, never
    // follow a time slot into the separate confirmation action.
    const group = row.closest('[role="radiogroup"]');
    if (!group) return;
    const choices = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'))
        .filter(item => item.closest('[role="radiogroup"]') === group);
    const index = choices.indexOf(row);
    if (index === -1) return;
    event.preventDefault();
    const next = choices[(index + step + choices.length) % choices.length];
    next.focus();
    if (next.getAttribute("aria-checked") !== "true") next.click();
};

export const optionKeys = Platform.OS === "web" ? { onKeyDown } : {};
