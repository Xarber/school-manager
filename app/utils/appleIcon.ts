// SPDX-License-Identifier: AGPL-3.0-only
type AppleIcons = Pick<typeof import("expo-alternate-app-icons"), "getAppIconName" | "setAlternateAppIcon">;

function current(icons: AppleIcons) {
    const name = icons.getAppIconName();
    return name === "IconDefault" ? null : name;
}

// An iOS confirmation can outlive a React render. Keep system prompts
// intact and serialize changes, but never block the next one indefinitely.
// Only the value read back from UIKit can confirm an applied appearance.
export async function selectAppleIcon(icons: AppleIcons, selected: string | null) {
    if (current(icons) === selected) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const deadline = new Promise<void>(resolve => { timer = setTimeout(resolve, 10_000); });
        await Promise.race([icons.setAlternateAppIcon(selected), deadline]);
        if (current(icons) !== selected) throw new Error("Launcher did not confirm the requested icon");
    } finally {
        clearTimeout(timer);
    }
}
