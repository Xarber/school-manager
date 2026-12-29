// SPDX-License-Identifier: AGPL-3.0-only
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ChatControl } from "./ChatIdentity";

export type AlbumControlProps = {
    icon: "chevron-back" | "chevron-forward" | "close" | "reload";
    label: string;
    disabled?: boolean;
    inline?: boolean;
    onPress: () => void;
};

export default function AlbumControl({ inline, ...props }: AlbumControlProps) {
    if (inline) return <ChatControl {...props} />;

    const { icon, label, onPress, disabled } = props;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
            accessibilityState={{ disabled }} disabled={disabled}
            style={({ pressed }) => [styles.circle, { opacity: disabled ? .4 : pressed ? .7 : 1 }]}>
            <Ionicons aria-hidden accessible={false} color="white" name={icon} size={24} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    circle: { width: 48, height: 48, backgroundColor: "#25272c", borderRadius: 24, alignItems: "center", justifyContent: "center" },
});
