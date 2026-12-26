import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { autoCheckAllowed, autoDownloadAllowed, defaults, preferences } from "./updatePolicy";
import type { Delivery, Preference, Progress, InstallationResult } from "./updatePolicy";
import { discover, listenForUpdates, supportsAutomaticDownload } from "./updateClient";

const storage = "schoolmanager.updates.v1";
type State = {
    loaded: boolean;
    options: Preference;
    checked?: number;
    pending?: Delivery;
    task?: "check" | "download" | "apply" | "discard";
    progress?: Progress;
    stale?: boolean;
    unsupported?: boolean;
    paused?: boolean;
    issue?: "check" | "download" | "apply" | "discard" | "storage" | "space" | "signature" | "changed";
    installation?: InstallationResult;
    later?: string;
};

// A single coordinator survives navigation between Home and Settings.
// Only preferences and the time of a successful check belong on disk.
let state: State = { loaded: false, options: defaults };
let attempted = 0;
let loading: Promise<void> | undefined;
let writing = Promise.resolve();
let transfer: AbortController | undefined;
let checkAgain = false;
const listeners = new Set<() => void>();

export function snapshot() {
    return state;
}

export function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
}

function save() {
    const value = JSON.stringify({ options: state.options, checked: state.checked });
    writing = writing.then(() => AsyncStorage.setItem(storage, value)).catch(() => { update({ issue: "storage" }); });
    return writing;
}

async function restore() {
    try {
        const value = JSON.parse((await AsyncStorage.getItem(storage)) || "{}");
        const checked = value?.checked;
        update({ loaded: true, options: preferences(value?.options),
            checked: Number.isSafeInteger(checked) && checked > 0 && checked <= Date.now() ? checked : undefined });
    } catch {
        update({ loaded: true, issue: "storage" });
    }
}

export function initialize() {
    if (!loading) loading = restore();
    return loading;
}

export function configure(patch: Partial<Preference>) {
    if (!state.loaded) return;
    const options = preferences({ ...state.options, ...patch });
    if (!options.automatic || !supportsAutomaticDownload) options.download = false;
    update({ options });
    void save();
    if (patch.automatic) void check(true);
}

export function later() {
    update({ later: state.pending?.id });
}

export function watch() {
    return listenForUpdates(activatedId => {
        if (activatedId) {
            if (state.pending?.kind === "web" && state.pending.id === activatedId) {
                update({ pending: undefined, later: undefined, stale: false, issue: state.issue === "storage" ? state.issue : undefined });
            }
            return;
        }
        if (!state.options.automatic) return;
        if (state.task === "check") checkAgain = true;
        else void check(false, true);
    });
}

async function mayDownload(delivery: Delivery) {
    if (!state.options.download || !supportsAutomaticDownload || !delivery.download) return false;
    const net = await NetInfo.fetch().catch(() => null);
    return !!net && !!net.isConnected && autoDownloadAllowed(state.options, delivery, net.type, net.details?.isConnectionExpensive);
}

export async function check(manual = false, changed = false) {
    await initialize();
    if (state.task || !manual && (!state.options.automatic || !changed && !autoCheckAllowed(state.options, attempted, Date.now()))) return;
    if (!manual && !changed && (state.pending?.ready || state.paused)) return;
    attempted = Date.now();
    update({ task: "check", issue: undefined });
    try {
        const result = await discover(manual);
        const same = state.pending && result.delivery?.id === state.pending.id;
        const pending = result.stale ? state.pending : same && state.pending?.ready
            ? { ...result.delivery!, ready: true } : result.delivery;
        const shouldDownload = !!pending && !result.stale && !state.paused && await mayDownload(pending);
        update({
            task: undefined, pending, checked: result.checked ?? state.checked, stale: result.stale === true,
            unsupported: result.unsupported, progress: same ? state.progress : undefined,
            paused: same && state.paused, installation: result.installation,
            later: manual ? pending?.id : state.later,
        });
        if (result.checked) void save();
        if (shouldDownload) await download();
    } catch {
        update({ task: undefined, issue: "check", stale: true });
    } finally {
        if (checkAgain) {
            checkAgain = false;
            if (!state.pending && !state.issue) void check(false, true);
        }
    }
}

function failure(error: unknown, fallback: State["issue"]) {
    const code = error && typeof error === "object" && "code" in error && error.code;
    if (code === "E_STORAGE") return "space";
    if (code === "E_SIGNATURE" || code === "E_INTEGRITY") return "signature";
    if (code === "E_CHANGED") return "changed";
    return fallback;
}

export async function download() {
    const target = state.pending;
    if (state.task || !target?.download || target.ready || state.stale) return;
    const active = new AbortController();
    transfer = active;
    update({ task: "download", issue: undefined, paused: false, installation: undefined });
    try {
        await target.download(progress => {
            if (transfer === active && !active.signal.aborted) update({ progress });
        }, active.signal);
        if (!active.signal.aborted) update({ pending: { ...target, ready: true }, progress: undefined });
    } catch (error) {
        if (!active.signal.aborted) update({ issue: failure(error, "download") });
    } finally {
        transfer = undefined;
        update({ task: undefined, paused: active.signal.aborted });
    }
}

export function pause() {
    if (state.task === "download" && state.pending?.discard) transfer?.abort();
}

export async function discard() {
    if (state.task || !state.pending?.discard) return;
    const target = state.pending;
    update({ task: "discard", issue: undefined });
    try {
        await target.discard!();
        update({ pending: { ...target, ready: false }, paused: false, progress: undefined, later: target.id });
    } catch {
        update({ issue: "discard" });
    } finally {
        update({ task: undefined });
    }
}

export async function apply() {
    const target = state.pending;
    if (state.task || !target || (target.download && !target.ready) || state.stale) return;
    update({ task: "apply", issue: undefined });
    try {
        const installation = await target.apply();
        update({ installation, later: target.id });
    } catch (error) {
        const issue = failure(error, "apply");
        update({ issue, stale: issue === "changed", installation: undefined });
    } finally {
        update({ task: undefined });
    }
}
