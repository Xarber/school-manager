// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { LocalMedia, maxVoiceSeconds } from "@/data/chatMedia";
import { useVoiceCapture } from "./useVoiceCapture";

type Session = {
    controller: AbortController;
    finish?: () => Promise<LocalMedia>;
    timer?: ReturnType<typeof setInterval>;
    stopping?: boolean;
};

export function useVoiceDraft(attach: (file: LocalMedia) => void, failed: () => void) {
    const capture = useVoiceCapture();
    const [seconds, setSeconds] = useState<number>();
    const [pending, setPending] = useState(false);
    const active = useRef<Session | undefined>(undefined);
    const callbacks = useRef({ attach, failed });
    useEffect(() => { callbacks.current = { attach, failed }; }, [attach, failed]);

    const stop = useCallback(async (save: boolean) => {
        const session = active.current;
        if (!session) return;
        if (!save) session.controller.abort();
        if (session.stopping) return;
        session.stopping = true;
        clearInterval(session.timer);
        setPending(true);
        try {
            const file = await session.finish?.();
            if (file) {
                if (session.controller.signal.aborted) file.dispose();
                else callbacks.current.attach(file);
            }
        } catch {
            if (!session.controller.signal.aborted) callbacks.current.failed();
        } finally {
            if (active.current === session) {
                active.current = undefined;
                setSeconds(undefined);
                setPending(false);
            }
        }
    }, []);

    useFocusEffect(useCallback(() => {
        // Inactive can be a system permission sheet. Going into the
        // background always ends capture, even if permission is pending.
        const listener = AppState.addEventListener("change", stage => {
            if (stage === "background") void stop(false);
        });
        return () => { listener.remove(); void stop(false); };
    }, [stop]));

    const start = async () => {
        if (active.current) return;
        const session: Session = { controller: new AbortController() };
        active.current = session;
        setPending(true);
        try {
            session.finish = await capture(session.controller.signal);
            if (session.controller.signal.aborted) {
                (await session.finish()).dispose();
                return;
            }
            const began = Date.now();
            setSeconds(0);
            setPending(false);
            session.timer = setInterval(() => {
                const time = Math.floor((Date.now() - began) / 1000);
                if (time >= maxVoiceSeconds) void stop(true);
                else setSeconds(time);
            }, 250);
        } catch {
            if (active.current === session) {
                active.current = undefined;
                setPending(false);
                callbacks.current.failed();
            }
        }
    };
    return { start, stop, seconds, pending, recording: seconds !== undefined || pending };
}
