import { ComponentProps, ReactNode, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import Reveal from "./Reveal";
import i18n from "@/constants/i18n";
import { Action, Field, Note } from "./SchoolControls";
import { useTheme } from "@/constants/useThemes";
import { normalizeText } from "@/data/agenda";
import { optionKeys } from "@/utils/optionKeys";

type Icon = ComponentProps<typeof Ionicons>["name"];
type LineProps = {
    title: string;
    detail?: string;
    icon?: Icon;
    onPress: () => void;
    disabled?: boolean;
    checked?: boolean;
    selected?: boolean;
    expanded?: boolean;
    radio?: boolean;
};

const pageSize = 12;

// A row is one touch target and one accessible control. Keep the indicator
// inside it so a screen reader never encounters duplicate buttons.
export function OptionLine({ title, detail, icon, onPress, disabled, checked, selected, expanded, radio }: LineProps) {
    const theme = useTheme();
    const accent = theme.link;
    const color = selected ? accent : theme.text;
    const indicator = checked === undefined ? expanded ? "chevron-up" : "chevron-forward"
        : radio ? checked ? "radio-button-on" : "radio-button-off" : checked ? "checkbox" : "square-outline";
    return (
        <Pressable onPress={onPress} disabled={disabled} {...(checked !== undefined && optionKeys)}
            accessibilityRole={checked === undefined ? "button" : radio ? "radio" : "checkbox"}
            accessibilityState={{ disabled, expanded, checked, selected }}
            aria-checked={checked} aria-expanded={expanded} aria-pressed={selected}
            accessibilityLabel={Platform.OS === "web" ? undefined : [title, detail].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.line, selected !== undefined && styles.destination,
                selected && { backgroundColor: theme.card }, { opacity: pressed || disabled ? 0.65 : 1 }]}>
            {icon && <Ionicons aria-hidden accessible={false} name={icon} color={color} size={21} />}
            <View style={styles.label}>
                <Text style={{ color, fontSize: 16, fontWeight: checked || selected ? "600" : "400" }}>{title}</Text>
                {!!detail && <Text style={{ color: theme.text, fontSize: 14 }}>{detail}</Text>}
            </View>
            {selected === undefined && (
                <Ionicons name={indicator} size={checked === undefined ? 18 : 23}
                    aria-hidden accessible={false} color={checked ? accent : theme.text} />
            )}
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
                <Reveal style={[styles.nested, !open && { display: "none" }]}>
                    {children}
                </Reveal>
            )}
        </View>
    );
}

// Search the whole class, but mount just a short page in each disclosure.
// The editor owns any checked values, including choices outside the page.
export function useOptionPage<T>(items: T[], label: (item: T) => string, searchAfter = 7) {
    const [query, setQuery] = useState("");
    const [limit, setLimit] = useState(pageSize);
    const term = normalizeText(query);
    const matches = term ? items.filter(item => normalizeText(label(item)).includes(term)) : items;
    const search = (text: string) => {
        setQuery(text);
        setLimit(pageSize);
    };
    return {
        rows: matches.slice(0, limit),
        filtering: !!term,
        field: (items.length > searchAfter || !!query) && <Field label={i18n.t("commonActions.search")}
            value={query} onChangeText={search} autoCorrect={false} />,
        more: matches.length > limit && <Action plain icon="chevron-down" label={i18n.t("commonActions.moreOptions", {
            remaining: matches.length - limit,
        })} onPress={() => setLimit(size => size + pageSize)} />,
    };
}

type Options<T extends string> = {
    options: { value: T; title: string }[];
    change: (value: T) => void;
    disabled?: boolean;
};

export function OptionsList<T extends string>({ options, change, disabled, selected, radio }: Options<T> & {
    selected: T[];
    radio?: boolean;
}) {
    const page = useOptionPage(options, item => item.title);
    const checked = new Set(selected);
    return (
        <View>
            {page.field}
            {!page.rows.length ? <Note>{i18n.t("commonActions.noResults")}</Note> : (
                <View accessibilityRole={radio ? "radiogroup" : undefined}>
                    {page.rows.map(item => (
                        <OptionLine key={item.value} title={item.title} checked={checked.has(item.value)} radio={radio}
                            disabled={disabled} onPress={() => change(item.value)} />
                    ))}
                </View>
            )}
            {page.more}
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
                <Reveal style={styles.nested}>
                    <OptionsList options={options} selected={[value]} disabled={disabled} radio
                        change={next => { change(next); setOpen(false); }} />
                </Reveal>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    line: { minHeight: 48, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12 },
    destination: { paddingHorizontal: 10, borderRadius: 10 },
    label: { flex: 1, gap: 3 },
    nested: { paddingStart: 10, paddingVertical: 4, gap: 6 },
});
