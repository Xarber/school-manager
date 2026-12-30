import { useState } from "react";
import Loading from "@/components/Loading";
import { router } from "expo-router";
import { Action, Field, Note, Page, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { DataManager, useDBitem } from "@/data/datamanager";
import { useUserData } from "@/data/UserDataContext";
import QueuedWork, { useCanQueue } from "@/components/QueuedWork";

const t = (key: string) => i18n.t("modal.class.create." + key);

export default function NewClass() {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const network = useNetworkContext();
    const user = useUserData();
    const group = useDBitem(DataManager.classData.db, DataManager.classData.default);
    const allowed = ["teacher", "admin"].includes(user.data.userInfo?.role);
    const canQueue = useCanQueue();
    const ready = allowed && !user.loading && !group.loading && (network.serverReachable || canQueue) && !!name.trim();

    const create = async () => {
        if (!ready) return;
        const id = await group.create({ name: name.trim(), description: description.trim() });
        if (typeof id === "string" && id) {
            router.replace({ pathname: "/profile/class/[id]", params: { id } });
        }
    };

    return (
        <Page title={t("stack.title")} managed>
            {group.queued ? <QueuedWork /> : user.loading ? <Loading /> : !allowed ? (
                <Section title={i18n.t("management.access")} icon="school-outline">
                    <Note>{t("requiresTeacher")}</Note>
                    <Action label={i18n.t("management.access")} onPress={() => router.replace("/profile/access")} primary />
                </Section>
            ) : (
                <Section>
                    <Field label={t("input.name.title")} value={name} onChangeText={setName}
                        autoCapitalize="words" maxLength={30} editable={!group.loading} />
                    <Field label={t("input.description.title")} placeholder={i18n.t("commonActions.optional")}
                        multiline maxLength={500} value={description} onChangeText={setDescription} editable={!group.loading} />
                    {!network.serverReachable && <Note>{i18n.t(canQueue ? "accountSync.queueHint" : "commonActions.unavailable")}</Note>}
                    {!!group.error && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
                    <Action label={t("confirm")} icon="add-circle-outline" primary busy={group.loading} disabled={!ready} onPress={create} />
                </Section>
            )}
        </Page>
    );
}
