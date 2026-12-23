import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { localModel } from "./localModel";
import { ModelState, Prompt } from "./modelTypes";

export function useStudyModel() {
    const [state, setState] = useState<ModelState>();
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const current = useRef<AbortController | null>(null);
    const cancel = useCallback(() => {
        current.current?.abort();
        current.current = null;
        setBusy(false);
    }, []);

    useFocusEffect(useCallback(() => {
        let active = true;
        void localModel.status().catch(() => "unsupported" as const).then(result => {
            if (active) setState(result);
        });
        return () => { active = false; cancel(); };
    }, [cancel]));

    const run = async (action: (signal: AbortSignal) => Promise<void>) => {
        if (current.current) return;
        const controller = new AbortController();
        current.current = controller;
        const { signal } = controller;
        setFailed(false);
        setBusy(true);
        try {
            await action(signal);
            const next = await localModel.status();
            if (!signal.aborted) setState(next);
        } catch {
            if (!signal.aborted) setFailed(true);
        } finally {
            if (controller === current.current) cancel();
        }
    };
    const generate = (input: Prompt, receive: (result: string) => void) => run(async signal => {
        const response = (await localModel.generate(input, signal)).trim();
        if (!response) throw new Error("Empty response");
        if (!signal.aborted) receive(response.slice(0, 20000));
    });
    const install = (digest: string) => run(async () => { await localModel.install?.(digest.trim()); });
    const remove = () => run(async () => { await localModel.remove?.(); });

    return { state, busy, failed, generate, install, remove, cancel };
}
