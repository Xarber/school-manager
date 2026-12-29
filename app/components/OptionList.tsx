import { ComponentProps, ReactNode, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { Action, Field, Note } from "./SchoolControls";
import { useTheme } from "@/constants/useThemes";
import { normalizeText } from "@/data/agenda";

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
const pageSize = 12;

// A row is one touch target and one accessible control. Keep the indicator
// inside it so a screen reader never encounters duplicate buttons.
export function OptionLine({ title, detail, icon, onPress, disabled, checked, expanded, radio }: LineProps) {
    const theme = useTheme();
    const accent = theme.link;
    const indicator = checked === undefined ? expanded ? "chevron-up" : "chevron-forward"
        : radio ? checked ? "radio-button-on" : "radio-button-off" : checked ? "checkbox" : "square-outline";
    return (
        <Pressable onPress={onPress} disabled={disabled}
            accessibilityRole={checked === undefined ? "button" : radio ? "radio" : "checkbox"}
            accessibilityState={{ disabled, expanded, checked }} aria-checked={checked} aria-expanded={expanded}
            accessibilityLabel={Platform.OS === "web" ? undefined : [title, detail].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.line, { opacity: pressed || disabled ? 0.65 : 1 }]}>
            {icon && <Ionicons aria-hidden accessible={false} name={icon} color={theme.text} size={21} />}
            <View style={styles.label}>
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: checked ? "600" : "400" }}>{title}</Text>
                {!!detail && <Text style={{ color: theme.text, fontSize: 14 }}>{detail}</Text>}
            </View>
            <Ionicons name={indicator} size={checked === undefined ? 18 : 23}
                aria-hidden accessible={false} color={checked ? accent : theme.text} />
        </Pressable>
    );
}

type DisclosureProps = Pick<LineProps, "title" | "detail" | "icon" | "disabled"> & {
    children: ReactNode;
    initial?: boolean;
    keepDraft?: boolean;
};

export function Disclosure({ children, initial = false, keepDraft = false, ...props }: DisclosureProps) {
    const [open, setOpen] = useState(initial);
    const [visited, setVisited] = useState(initial);
    const toggle = () => {
        setVisited(true);
        setOpen(!open);
    };
    return (
        <View>
            <OptionLine {...props} expanded={open} onPress={toggle} />
            {(open || (keepDraft && visited)) && (
                <Animated.View entering={enter} style={[styles.nested, !open && { display: "none" }]}>
                    {children}
                </Animated.View>
            )}
        </View>
    );
}

type Options<T extends string> = {
    options: { value: T; title: string }[];
    change: (value: T) => void;
    disabled?: boolean;
};

// Use the same search and selection behavior for long rosters and subjects.
// Reset search on close without losing the selection owned by the editor.
export function OptionsList<T extends string>({ options, change, disabled, selected, radio }: Options<T> & {
    selected: T[];
    radio?: boolean;
}) {
    const [query, setQuery] = useState("");
    const [limit, setLimit] = useState(pageSize);
    const term = normalizeText(query);
    const matches = term ? options.filter(item => normalizeText(item.title).includes(term)) : options;
    const checked = new Set(selected);
    const search = (text: string) => {
        setQuery(text);
        setLimit(pageSize);
    };

    // Search all options, but mount a short list inside the form. Keep
    // the selection in the editor even when a filter hides a chosen row.
    return (
        <View>
            {(options.length > 7 || !!query) && <Field label={i18n.t("commonActions.search")}
                value={query} onChangeText={search} autoCorrect={false} />}
            {!matches.length ? <Note>{i18n.t("commonActions.noResults")}</Note> : (
                <View accessibilityRole={radio ? "radiogroup" : undefined}>
                    {matches.slice(0, limit).map(item => (
                        <OptionLine key={item.value} title={item.title} checked={checked.has(item.value)} radio={radio}
                            disabled={disabled} onPress={() => change(item.value)} />
                    ))}
                </View>
            )}
            {matches.length > limit && <Action plain icon="chevron-down" label={i18n.t("commonActions.moreOptions", {
                remaining: matches.length - limit,
            })} onPress={() => setLimit(size => size + pageSize)} />}
        </View>
    );
}

type ChoiceProps<T extends string> = Options<T> & {
    title: string;
    icon?: Icon;
    value: T;
};

export function Choice<T extends string>({ title, icon, value, options, change, disabled }: ChoiceProps<T>) {
    const [open, setOpen] = useState(false);
    const selected = options.find(item => item.value === value);
    return (
        <View>
            <OptionLine title={title} detail={selected?.title} icon={icon} expanded={open}
                disabled={disabled} onPress={() => setOpen(!open)} />
            {open && (
                <Animated.View entering={enter} style={styles.nested}>
                    <OptionsList options={options} selected={[value]} disabled={disabled} radio
                        change={next => { change(next); setOpen(false); }} />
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
