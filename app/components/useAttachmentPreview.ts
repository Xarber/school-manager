// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ChatMedia } from "@/data/chat";
import type { LocalMedia } from "@/data/chatMedia";
import { digestBytes } from "@/utils/files";
import { temporaryMedia } from "@/utils/localMedia";

export type LoadMedia = (id: string, event: boolean, index: number, signal: AbortSignal) => Promise<ArrayBuffer>;
export const MediaContext = createContext<{ active: boolean; load: LoadMedia } | undefined>(undefined);
export type Attachment = { id: string; event: boolean; index: number; file: ChatMedia };

// Only mount this for the selected, visible attachment. Leaving the room
// or changing pages cancels the request and releases the temporary copy.
export function useAttachmentPreview({ id, event, index, file }: Attachment) {
    const load = useContext(MediaContext)?.load;
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    const preview = !!load && (file.mimetype.startsWith("image/") || attempt > 0);

    const verifiedBytes = useCallback(async (signal: AbortSignal) => {
        if (!load || signal.aborted) throw new Error("Unavailable");
        const bytes = await load(id, event, index, signal);
        if (signal.aborted || bytes.byteLength !== file.size || await digestBytes(bytes) !== file.sha256)
            throw new Error("Damaged file");
        return bytes;
    }, [load, id, event, index, file.size, file.sha256]);

    const [loaded, setLoaded] = useState<{ source: typeof verifiedBytes; uri: string }>();
    useEffect(() => {
        if (!preview) return;
        const controller = new AbortController();
        const signal = controller.signal;
        let local: LocalMedia | undefined;
        const read = async () => {
            const bytes = await verifiedBytes(signal);
            if (signal.aborted) return;
            local = await temporaryMedia(bytes, file.name, file.mimetype);
            if (signal.aborted) local.dispose();
            else setLoaded({ source: verifiedBytes, uri: local.uri });
        };
        read().catch(() => { if (!signal.aborted) setFailed(true); });
        return () => { controller.abort(); local?.dispose(); };
    }, [preview, verifiedBytes, file.mimetype, file.name, attempt]);

    const begin = () => {
        setLoaded(undefined);
        setFailed(false);
        setAttempt(n => n + 1);
    };
    const uri = loaded?.source === verifiedBytes ? loaded.uri : undefined;
    return { available: !!load, preview, uri, verifiedBytes, failed, begin, failure: () => setFailed(true) };
}
