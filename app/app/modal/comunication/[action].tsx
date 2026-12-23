import { useRef, useState } from "react";
import { ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { DataManager, useDBitem, type ComunicationData } from "@/data/datamanager";
import { useRoster } from "@/data/useRegister";
import { Action, Field, Note, Page, Section } from "@/components/SchoolControls";
import { Choice } from "@/components/OptionList";
import DateField from "@/components/DateField";

const t = (key: string) => i18n.t("modal.comunication.create." + key);
type Reply = "none" | "accept" | "message";

function WriteNotice({ classid, name }: { classid: string; name: string }) {
    const { serverReachable } = useNetworkContext();
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [date, setDate] = useState(() => new Date());
    const [urgency, setUrgency] = useState<ComunicationData["urgency"]>("low");
    const [response, setResponse] = useState<Reply>("none");
    const saving = useRef(false);
    const store = DataManager.comunicationData;
    const post = useDBitem(store.db, store.default);
    const valid = title.trim() && content.trim() && serverReachable;

    const save = async () => {
        if (saving.current || !valid) return;
        saving.current = true;
        try {
            const [day, time] = date.toISOString().split("T");
            const id = await post.create({
                classid, title: title.trim(), content: content.trim(), date: day, time, urgency,
                requiresConfirmation: response !== "none",
                confirmationType: response === "message" ? "message" : "accept",
            });
            if (id) {
                if (router.canGoBack()) router.back();
                else router.replace("/registry/comunications/all");
            }
        } finally {
            saving.current = false;
        }
    };

    return (
        <>
            <Section icon="megaphone-outline" title={name}>
                <Field label={t("input.name.title")} value={title} onChangeText={setTitle} maxLength={50} />
                <Field multiline label={t("input.description.title")} value={content}
                    onChangeText={setContent} maxLength={8000} />
                <DateField mode="datetime" label={t("datetime.title")} value={date} onChange={setDate} />
                <Choice value={urgency} change={setUrgency} title={t("urgency.title")} icon="flag-outline"
                    options={(["low", "medium", "high"] as const).map(value => ({ value, title: t("urgency.options." + value) }))} />
                <Choice value={response} change={setResponse} title={t("reply")} icon="chatbubble-outline"
                    options={(["none", "accept", "message"] as const).map(value => ({ value, title: t(value) }))} />
            </Section>
            {!serverReachable && <Note alert>{i18n.t("commonActions.unavailable")}</Note>}
            {!!post.error && <Note alert>{i18n.t("commonActions.saveFailed")}</Note>}
            <Action label={t("confirm")} icon="send-outline" disabled={!valid} primary busy={post.loading} onPress={save} />
        </>
    );
}

export default function NoticeEditor() {
    const { classid, action } = useLocalSearchParams<{ classid: string; action: string }>();
    const roster = useRoster();
    return (
        <Page title={t("stack.title")} managed>
            {roster.loading ? <ActivityIndicator /> : roster.teacher && action === "create" && roster.classid === classid
                ? <WriteNotice key={classid} classid={classid} name={roster.name} />
                : <Note alert>{i18n.t("commonActions.chooseClass")}</Note>}
        </Page>
    );
}
