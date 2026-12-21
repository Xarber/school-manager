import type { OverviewProfile } from "@authnjs/expo/account-overview";
import type { AccountSummary } from "@xcenter-id/client";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import { ApiError, useSchoolApi } from "./useSchoolApi";

type Identity = {
    given_name: string;
    family_name: string;
    preferred_username: string;
    email: string;
    xcenter_verified?: boolean;
    xcenter_admin?: boolean;
};
type Loaded = {
    token: string;
    profile: OverviewProfile;
    summary?: AccountSummary;
};

export function useManagedProfile() {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { serverPath } = useNetworkContext();
    const request = useSchoolApi();
    const [loaded, setLoaded] = useState<Loaded>();
    const [failure, setFailure] = useState<{ token: string; reauthorize: boolean }>();
    const [refresh, setRefresh] = useState(0);
    const token: string = account.xcenter ? account.token : "";

    useEffect(() => {
        if (!serverPath || !token) return;
        const controller = new AbortController();
        const signal = controller.signal;
        let running = false;
        const read = async () => {
            if (running) return;
            running = true;
            try {
                const { profile } = await request<{ profile: Identity }>("account/xcenter/profile", null, signal);
                const next: Loaded = { token, profile: {
                    name: [profile.given_name, profile.family_name].join(" "),
                    username: profile.preferred_username, email: profile.email,
                    verified: profile.xcenter_verified, administrator: profile.xcenter_admin,
                } };
                if (signal.aborted) return;
                setLoaded(previous => ({
                    ...next, profile: { ...next.profile, photo: previous?.token === token ? previous.profile.photo : undefined },
                }));
                setFailure(undefined);
                // The private photo may require authentication even when the
                // profile has no public picture URL. Never embed a bearer URL.
                const [avatar, summary] = await Promise.allSettled([
                    request<{ photo: string }>("account/xcenter/avatar", null, signal),
                    request<{ data: AccountSummary }>("account/overview", null, signal),
                ]);
                if (signal.aborted) return;
                if (avatar.status === "fulfilled" && /^data:image\/(png|jpeg|webp);base64,/i.test(avatar.value.photo)) {
                    next.profile.photo = { uri: avatar.value.photo };
                }
                if (summary.status === "fulfilled") next.summary = summary.value.data;
                setLoaded(next);
            } catch (error) {
                if (!signal.aborted) setFailure({ token, reauthorize: error instanceof ApiError && error.code === "REAUTHORIZE" });
            } finally {
                running = false;
            }
        };
        void read();
        const active = AppState.addEventListener("change", stage => { if (stage === "active") void read(); });
        const timer = setInterval(() => { if (AppState.currentState === "active") void read(); }, 60_000);
        return () => { controller.abort(); active.remove(); clearInterval(timer); };
    }, [request, token, serverPath, refresh]);

    const current = loaded?.token === token ? loaded : undefined;
    const cached = token && user.userid === account.userid && user.userInfo?.username ? {
        name: [user.userInfo.name, user.userInfo.surname].join(" "),
        username: user.userInfo.username, email: user.userInfo.email,
    } as OverviewProfile : null;
    return {
        profile: current?.profile ?? cached,
        summary: current?.summary,
        error: failure?.token === token,
        reauthorize: failure?.token === token && failure.reauthorize,
        reload: () => setRefresh(value => value + 1),
    };
}
