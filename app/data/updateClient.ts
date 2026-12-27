import { releaseSummary } from "./distribution";
import type { CheckResult, Delivery } from "./updatePolicy";
import { isDesktop } from "@/utils/desktop";

const supported = typeof window !== "undefined" && !isDesktop && !__DEV__ && "serviceWorker" in navigator;
export const supportsAutomaticDownload = false;
let registration: Promise<ServiceWorkerRegistration> | undefined;
const listeners = new Set<() => void>();

function watch(worker: ServiceWorker | null) {
    if (!worker) return;
    const changed = () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
            listeners.forEach(listener => listener());
        }
        if (["activated", "redundant", "installed"].includes(worker.state)) worker.removeEventListener("statechange", changed);
    };
    worker.addEventListener("statechange", changed);
    changed();
}

function register() {
    if (!registration) {
        registration = navigator.serviceWorker.register("/service-worker.js", { updateViaCache: "none" }).then(result => {
            result.addEventListener("updatefound", () => watch(result.installing));
            watch(result.installing);
            return result;
        }).catch(error => {
            registration = undefined;
            throw error;
        });
    }
    return registration;
}

export function listenForUpdates(onChange: (activatedId?: string) => void) {
    listeners.add(onChange);
    // Registration and caching the current version also serve offline users
    // who have turned off the app's periodic discovery checks.
    // Another tab may accept the update while this one is editing. Clear
    // only the matching offer, even offline, without refreshing this page.
    const activated = () => {
        const worker = navigator.serviceWorker.controller;
        if (!worker) return;
        void releaseFrom(worker).then(({ id }) => {
            if (listeners.has(onChange) && /^[a-f0-9]{24}$/.test(id)) onChange(id);
        }).catch(() => {});
    };
    if (supported) {
        navigator.serviceWorker.addEventListener("controllerchange", activated);
        void register().catch(() => {});
    }
    return () => {
        listeners.delete(onChange);
        if (supported) navigator.serviceWorker.removeEventListener("controllerchange", activated);
    };
}

function askWorker<T>(worker: ServiceWorker, type: "GET_RELEASE" | "CHECK_OFFLINE") {
    return new Promise<T>((resolve, reject) => {
        const channel = new MessageChannel();
        const finish = () => {
            channel.port1.close();
            clearTimeout(timeout);
        };
        const timeout = setTimeout(() => {
            finish();
            reject(new Error("The web app did not respond."));
        }, 5000);
        channel.port1.onmessage = event => {
            finish();
            resolve(event.data);
        };
        try {
            worker.postMessage({ type }, [channel.port2]);
        } catch (error) {
            finish();
            reject(error);
        }
    });
}

function releaseFrom(worker: ServiceWorker) {
    return askWorker<{ id: string; notes: unknown }>(worker, "GET_RELEASE");
}

export type OfflineState = "preparing" | "ready" | "unavailable";

// Registration is shared with the updater. A worker can be installing
// or waiting for approval, so only ask the one serving this window.
export function watchOfflineAccess(show: (state: OfflineState) => void) {
    if (!supported) {
        show("unavailable");
        return;
    }

    const container = navigator.serviceWorker;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
        const current = ++generation;
        const worker = container.controller;
        clearTimeout(timer);
        if (!worker) {
            show("preparing");
            timer = setTimeout(() => show("unavailable"), 60_000);
            return;
        }
        void askWorker<boolean>(worker, "CHECK_OFFLINE").catch(() => false).then(ready => {
            if (generation === current && worker === container.controller) {
                show(ready === true ? "ready" : "unavailable");
            }
        });
    };

    container.addEventListener("controllerchange", check);
    window.addEventListener("pageshow", check);
    check();
    return () => {
        generation++;
        clearTimeout(timer);
        container.removeEventListener("controllerchange", check);
        window.removeEventListener("pageshow", check);
    };
}

async function browserUpdate(worker: ServiceWorker, current: ServiceWorkerRegistration): Promise<Delivery> {
    const data = await releaseFrom(worker);
    const notes = releaseSummary.parse(data?.notes);
    if (!/^[a-f0-9]{24}$/.test(data.id)) throw new Error("Unknown web update.");
    return {
        kind: "web", id: data.id, version: notes.version, notes,
        apply: () => new Promise((resolve, reject) => {
            // Other tabs keep their forms. Only reload the tab where the user
            // reviewed a specific waiting release and confirmed the restart.
            if (worker !== current.waiting) return reject(new Error("Update changed."));
            const container = navigator.serviceWorker;
            const onChange = () => {
                if (container.controller !== worker) return;
                clearTimeout(timeout);
                container.removeEventListener("controllerchange", onChange);
                resolve("requested");
                window.location.reload();
            };
            const timeout = setTimeout(() => {
                container.removeEventListener("controllerchange", onChange);
                reject(new Error("The new version could not be activated."));
            }, 15_000);
            container.addEventListener("controllerchange", onChange);
            worker.postMessage({ type: "ACTIVATE_UPDATE", id: data.id });
        }),
    };
}

function installation(worker: ServiceWorker) {
    return new Promise<void>((resolve, reject) => {
        const done = (failed: boolean) => {
            worker.removeEventListener("statechange", inspect);
            clearTimeout(timeout);
            if (failed) reject(new Error("Could not prepare the new web release."));
            else resolve();
        };
        const inspect = () => {
            if (worker.state !== "installing") done(worker.state === "redundant");
        };
        const timeout = setTimeout(() => done(true), 45_000);
        worker.addEventListener("statechange", inspect);
        inspect();
    });
}

export async function discover(_manual: boolean): Promise<CheckResult> {
    if (!supported) return { unsupported: true };
    const current = await register();
    if (!current.waiting && !current.installing) await current.update();
    if (current.installing) await installation(current.installing);
    const waiting = current.waiting;
    const delivery = waiting && navigator.serviceWorker.controller ? await browserUpdate(waiting, current) : undefined;
    // The controller can change while waiting for the worker's notes.
    return { delivery: waiting === current.waiting ? delivery : undefined, checked: Date.now() };
}
