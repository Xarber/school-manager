import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { Action, Note } from "./SchoolControls";

type Props = { authenticate: () => void; busy: boolean; error?: string; retry: boolean };

export default function AppLockScreen({ authenticate, busy, error, retry }: Props) {
    const theme = useTheme();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={styles.center}>
                <View style={styles.content}>
                    <Ionicons name="lock-closed-outline" size={46} color={theme.text} accessible={false} />
                    <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
                        {i18n.t("components.applock.screen.locked")}
                    </Text>
                    {!!error && <Note alert>{error}</Note>}
                    <Action label={i18n.t(retry ? "commonActions.retry" : "components.applock.screen.unlock")}
                        busy={busy} onPress={authenticate} primary />
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    center: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    content: { maxWidth: 460, alignItems: "center", gap: 18 },
    title: { fontWeight: "600", fontSize: 24 },
});
