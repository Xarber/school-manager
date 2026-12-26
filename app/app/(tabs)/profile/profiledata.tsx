import Loading from "@/components/Loading";
import { useState } from "react";
import { Image } from "react-native";
import { router } from "expo-router";
import { Action, Field, Note, Page, Row, Section } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useManagedProfile } from "@/utils/useManagedProfile";

function GuestDetails() {
    const user = useUserData();
    const [name, setName] = useState(user.data.userInfo?.name ?? "");
    const [surname, setSurname] = useState(user.data.userInfo?.surname ?? "");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    const save = async () => {
        setBusy(true);
        const saved = await user.save({
            ...user.data,
            name: [name.trim(), surname.trim()].filter(Boolean).join(" "),
            userInfo: { ...user.data.userInfo, name: name.trim(), surname: surname.trim() },
        });
        setMessage(i18n.t(saved ? "commonActions.saved" : "commonActions.saveFailed"));
        setBusy(false);
    };

    return (
        <Section icon="phone-portrait-outline" title={i18n.t("profile.data.local")}>
            <Field label={i18n.t("profile.data.edit.name")} value={name} onChangeText={setName}
                autoCapitalize="words" maxLength={60} />
            <Field label={i18n.t("profile.data.edit.surname")} value={surname} onChangeText={setSurname}
                autoCapitalize="words" maxLength={80} />
            {!!message && <Note alert>{message}</Note>}
            <Action label={i18n.t("commonActions.save")} icon="checkmark-outline" primary busy={busy}
                onPress={save} disabled={!name.trim()} />
            <Action label={i18n.t("commonActions.signIn")} icon="person-circle-outline"
                onPress={() => router.push("/welcome/account/login")} />
        </Section>
    );
}

function ManagedDetails() {
    const { profile, error, reload } = useManagedProfile();
    return (
        <Section icon="person-circle-outline" title="X-Center ID">
            {profile && (
                <>
                    <Row>
                        {!!profile.photo && <Image accessible={false} source={profile.photo}
                            style={{ width: 76, height: 76, borderRadius: 38 }} />}
                        <Note strong>{profile.name}</Note>
                    </Row>
                    {!!profile.username && <Note>@{profile.username.replace(/^@/, "")}</Note>}
                    {!!profile.email && <Note>{profile.email}</Note>}
                </>
            )}
            {error ? (
                <>
                    <Note alert>{i18n.t("accountSync.profileFailed")}</Note>
                    <Action label={i18n.t("commonActions.retry")} onPress={reload} icon="refresh-outline" />
                </>
            ) : !profile && <Note>{i18n.t("accountSync.finishLogin")}</Note>}
            <Note>{i18n.t("accountSync.managed")}</Note>
            <Action label={i18n.t("accountSync.manage")} icon="settings-outline" primary
                onPress={() => router.push("/profile/settings/all")} />
        </Section>
    );
}

export default function ProfileData() {
    const account = useAccountData();
    const user = useUserData();
    const joined = new Date(user.data.addedAt);
    const role = user.data.userInfo?.role || "undefined";
    return (
        <Page title={i18n.t("profile.data.title")}>
            {account.loading || user.loading ? <Loading /> : !account.data.active ? <GuestDetails /> : (
                <>
                    {account.data.xcenter ? <ManagedDetails /> : (
                        <Section title={user.data.name} icon="person-outline">
                            <Action label={i18n.t("welcome.account.migration.entry")} primary
                                onPress={() => router.push("/welcome/account/link")} />
                        </Section>
                    )}
                    <Section icon="school-outline" title={i18n.t("profile.data.role")}>
                        <Note>{i18n.t("profile.data.roles." + role)}</Note>
                        <Note>{i18n.t("profile.data.classes")} · {user.data.classes?.length ?? 0}</Note>
                        {Number.isFinite(joined.getTime()) && (
                            <Note>{i18n.t("profile.data.joindate")} · {joined.toLocaleDateString(i18n.locale)}</Note>
                        )}
                    </Section>
                </>
            )}
        </Page>
    );
}
