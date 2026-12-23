import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import ClipboardText from "@/components/clipboardText";
import { Choice } from "@/components/OptionList";
import { Action, ConfirmAction, Field, Note, Page, QueryStatus, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { invitationCode, validInvitation } from "@/data/invitations";
import { useUserData } from "@/data/UserDataContext";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("modal.invitation." + key);
type Role = "student" | "teacher";
type Invitation = {
    name: string;
    joinAs: Role;
    author: { name: string; surname: string };
};

function NewInvitation({ targetid, name }: { targetid: string; name: string }) {
    const [role, setRole] = useState<Role>("student");
    const [code, setCode] = useState("");
    const { run, request, error, busy } = useSchoolAction();

    const create = () => run(async () => {
        const { data } = await request<{ data: string }>("invitation/add", {
            for: "class", targetid, joinAs: role, maxUsage: 1,
        });
        setCode(data);
    });
    const revoke = () => run(async () => {
        await request("invitation/delete", { code });
        setCode("");
    });

    return (
        <Section title={name || t("create.stack.title")} icon="mail-outline">
            {code ? (
                <>
                    <Note>{t("create.singleUse")}</Note>
                    <ClipboardText text={code} />
                    <Action label={t("create.alert.close")} primary onPress={router.back} disabled={busy} />
                    <ConfirmAction label={t("create.revoke")} icon="close-circle-outline" danger
                        prompt={t("create.revokePrompt")} onPress={revoke} busy={busy} />
                </>
            ) : (
                <>
                    <Choice<Role> title={t("create.type.title")} value={role} change={setRole} disabled={busy}
                        options={["student", "teacher"].map(value => ({ value: value as Role, title: t("create.type." + value) }))} />
                    {role === "teacher" && <Note>{t("create.staff")}</Note>}
                    <Action label={t("create.confirm")} icon="mail-outline" primary busy={busy}
                        disabled={!targetid} onPress={create} />
                </>
            )}
            {!!error && <Note alert>{error}</Note>}
        </Section>
    );
}

function ReadInvitation({ code, edit }: { code: string; edit: () => void }) {
    const user = useUserData();
    const query = useSchoolQuery<{ data: Invitation }>("invitation/get", { code });
    const { run, request, busy, error } = useSchoolAction();
    const invitation = query.data?.data;

    const join = () => run(async () => {
        await request("invitation/update", { code });
        await user.load();
        router.dismissTo("/(tabs)/profile");
    });

    return (
        <Section title={invitation?.name || t("read.stack.title")} icon="school-outline">
            <QueryStatus query={query} />
            {invitation && !query.error && (
                <>
                    <Note>{i18n.t("modal.invitation.read.title", {
                        author: [invitation.author.name, invitation.author.surname].join(" "), type: t("types.class"),
                    })}</Note>
                    <Note strong>{i18n.t("modal.invitation.read.joinas", { joinAs: t("types." + invitation.joinAs) })}</Note>
                    <Action label={t("read.accept")} icon="checkmark-circle-outline" primary
                        onPress={join} busy={busy} disabled={query.loading} />
                </>
            )}
            {!!error && <Note alert>{error}</Note>}
            <Action label={t("enter.edit")} icon="pencil-outline" onPress={edit} disabled={busy} />
        </Section>
    );
}

function JoinClass({ initial }: { initial: string }) {
    const [code, setCode] = useState(invitationCode(initial));
    const [preview, setPreview] = useState(validInvitation(code));
    if (preview) return <ReadInvitation code={code} edit={() => setPreview(false)} />;

    const valid = validInvitation(code);
    return (
        <Section title={t("enter.title")} icon="mail-outline">
            <Field label={t("enter.code")} value={code} autoCapitalize="characters" autoCorrect={false}
                autoComplete="off" maxLength={32} placeholder="ABCD-1234-EF56" returnKeyType="go"
                onSubmitEditing={() => setPreview(valid)} onChangeText={value => setCode(invitationCode(value))} />
            <Action label={t("enter.confirm")} icon="arrow-forward-outline" primary
                disabled={!valid} onPress={() => setPreview(true)} />
        </Section>
    );
}

export default function InvitationPage() {
    const { action, targetid, name, invitecode } = useLocalSearchParams<{
        action: string; targetid?: string; name?: string; invitecode?: string;
    }>();
    return (
        <Page title={t("stack.title")} managed>
            {action === "create" ? <NewInvitation targetid={targetid || ""} name={name || ""} />
                : <JoinClass initial={typeof invitecode === "string" ? invitecode : ""} />}
        </Page>
    );
}
