// SPDX-License-Identifier: AGPL-3.0-only
import { type ReactNode, useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { changeLocalTrash, fields, ItemKind, localTrash, TrashEntry, TrashTarget } from "@/data/classTrash";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { localClassId, watchLocalClass } from "@/data/localClass";
import { forgetSharedRecord, refreshData } from "@/data/sync";
import { ApiError } from "@/utils/useSchoolApi";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Note, QueryStatus } from "./SchoolControls";
import { Disclosure } from "./OptionList";

const t = (key: string, name?: string) => i18n.t("trash." + key, { name });
const stores = {
    classes: DataManager.classData, subjects: DataManager.subjectData, lessons: DataManager.lessonData,
    homework: DataManager.homeworkData, comunications: DataManager.comunicationData, materials: DataManager.materialData,
};
type Operation = "delete" | "restore" | "leave";

function useTrashAction(classid?: string) {
    const { serverReachable } = useNetworkContext();
    const { data: account } = useAccountData();
    const { run, request, busy, error } = useSchoolAction();
    const local = classid === localClassId;

    const change = (target: TrashTarget, action: Operation, done: () => void) => run(async () => {
        const { id, kind, subjectid, _revision } = target;
        if (local) {
            const conflict = await changeLocalTrash(DataManager, target, action === "restore");
            if (conflict) throw new ApiError(t("errors." + conflict), 409, conflict);
        } else {
            const path = kind === "classes" ? "classes/" : "classes/" + kind + "/";
            await request(path + action, { [fields[kind]]: id, _revision });
            // Invalidate only the record and the index which contains it.
            const key = stores[kind].app + ":" + id;
            if (action === "restore") refreshData(key);
            else await forgetSharedRecord(account, key);
            if (kind === "classes") refreshData(DataManager.userData.app);
            else if (subjectid) refreshData(DataManager.subjectData.app + ":" + subjectid);
            else refreshData(DataManager.classData.app + ":" + classid);
        }
        done();
    }, cause => cause.status === 409 ? t("errors." + (cause.code || "STALE_RECORD")) : undefined);

    return { change, busy, disabled: !local && !serverReachable, error, local };
}

type RecordInfo = { _id: string; _revision?: number; editedAt: number; isExam?: boolean };
type RemovalProps = {
    classid: string; subjectid?: string; kind: ItemKind; name: string; record: RecordInfo;
    leave?: boolean; disabled?: boolean; children?: ReactNode; onRemoved?: () => void;
};

export function DeleteRecord({ classid, subjectid, kind, record, name, leave, disabled, children, onRemoved }: RemovalProps) {
    const action = useTrashAction(classid);
    const group = kind === "classes";
    const label = leave ? "leave" : record.isExam ? "exam" : kind;
    const prompt = leave ? "leavePrompt" : group ? action.local ? "localPrompt" : "classPrompt"
        : action.local ? "offlinePrompt" : "itemPrompt";
    const revision = action.local ? record.editedAt : record._revision;
    const beside = children ? { content: children, label: t(label) + ", " + name } : undefined;
    const remove = () => {
        if (revision === undefined) return;
        const target = { id: record._id, kind, name, subjectid, _revision: revision };
        return action.change(target, leave ? "leave" : "delete", () => {
            if (onRemoved) return onRemoved();
            if (beside) return;
            if (router.canGoBack()) router.back();
            else router.replace(group ? "/profile" : "/registry");
        });
    };
    return (
        <>
            <ConfirmAction key={record._id + ":" + revision} label={t(label)} danger busy={action.busy} beside={beside}
                icon={leave ? "exit-outline" : "trash-outline"} prompt={t(prompt, name)}
                disabled={disabled || action.disabled || revision === undefined} onPress={remove} />
            {!!action.error && <Note alert>{action.error}</Note>}
            {!beside && action.disabled && <Note>{i18n.t("commonActions.unavailable")}</Note>}
        </>
    );
}

function useOfflineTrash(enabled: boolean) {
    const [result, setResult] = useState<{ version: number; data?: TrashEntry[]; error?: string }>();
    const [version, setVersion] = useState(0);
    useFocusEffect(useCallback(() => {
        if (!enabled) return;
        let active = true;
        localTrash(DataManager).then(data => {
            if (active) setResult({ version, data });
        }, () => {
            if (active) setResult({ version, error: i18n.t("commonActions.error") });
        });
        const stop = watchLocalClass(() => setVersion(previous => previous + 1));
        return () => { active = false; stop(); };
    }, [enabled, version]));
    return {
        data: result?.data, error: result?.error,
        loading: result?.version !== version, reload: () => setVersion(previous => previous + 1),
    };
}

function RecoveryList({ classid }: { classid?: string }) {
    const { change, busy, error, local } = useTrashAction(classid);
    const offline = useOfflineTrash(local);
    const remote = useSchoolQuery<{ data: TrashEntry[] }>("classes/trash", { classid }, !local);
    const [limit, setLimit] = useState(10);
    const query = local ? offline : remote;
    const rows = local ? offline.data : remote.data?.data;
    return (
        <>
            <QueryStatus query={query} />
            {!!error && <Note alert>{error}</Note>}
            {rows?.length === 0 && <Note>{t("empty")}</Note>}
            {rows?.slice(0, limit).map(entry => (
                <View key={entry.kind + entry.id} style={{ gap: 6 }}>
                    <Note strong>{entry.name}</Note>
                    <Note>{new Date(entry.removedAt).toLocaleString(i18n.locale, {
                        dateStyle: "long", timeStyle: "short",
                    })}</Note>
                    <ConfirmAction label={t("restore")} icon="arrow-undo-outline" disabled={busy || query.loading}
                        prompt={t(local && entry.kind === "classes" ? "swapPrompt" : "restorePrompt", entry.name)}
                        onPress={() => change(entry, "restore", query.reload)} />
                </View>
            ))}
            {rows && rows.length > limit && <Action label={i18n.t("management.more")} onPress={() => setLimit(limit + 10)} />}
        </>
    );
}

export function DeletedItems({ classid, revision }: { classid?: string; revision?: string }) {
    return (
        <Disclosure title={t(classid ? "deletedItems" : "deletedClasses")} icon="archive-outline">
            <RecoveryList key={revision} classid={classid} />
        </Disclosure>
    );
}
