import { useState } from "react";
import Loading from "@/components/Loading";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useCanQueue } from "./QueuedWork";
import { useUserData } from "@/data/UserDataContext";
import { useSchoolRole } from "@/data/useSchoolRole";
import { DataManager, prepareOfflineData } from "@/data/datamanager";
import { recordIds, useLinkedRecords } from "@/data/linkedRecords";
import { localClassId } from "@/data/localClass";
import { normalizeText } from "@/data/agenda";
import { Action, Field, Note, Row, Section } from "./SchoolControls";
import { DeletedItems } from "./ClassTrash";
import { OptionLine } from "./OptionList";

const t = (key: string) => i18n.t("profile.class." + key);

export function useClassDirectory() {
    const user = useUserData();
    const [refreshing, setRefreshing] = useState(false);
    const ids = recordIds(user.data.classes).filter(id => id !== localClassId);
    const classes = useLinkedRecords(DataManager.classData, "classid", ids);
    const reload = async () => {
        setRefreshing(true);
        try {
            await user.load();
            classes.reload();
        } finally {
            setRefreshing(false);
        }
    };
    return { ...classes, refreshing, reload };
}

export default function ClassDirectory({ directory, full = false }: {
    directory: ReturnType<typeof useClassDirectory>; full?: boolean;
}) {
    const user = useUserData();
    const { data: account } = useAccountData();
    const { serverReachable } = useNetworkContext();
    const canQueue = useCanQueue();
    const [search, setSearch] = useState("");
    const [error, setError] = useState(false);
    const { loaders, records, missing, loading, reload } = directory;
    const active = user.data.settings?.activeClassId;
    const sorted = [...records, { _id: localClassId, name: t("offlineclass.name") }]
        .sort((a, b) => Number(b._id === active) - Number(a._id === active));
    const query = normalizeText(search);
    const shown = full ? sorted.filter(group => normalizeText(group.name).includes(query)) : sorted.slice(0, 4);
    const manage = account.active && account.xcenter;
    const teacher = ["teacher", "admin"].includes(user.data.userInfo?.role);
    useSchoolRole(full && !!manage && !!serverReachable);

    const visit = async (id: string) => {
        setError(false);
        if (id === localClassId) {
            try {
                await prepareOfflineData({ userInfo: DataManager.userInfo.default, keys: DataManager.classData });
            } catch {
                setError(true);
                return;
            }
        }
        router.push({ pathname: "/profile/class/[id]", params: { id } });
    };

    return (
        <Section title={t("header.title")} icon="school-outline">
            {loaders}
            {full && sorted.length > 7 && (
                <Field label={i18n.t("commonActions.search")} value={search} onChangeText={setSearch} />
            )}
            {shown.map(group => <OptionLine key={group._id} title={group.name}
                icon={group._id === localClassId ? "phone-portrait-outline" : "people-outline"}
                detail={group._id === active ? t("active.title") : undefined} onPress={() => visit(group._id)} />)}
            {!shown.length && <Note>{i18n.t("commonActions.noResults")}</Note>}
            {loading ? <Loading /> : missing.length > 0 && (
                <OptionLine icon="refresh-outline" title={i18n.t("components.unloaded.class.title")}
                    detail={i18n.t("commonActions.retry")} onPress={reload} />
            )}
            {error && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
            {!full && manage && <OptionLine icon="list-outline" title={t("manage")} onPress={() => router.push("/profile/class/all")} />}
            {full && (manage ? (
                <>
                    <Row>
                        <Action label={t("joinClass")} primary icon="enter-outline" disabled={!serverReachable}
                            onPress={() => router.push("/modal/invitation/enter")} />
                        {teacher && <Action label={t("newClass")} icon="add-outline" disabled={!serverReachable && !canQueue}
                            onPress={() => router.push("/profile/class/create")} />}
                    </Row>
                    {teacher && <DeletedItems />}
                    {!serverReachable && <Note>{i18n.t("commonActions.unavailable")}</Note>}
                </>
            ) : (
                <OptionLine icon="person-circle-outline" title={i18n.t(account.active
                    ? "welcome.account.migration.entry" : "commonActions.signIn")}
                    onPress={() => router.push(account.active ? "/welcome/account/link" : "/welcome/account/login")} />
            ))}
        </Section>
    );
}
