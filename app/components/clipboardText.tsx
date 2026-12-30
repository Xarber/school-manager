import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/Typography";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { Action, Note, Row } from "./SchoolControls";

export default function ClipboardText({ text }: { text: string }) {
    const theme = useTheme();
    const [result, setResult] = useState<{ value: string; ok: boolean }>();
    const copied = result?.value === text ? result.ok : undefined;
    const copy = async () => {
        const ok = await Clipboard.setStringAsync(text).catch(() => false);
        setResult({ value: text, ok });
    };

    return (
        <View>
            <Row>
                <Text selectable style={{ color: theme.text, fontSize: 18, fontWeight: "600", letterSpacing: 0.6 }}>
                    {text}
                </Text>
                <Action label={i18n.t(copied ? "commonActions.copied" : "commonActions.copy")}
                    icon={copied ? "checkmark-outline" : "copy-outline"} onPress={copy} />
            </Row>
            {copied === false && <Note alert>{i18n.t("commonActions.copyFailed")}</Note>}
        </View>
    );
}
