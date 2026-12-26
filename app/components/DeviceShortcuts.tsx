import { useEffect } from "react";
import { router, usePathname } from "expo-router";
import { useAppLockContext } from "@/constants/AuthContext";
import { canOpenShortcut, schoolActions } from "@/data/shortcuts";

// Installed web shortcuts use the manifest. Route a notification through
// the existing window when possible, preserving the current back stack.
export default function DeviceShortcuts() {
    const pathname = usePathname();
    const { isAuthenticated } = useAppLockContext();
    useEffect(() => {
        if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
        const open = (event: MessageEvent) => {
            if (!isAuthenticated || event.data?.type !== "OPEN_REGISTER" || !event.source
                || event.source !== navigator.serviceWorker.controller) return;
            const path = schoolActions.resolve("notification", "registry");
            if (path && canOpenShortcut(pathname)) router.push(path);
        };
        navigator.serviceWorker.addEventListener("message", open);
        return () => navigator.serviceWorker.removeEventListener("message", open);
    }, [isAuthenticated, pathname]);
    return null;
}
