// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { View } from "react-native";
import { accents, namedAppearance, readThemes, themeLimit, themeName } from "@/constants/appearance";
import i18n from "@/constants/i18n";
import type { UserSettings } from "@/data/datamanager";
import { Choice } from "./OptionList";
import { Action, ConfirmAction, Field, Note, Row } from "./SchoolControls";

type Props = {
    settings: UserSettings;
    busy: boolean;
    save: (patch: Partial<UserSettings>) => Promise<boolean | undefined>;
    onApply: () => void;
};

const t = (key: string) => i18n.t("savedThemes." + key);

export default function SavedThemes({ settings, busy, save, onApply }: Props) {
    const [label, setLabel] = useState("");
    const [selection, select] = useState("");
    const list = readThemes(settings.savedThemes);
    if (!list) return <Note alert>{t("damaged")}</Note>;

    const chosen = list.find(item => item.name === selection) || list[0];
    const current = namedAppearance(label, {
        theme: settings.theme, accent: settings.accent ?? "", tintBackground: !!settings.tintBackground,
    });
    const duplicate = list.some(item => themeName(label) === themeName(item.name));
    const store = async () => {
        if (!current || duplicate || list.length >= themeLimit) return;
        if (await save({ savedThemes: [...list, current] })) {
            select(current.name);
            setLabel("");
        }
    };
    const apply = async () => {
        const { theme, accent, tintBackground } = chosen;
        if (await save({ theme, accent, tintBackground })) onApply();
    };
    const remove = async () => {
        if (await save({ savedThemes: list.filter(item => item !== chosen) })) select("");
    };

    return (
        <>
            {chosen && (
                <>
                    <Choice title={t("choose")} icon="bookmarks-outline" value={chosen.name} change={select}
                        disabled={busy} options={list.map(item => ({ title: item.name, value: item.name }))} />
                    <Row>
                        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: chosen.accent || accents.blue }} />
                        <Note>{[i18n.t("profile.settings.appearance." + chosen.theme + ".text"),
                            chosen.accent || accents.blue, chosen.tintBackground && t("tinted")].filter(Boolean).join(" · ")}</Note>
                    </Row>
                    <Row>
                        <Action label={t("apply")} icon="color-palette-outline" onPress={apply} disabled={busy} />
                        <ConfirmAction key={chosen.name} label={i18n.t("commonActions.remove")} danger
                            icon="trash-outline" prompt={t("confirm")} disabled={busy} onPress={remove} />
                    </Row>
                </>
            )}
            {list.length >= themeLimit ? <Note>{t("limit")}</Note> : (
                <>
                    <Field label={t("name")} value={label} maxLength={36} editable={!busy} onChangeText={setLabel} />
                    {duplicate && <Note alert>{t("duplicate")}</Note>}
                    {!!label.trim() && !current && <Note alert>{t("invalid")}</Note>}
                    <Action label={t("save")} icon="bookmark-outline" onPress={store} disabled={!current || duplicate || busy} />
                </>
            )}
        </>
    );
}
