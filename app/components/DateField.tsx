import { useCallback, useRef, useState } from "react";
import { Keyboard, Platform, View } from "react-native";
import { Text } from "@/components/Typography";
import { useFocusEffect } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { openAndroidDatePicker } from "@/utils/androidDatePicker";
import { atTime, dayKey, onDay, timeKey } from "@/utils/schoolDates";
import { Action, Field, Note, Row } from "./SchoolControls";

type Props = {
    value: Date;
    onChange: (date: Date) => void;
    label?: string;
    mode?: "date" | "time" | "datetime";
};

function useAndroidDialog() {
    const dismiss = useRef<(() => void) | undefined>(undefined);
    useFocusEffect(useCallback(() => () => {
        dismiss.current?.();
        dismiss.current = undefined;
    }, []));

    return (...args: Parameters<typeof openAndroidDatePicker>) => {
        Keyboard.dismiss();
        const cleanup = openAndroidDatePicker(...args);
        if (cleanup) dismiss.current = cleanup;
    };
}

export default function DateField({ value, onChange, label, mode = "datetime" }: Props) {
    const theme = useTheme();
    const [manual, setManual] = useState<"date" | "time">();
    const [input, setInput] = useState("");
    const [invalid, setInvalid] = useState(false);
    const present = useAndroidDialog();
    const change = (part: "date" | "time", text: string) => {
        const next = part === "date" ? onDay(value, text) : atTime(value, text);
        setInvalid(!next);
        if (!next) return;
        onChange(next);
        setManual(undefined);
    };
    const field = (part: "date" | "time") => {
        const day = part === "date";
        const title = i18n.t(day ? "commonActions.date" : "commonActions.time");
        const text = day ? dayKey(value) : timeKey(value);
        const description = label ? label + " · " + title : title;
        if (Platform.OS === "web") {
            return (
                <input type={part} aria-label={description} value={text}
                    style={{ colorScheme: theme.type, minHeight: 48, minWidth: 120, maxWidth: "100%",
                        padding: "0 10px", fontFamily: "system-ui, sans-serif", fontSize: 16,
                        fontVariantNumeric: "tabular-nums", color: theme.text, backgroundColor: theme.background,
                        borderRadius: 10, border: "1px solid " + theme.fieldBorder, outlineColor: theme.link }}
                    onChange={event => change(part, event.currentTarget.value)} />
            );
        }
        if (Platform.OS === "ios") {
            return (
                <DateTimePicker value={value} mode={part} display="default" accessibilityLabel={description}
                    themeVariant={theme.type} onValueChange={(_, date) => {
                        if (Number.isFinite(date?.getTime())) change(part, day ? dayKey(date) : timeKey(date));
                    }} />
            );
        }
        const open = () => present(value, part, date => change(part, day ? dayKey(date) : timeKey(date)), () => {
            setInput(text);
            setManual(part);
        });
        return <Action label={day ? value.toLocaleDateString(i18n.locale) : text}
            onPress={open} icon={day ? "calendar-outline" : "time-outline"} />;
    };

    return (
        <View style={{ gap: 6 }}>
            {!!label && <Text style={{ color: theme.text, fontSize: 15, fontWeight: "500" }}>{label}</Text>}
            <Row>
                {mode !== "time" && field("date")}
                {mode !== "date" && field("time")}
            </Row>
            {!!manual && (
                <>
                    <Note alert>{i18n.t("components.pickerError")}</Note>
                    <Field label={manual === "date" ? "YYYY-MM-DD" : "HH:mm"} value={input}
                        autoCapitalize="none" onChangeText={setInput} />
                    <Action label={i18n.t("commonActions.confirm")} onPress={() => change(manual, input)} />
                </>
            )}
            {invalid && <Note alert>{i18n.t("components.invalidDate")}</Note>}
        </View>
    );
}
