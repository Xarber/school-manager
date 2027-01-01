import { useCallback, useEffect, useState } from "react";
import { useColorScheme, View } from "react-native";
import type { OverviewSyncOption } from "@authnjs/expo/account-overview";
import i18n from "@/constants/i18n";
import { activeTheme } from "@/constants/appearance";
import { SurfaceTheme } from "@/constants/ThemeContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { bookingPath, cancelSubmission, Change, enabledFor, Fields, replyPath, resolveChange, SyncState } from "@/data/outbox";
import { usePendingChanges } from "@/data/usePendingChanges";
import { attendanceSubmission, gradeSubmission } from "@/data/register";
import { formatMark } from "./Results";
import { DeliveryDetails } from "./PendingDeliveries";
import { refreshData, syncNow } from "@/data/sync";
import { messageFor, useSchoolApi } from "@/utils/useSchoolApi";
import { Action, ConfirmAction, Note, Row, Section } from "./SchoolControls";

type Session = { tokenId: string; deviceName: string; current: boolean; lastUsedAt: string };
const categories = ["settings", "planner", "study"] as const;
const t = (key: string) => i18n.t("accountSync." + key);

function localDate(value: unknown) {
    if (typeof value !== "string" || !value.includes("T") || !Number.isFinite(Date.parse(value))) return value;
    return new Date(value).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });
}

function details(data: Fields) {
    const settings = data.settings as Fields | undefined;
    const finished = Array.isArray(data.completedhomework) ? data.completedhomework.length : undefined;
    const timetable = Array.isArray(data.schedule) ? data.schedule.map(day => {
        if (!Array.isArray(day?.hours) || !day.hours.length) return "";
        const weekday = new Date(2026, 0, 4 + Number(day.day)).toLocaleDateString(i18n.locale, { weekday: "short" });
        return weekday + " " + day.hours.map((hour: Fields) => [hour.startTime, hour.endTime].join("–")).join(", ");
    }).filter(Boolean).join(" · ") : "";
    const values = settings ? [activeTheme(settings.theme), settings.language, finished] :
        [data.name, data.title, data.description, data.content, localDate(data.date), data.time, localDate(data.dueDate), data.progress,
            data.target, data.minutes, data.maxgrade, timetable, Array.isArray(data.notes) && data.notes.join(", "),
            data.completed && i18n.t("planner.completed"), data.removed && i18n.t("commonActions.remove")];
    return values.filter(value => typeof value === "number" || (typeof value === "string" && value))
        .join(" · ") || (data.editedAt ? new Date(Number(data.editedAt)).toLocaleString() : "—");
}

function description(change: Change) {
    if (change.path === attendanceSubmission) {
        const count = Object.keys(change.body.marks as Fields ?? {}).length;
        const day = new Date(change.body.date + "T12:00:00").toLocaleDateString(i18n.locale, { dateStyle: "long" });
        return [i18n.t("register.attendance"), day, i18n.t("register.markCount", { count })].join(" · ");
    }
    if (change.path === gradeSubmission) {
        const { grade, expectedMaximum, title, description } = change.body;
        return [title, formatMark(Number(grade)) + " / " + formatMark(Number(expectedMaximum)), description].filter(Boolean).join(" · ");
    }
    if (change.attachments) return [details(change.body), ...change.attachments.map(item => item.name)].join(" · ");
    if (change.path === bookingPath) {
        const { day, previousDay } = change.body;
        const label = i18n.t(day ? "examSchedule.request" : "examSchedule.requestCancel");
        return label + " · " + localDate(day ?? previousDay);
    }
    if (change.path !== replyPath) return details(change.body);
    const { message, state } = change.body;
    const answer = typeof message === "string" ? message : i18n.t("registry.comunications.reply." + (state ? "accept" : "reject"));
    return i18n.t("registry.comunications.reply.title") + " · " + answer;
}

function ChangeReview({ change, disabled }: { change: Change; disabled: boolean }) {
    const { data: account } = useAccountData();
    const api = useSchoolApi();
    const [remote, setRemote] = useState<Fields>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const review = async () => {
        setBusy(true);
        setError("");
        try {
            // Read only the identity of this item. Never send local content
            // to a read endpoint before the user chooses a version.
            const reference = Object.fromEntries(Object.entries(change.body).filter(([key]) =>
                ["id", "category", "classid", "subjectid", "lessonid", "homeworkid", "comunicationid"].includes(key)));
            const { data } = await api<{ data: Fields }>(change.path.slice(5) + "/get", reference);
            setRemote(data);
        } catch (cause) {
            setError(messageFor(cause));
        } finally {
            setBusy(false);
        }
    };

    const finish = async (keepLocal: boolean) => {
        setBusy(true);
        try {
            if (change.submission) return await cancelSubmission(account, change.id);
            await resolveChange(account, change.id, remote || {}, keepLocal);
            if (keepLocal) await syncNow(false);
            refreshData(change.key);
        } catch (cause) {
            setError(messageFor(cause));
        } finally {
            setBusy(false);
        }
    };

    return (
        <View style={{ gap: 8 }}>
            <Note strong>{change.issue ? t(change.issue) : disabled ? t("paused") : new Date(change.changedAt).toLocaleString()}</Note>
            <Note>{t(change.submission && !change.issue ? "waiting" : "mine")}</Note>
            {change.submission && change.path.startsWith("/api/chat/") ? (
                <>
                    <Note strong>{i18n.t("chat." + change.body.kind)}</Note>
                    <DeliveryDetails item={change} />
                </>
            ) : <Note>{description(change)}</Note>}
            {!!error && <Note alert>{error}</Note>}
            {change.submission && (
                <ConfirmAction label={t("cancelSend")} prompt={t("cancelWarning")} danger disabled={busy} onPress={() => finish(false)} />
            )}
            {!change.submission && change.issue === "conflict" && !remote && (
                <Action label={t("review")} icon="git-compare-outline" busy={busy} disabled={disabled} onPress={review} />
            )}
            {remote && (
                <>
                    <Note>{t("remote")}</Note>
                    <Note>{details(remote)}</Note>
                    <ConfirmAction label={t("localChoice")} prompt={t("replace")} disabled={disabled || busy} onPress={() => finish(true)} />
                    <ConfirmAction label={t("remoteChoice")} prompt={t("replace")} disabled={busy} onPress={() => finish(false)} />
                </>
            )}
            {!change.submission && change.issue && !remote && (
                <ConfirmAction label={t("discard")} prompt={t("discardWarning")} danger disabled={busy} onPress={() => finish(false)} />
            )}
        </View>
    );
}

function AccountTools({ settings }: { settings?: SyncState }) {
    const api = useSchoolApi();
    const queue = usePendingChanges();
    const pending = queue?.changes ?? [];
    const [sessions, setSessions] = useState<Session[]>();
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    const run = async (task: () => Promise<void>) => {
        setBusy(true);
        setMessage("");
        try {
            await task();
        } catch (error) {
            setMessage(messageFor(error));
        } finally {
            setBusy(false);
        }
    };

    const devices = async () => setSessions((await api<{ data: Session[] }>("account/sessions")).data);
    const revoke = (sessionId: string) => run(async () => {
        const { revoked } = await api<{ revoked: boolean }>("account/sessions/revoke", { sessionId });
        if (!revoked) setMessage(t("revokedLocally"));
        await devices();
    });

    return (
        <>
            <Note>{t("scope")}</Note>
            <Section icon="sync-outline" title={pending.length ? t("pending") + " · " + pending.length :
                queue && !queue.failed ? t("inSync") : t("pending")}>
                {queue?.failed && <Note alert>{i18n.t("commonActions.error")}</Note>}
                <Row>
                    <Action label={t("sync")} busy={busy} icon="refresh-outline" onPress={() => run(() => syncNow())} />
                    <Action label={t("devices")} disabled={busy} icon="phone-portrait-outline" onPress={() => run(devices)} />
                </Row>
                {!!message && <Note alert>{message}</Note>}
                {pending.map(item => (
                    <ChangeReview key={item.id} change={item} disabled={!item.submission && (!settings || !enabledFor(item, settings.data))} />
                ))}
            </Section>
            {sessions?.map(session => (
                <Section key={session.tokenId} title={session.deviceName} icon="hardware-chip-outline">
                    <Note>{new Date(session.lastUsedAt).toLocaleString()}</Note>
                    {session.current ? <Note strong>{t("thisDevice")}</Note> : (
                        <ConfirmAction label={t("revoke")} prompt={t("revokeConfirm")} disabled={busy}
                            danger onPress={() => revoke(session.tokenId)} />
                    )}
                </Section>
            ))}
        </>
    );
}

export function useAccountSync(enabled: boolean) {
    // The official management sheet follows the OS, even when the school
    // workspace has a different palette. Match its surface inside the slot.
    const appearance = useColorScheme() === "dark" ? "dark" : "light";
    const api = useSchoolApi();
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { serverPath } = useNetworkContext();
    const [loaded, setLoaded] = useState<{ token: string; data: SyncState }>();
    const state = enabled && loaded?.token === account.token ? loaded?.data : undefined;
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    const load = useCallback(async (signal?: AbortSignal) => {
        if (!enabled || !serverPath || !account.xcenter) return;
        try {
            const next = await api<SyncState>("account/sync", null, signal);
            if (!signal?.aborted) setLoaded({ token: account.token, data: next });
        } catch (error) {
            if (!signal?.aborted) setMessage(messageFor(error));
        }
    }, [api, account.xcenter, account.token, serverPath, enabled]);

    useEffect(() => {
        const controller = new AbortController();
        queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
        return () => controller.abort();
    }, [load]);

    const syncOptions: OverviewSyncOption[] = categories.map(id => ({
        id, label: t(id), description: t(id + "Info"),
        enabled: Boolean((state?.data ?? user.syncOptions)?.[id]),
        disabled: !state || !serverPath || busy,
        onChange: async enabled => {
            if (!state || busy) return;
            setBusy(true);
            setMessage("");
            try {
                const next = await api<SyncState>("account/sync", {
                    data: { ...state.data, [id]: enabled }, revision: state.revision,
                });
                setLoaded({ token: account.token, data: next });
                await syncNow();
            } catch (error) {
                setMessage(messageFor(error));
                await load();
            } finally {
                setBusy(false);
            }
        },
    }));
    return {
        syncOptions,
        settings: (
            <SurfaceTheme scheme={appearance}>
                <View style={{ gap: 12 }}>
                    {!!message && <Note alert>{message}</Note>}
                    <AccountTools settings={state} />
                </View>
            </SurfaceTheme>
        ),
    };
}
