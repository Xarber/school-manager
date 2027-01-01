// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import i18n from "@/constants/i18n";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Field, Note } from "./SchoolControls";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("management.erase." + key);
type Review = { records: number; files: number; token: string };
type Progress = { complete: true } | { complete: false; revision: number };
type Props = {
    kind: "classes" | "schools";
    entry: { name: string; id: string; revision: number; erasing?: boolean };
    disabled: boolean;
    restore: () => void;
    onChange: () => void;
};

export default function ArchiveRemoval({ kind, entry, disabled, restore, onChange }: Props) {
    const { id, revision, name } = entry;
    const { run, request, error, busy, clear } = useSchoolAction();
    const [review, setReview] = useState<Review>();
    const [typed, setTyped] = useState("");
    const [locked, setLocked] = useState(!!entry.erasing);
    const operation = useRef<AbortController | null>(null);
    // A confirmed batch may finish on the server. Stop requesting more
    // batches when the administrator leaves this screen.
    useFocusEffect(useCallback(() => () => operation.current?.abort(), []));
    const target = { kind, id, revision };
    const reset = () => {
        setReview(undefined);
        setTyped("");
        clear();
    };
    const inspect = () => run(async () => {
        const result = await request<Review>("management/erase/review", target);
        setReview(result);
    });

    // A confirmed removal survives leaving the page. Limit the number of
    // calls per interaction and get the current revision from the directory
    // before continuing an interrupted or particularly large removal.
    const remove = () => run(async () => {
        const controller = new AbortController();
        operation.current = controller;
        const { signal } = controller;
        let current = revision;
        if (!entry.erasing) {
            if (!review || typed !== name) return;
            const start = await request<{ revision: number }>("management/erase/begin",
                { ...target, token: review.token, name: typed }, signal);
            current = start.revision;
            setLocked(true);
            reset();
        }
        for (let step = 0; step < 8 && !signal.aborted; step++) {
            const result = await request<Progress>("management/erase/continue", { ...target, revision: current }, signal);
            if (result.complete) break;
            current = result.revision;
        }
        if (!signal.aborted) onChange();
    }, cause => {
        if (cause.status === 409) return t("refresh");
    });

    return (
        <>
            {locked ? (
                <>
                    <Note alert>{t("started")}</Note>
                    <Action label={t("resume")} danger icon="trash-outline" disabled={disabled || !entry.erasing}
                        busy={busy} onPress={remove} />
                </>
            ) : review ? (
                <Reveal>
                    <Note strong>{i18n.t("management.erase.summary", { records: review.records, files: review.files })}</Note>
                    <Note alert>{t(kind)}</Note>
                    <Note>{t("copies")}</Note>
                    <Field label={i18n.t("management.erase.type", { name })} value={typed} onChangeText={setTyped}
                        autoCorrect={false} autoCapitalize="none" editable={!busy} />
                    <ConfirmAction label={t("confirm")} icon="trash-outline" danger prompt={t("prompt")}
                        disabled={disabled || typed !== name} busy={busy} onPress={remove} dismissReview={reset} />
                </Reveal>
            ) : (
                <>
                    <ConfirmAction label={i18n.t("management.restore")} prompt={i18n.t("management.restorePrompt")}
                        disabled={disabled || busy} onPress={restore} />
                    <Action label={t("review")} danger plain icon="trash-outline" disabled={disabled} busy={busy} onPress={inspect} />
                </>
            )}
            {!!error && <Note alert>{error}</Note>}
            {!!error && <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" disabled={busy}
                onPress={() => { reset(); onChange(); }} />}
        </>
    );
}
