import type { OverviewProfile } from "@authnjs/expo/account-overview";
import type { AccountSummary, ConnectionStatus } from "@xcenter-id/client";

type Identity = {
    given_name: string;
    family_name: string;
    preferred_username: string;
    email: string;
    xcenter_verified?: boolean;
    xcenter_admin?: boolean;
};

export type Snapshot = {
    token: string;
    profile: OverviewProfile;
    summary?: AccountSummary;
    stale?: boolean;
};

type Request = <T>(path: string, body: null, signal: AbortSignal) => Promise<T>;
type Update = (edit: (previous?: Snapshot) => Snapshot | undefined) => void;

// A temporary network error must not look like the user removed their photo.
// A permission change, a real 404 or a different session must drop it.
export async function readProfile(request: Request, token: string, signal: AbortSignal, update: Update) {
    const connection = await request<{ status: ConnectionStatus; accountTotals?: boolean }>(
        "account/xcenter/connection", null, signal,
    );
    const { status } = connection;
    // The SDK's profile works on every account. Storage and linked-app
    // totals require a separate, explicitly granted administration scope.
    const totals = connection.accountTotals === true;
    if (signal.aborted || status === "email_reauthorization_required") return status;
    if (status !== "active") throw new Error("Missing connection status.");

    const { profile } = await request<{ profile: Identity }>("account/xcenter/profile", null, signal);
    if (signal.aborted) return;
    update(previous => ({
        token,
        profile: {
            name: [profile.given_name, profile.family_name].join(" "),
            username: profile.preferred_username, email: profile.email,
            verified: profile.xcenter_verified, administrator: profile.xcenter_admin,
            photo: previous?.token === token ? previous.profile.photo : undefined,
        },
        summary: totals && previous?.token === token ? previous.summary : undefined,
    }));

    // Always try the authenticated avatar, even for private profiles without
    // a public picture URL. No credential appears in an image source.
    const [avatar, summary] = await Promise.allSettled([
        request<{ photo: string }>("account/xcenter/avatar", null, signal),
        totals ? request<{ data: AccountSummary }>("account/overview", null, signal) : undefined,
    ]);
    if (signal.aborted) return;
    for (const result of [avatar, summary]) {
        if (result.status === "rejected" && result.reason?.code === "REAUTHORIZE") return "email_reauthorization_required";
    }
    const missing = avatar.status === "rejected" && [401, 403, 404].includes(avatar.reason?.status);
    const unavailable = summary.status === "rejected" && [401, 403, 404].includes(summary.reason?.status);
    const uri = avatar.status === "fulfilled" && /^data:image\/(png|jpeg|webp);base64,/i.test(avatar.value.photo)
        ? avatar.value.photo : undefined;

    update(previous => {
        if (!previous || previous.token !== token) return previous;
        return {
            ...previous,
            profile: { ...previous.profile, photo: uri ? { uri } : missing ? undefined : previous.profile.photo },
            summary: summary.status === "fulfilled" ? summary.value?.data : unavailable ? undefined : previous.summary,
            stale: (!uri && !missing) || (summary.status === "rejected" && !unavailable),
        };
    });
    return status;
}

export function restricted(previous: Snapshot | undefined, token: string) {
    if (!previous || previous.token !== token) return previous;
    return { token, profile: { ...previous.profile, photo: undefined } };
}
