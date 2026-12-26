const idleLimit = 30_000;
type Listener = () => void;

// This gesture only reveals local tools. All privileged server actions
// independently check the current principal and deployment.
export function makeDeveloperSession(now = Date.now) {
    const listeners = new Set<Listener>();
    let active = false;
    let samples = false;
    let count = 0;
    let lastTap = 0;
    let backgroundAt: number | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    function clearTimer() {
        if (timeout) clearTimeout(timeout);
        timeout = undefined;
        backgroundAt = undefined;
    }

    function close() {
        clearTimer();
        count = 0;
        lastTap = 0;
        if (!active) return;
        active = false;
        samples = false;
        for (const listener of listeners) listener();
    }

    function tap() {
        const time = now();
        count = time >= lastTap && time - lastTap < 1200 ? count + 1 : 1;
        lastTap = time;
        if (count < 3 || active) return;
        active = true;
        count = 0;
        for (const listener of listeners) listener();
    }

    function foreground(visible: boolean) {
        if (visible) {
            // Mobile operating systems can suspend timers while backgrounded.
            if (backgroundAt !== undefined && (now() < backgroundAt || now() - backgroundAt >= idleLimit)) close();
            clearTimer();
        } else if (backgroundAt === undefined) {
            count = 0;
            if (!active) return;
            backgroundAt = now();
            timeout = setTimeout(close, idleLimit);
        }
    }

    return {
        close, tap, foreground,
        subscribe(listener: Listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        current: () => active,
        samples: () => active && samples,
        toggleSamples() {
            if (!active) return;
            samples = !samples;
            for (const listener of listeners) listener();
        },
        navigate(path: string) {
            if (path !== "/profile" && !path.startsWith("/profile/")) close();
        },
    };
}

export const developer = makeDeveloperSession();

type Route = { name: string; params?: object };

function protectedPage(route: Route) {
    if (route.name !== "settings/[page]") return false;
    const { page } = (route.params ?? {}) as { page?: unknown };
    return typeof page === "string" && (page.startsWith("technical-") ||
        ["developer", "servers", "ideas", "screenshots", "technical"].includes(page));
}

// Expiring from Ideas should remove both Ideas and Developer Options.
// Return to the nearest public settings page, preserving its scroll state.
// A direct link has no such parent and needs a replacement instead.
export function developerBackDepth(routes: readonly Route[], index: number) {
    let parent = index;
    while (parent >= 0 && protectedPage(routes[parent])) parent--;
    return parent >= 0 && routes[parent]?.name === "settings/[page]" ? index - parent : 0;
}
