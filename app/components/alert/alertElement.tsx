import { forwardRef, useImperativeHandle, useState } from "react";
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import type { AlertContextType, AlertProps } from "./AlertContext";
import { Action } from "../SchoolControls";

export const AlertElement = forwardRef<AlertContextType, { onVisibility?: (visible: boolean) => void }>(function AlertElementView({ onVisibility }, ref) {
    const theme = useTheme();
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();
    const [alert, setAlert] = useState<AlertProps>();
    const hide = () => { setAlert(undefined); onVisibility?.(false); };
    useImperativeHandle(ref, () => ({
        show: props => {
            Keyboard.dismiss();
            onVisibility?.(true);
            setAlert(props);
        },
        hide,
    }));

    if (!alert) return null;
    const dismissable = alert.dismissable ?? !alert.actions?.length;
    const requestClose = () => { if (dismissable) hide(); };
    const glass = isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
    const Panel = glass ? GlassView : View;
    const actions = alert.actions?.length ? alert.actions : [
        { title: i18n.t("components.alert.close.default.text"), onPress: hide },
    ];

    return (
        <Modal transparent animationType={reduceMotion ? "none" : "fade"} onRequestClose={requestClose}>
            <View style={[styles.backdrop, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16,
                paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
                <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={requestClose} />
                <Panel accessibilityViewIsModal onAccessibilityEscape={requestClose}
                    {...(glass && { colorScheme: theme.type, glassEffectStyle: "regular" as const })}
                    style={[styles.panel, !glass && { backgroundColor: theme.opaqueCard }]}>
                    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
                        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive"
                            style={[styles.title, { color: theme.text }]}>{alert.title}</Text>
                        {!!alert.message && <Text style={[styles.body, { color: theme.text }]}>{alert.message}</Text>}
                        {alert.children}
                        <View style={styles.actions}>
                            {actions.map((action, index) => (
                                <Action key={index} label={action.title} primary={index === 0} onPress={() => {
                                    // Closing first avoids hiding a second alert opened by a handler.
                                    if (alert.autodismiss || !action.onPress) hide();
                                    action.onPress?.();
                                }} />
                            ))}
                        </View>
                    </ScrollView>
                </Panel>
            </View>
        </Modal>
    );
});

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.42)", alignItems: "center", justifyContent: "center" },
    panel: { flexShrink: 1, width: "100%", maxWidth: 440, borderRadius: 22, overflow: "hidden" },
    content: { padding: 22, gap: 12 },
    title: { fontSize: 21, fontWeight: "700" },
    body: { fontSize: 16, lineHeight: 23 },
    actions: { gap: 8, marginTop: 6 },
});
