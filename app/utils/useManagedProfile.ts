import type { OverviewProfile } from "@authnjs/expo/account-overview";
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { AppState, Platform } from "react-native";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import { ApiError, useSchoolApi } from "./useSchoolApi";
import { readProfile, restricted, Snapshot } from "./managedProfile";

export function useManagedProfile() {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { serverPath } = useNetworkContext();
    const request = useSchoolApi();
    const [loaded, setLoaded] = useState<Snapshot>();
    const [failure, setFailure] = useState<{ token: string; reauthorize: boolean }>();
    const refresh = useRef<() => void>(() => {});
    const token: string = account.xcenter ? account.token : "";

    useFocusEffect(useCallback(() => {
        if (!serverPath || !token) return;
        const controller = new AbortController();
        const signal = controller.signal;
        let running = false;
        const pause = () => {
            setLoaded(previous => restricted(previous, token));
            setFailure({ token, reauthorize: true });
        };
        const read = async () => {
            if (running) return;
            running = true;
            try {
                const status = await readProfile(request, token, signal, setLoaded);
                if (signal.aborted) return;
                if (status === "email_reauthorization_required") pause();
                else setFailure(undefined);
            } catch (error) {
                if (signal.aborted) return;
                if (error instanceof ApiError && error.code === "REAUTHORIZE") pause();
                else setFailure(previous => previous?.token === token ? previous : { token, reauthorize: false });
            } finally {
                running = false;
            }
        };
        refresh.current = read;
        void read();
        const active = AppState.addEventListener("change", stage => { if (stage === "active") void read(); });
        const timer = setInterval(() => { if (AppState.currentState === "active") void read(); }, 60_000);
        if (Platform.OS === "web") window.addEventListener("focus", read);
        return () => {
            refresh.current = () => {};
            controller.abort();
            active.remove();
            clearInterval(timer);
            if (Platform.OS === "web") window.removeEventListener("focus", read);
        };
    }, [request, token, serverPath]));

    const current = loaded?.token === token ? loaded : undefined;
    const cached = token && user.userid === account.userid && user.userInfo?.username ? {
        name: [user.userInfo.name, user.userInfo.surname].join(" "),
        username: user.userInfo.username, email: user.userInfo.email,
    } as OverviewProfile : null;
    return {
        profile: current?.profile ?? cached,
        summary: current?.summary,
        error: failure?.token === token || current?.stale,
        reauthorize: failure?.token === token && failure.reauthorize,
        reload: () => refresh.current(),
    };
}
