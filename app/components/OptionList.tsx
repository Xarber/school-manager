import { ComponentProps, ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useTheme } from "@/constants/useThemes";

type Icon = ComponentProps<typeof Ionicons>["name"];
type LineProps = {
    title: string;
    detail?: string;
    icon?: Icon;
    onPress: () => void;
    disabled?: boolean;
    checked?: boolean;
    expanded?: boolean;
    radio?: boolean;
};

const enter = FadeIn.duration(140).reduceMotion(ReduceMotion.System);

// A row is one touch target and one accessible control. Keep the indicator
// inside it so a screen reader never encounters duplicate buttons.
export function OptionLine({ title, detail, icon, onPress, disabled, checked, expanded, radio }: LineProps) {
    const theme = useTheme();
    const accent = theme.type === "dark" ? "#a5cbff" : "#124f9d";
    const indicator = checked === undefined ? expanded ? "chevron-up" : "chevron-forward"
        : radio ? checked ? "radio-button-on" : "radio-button-off" : checked ? "checkbox" : "square-outline";
    return (
        <Pressable onPress={onPress} disabled={disabled}
            accessibilityRole={checked === undefined ? "button" : radio ? "radio" : "checkbox"}
            accessibilityState={{ disabled, expanded, checked }}
            accessibilityLabel={[title, detail].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.line, { opacity: pressed || disabled ? 0.65 : 1 }]}>
            {icon && <Ionicons accessible={false} name={icon} color={theme.text} size={21} />}
            <View style={styles.label}>
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: checked ? "600" : "400" }}>{title}</Text>
                {!!detail && <Text style={{ color: theme.text, fontSize: 14 }}>{detail}</Text>}
            </View>
            <Ionicons name={indicator} size={checked === undefined ? 18 : 23}
                accessible={false} color={checked ? accent : theme.text} />
        </Pressable>
    );
}

type DisclosureProps = Pick<LineProps, "title" | "detail" | "icon" | "disabled"> & {
    children: ReactNode;
    initial?: boolean;
};

export function Disclosure({ children, initial = false, ...props }: DisclosureProps) {
    const [open, setOpen] = useState(initial);
    return (
        <View>
            <OptionLine {...props} expanded={open} onPress={() => setOpen(!open)} />
            {open && <Animated.View entering={enter} style={styles.nested}>{children}</Animated.View>}
        </View>
    );
}

type ChoiceProps<T extends string> = {
    title: string;
    icon?: Icon;
    value: T;
    options: { value: T; title: string }[];
    change: (value: T) => void;
    disabled?: boolean;
};

export function Choice<T extends string>({ title, icon, value, options, change, disabled }: ChoiceProps<T>) {
    const [open, setOpen] = useState(false);
    const selected = options.find(item => item.value === value);
    return (
        <View>
            <OptionLine title={title} detail={selected?.title} icon={icon} expanded={open}
                disabled={disabled} onPress={() => setOpen(!open)} />
            {open && (
                <Animated.View entering={enter} style={styles.nested} accessibilityRole="radiogroup">
                    {options.map(item => (
                        <OptionLine key={item.value} title={item.title} checked={value === item.value} radio
                            disabled={disabled} onPress={() => { change(item.value); setOpen(false); }} />
                    ))}
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    line: { minHeight: 48, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12 },
    label: { flex: 1, gap: 3 },
    nested: { paddingStart: 10, paddingVertical: 4, gap: 6 },
});
