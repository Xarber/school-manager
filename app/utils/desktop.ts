// Native builds never load the Tauri bridge.
export const isDesktop = false;

export async function openDesktopLogin(_url: string): Promise<void> {
    throw new Error("Desktop sign-in is unavailable.");
}
