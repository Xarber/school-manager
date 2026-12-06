import { useState } from "react";
import { Image, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import i18n from "@/constants/i18n";
import iphoneHomework from "@/assets/images/tour-iphone-homework.png";
import icon from "@/assets/icons/icon-default/icon-default-light.png";

const steps = [
    { name: "offline", icon: "book-outline" },
    { name: "calendar", icon: "calendar-outline" },
    { name: "shared", icon: "people-outline" },
] as const;

export default function Introduction({ complete }: { complete: () => void }) {
    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const [index, setIndex] = useState(0);
    const { top, bottom } = useSafeAreaInsets();
    const step = steps[index];
    return (
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 16, paddingBottom: bottom + 20, paddingHorizontal: 24 }}>
            <View style={{ width: "100%", maxWidth: 580, alignSelf: "center", flex: 1, justifyContent: "space-between", gap: 36 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Image source={icon} style={{ width: 52, height: 52, borderRadius: 14 }} />
                    <Pressable accessibilityRole="button" onPress={complete} hitSlop={12}>
                        <Text style={styles.text}>{i18n.t("introduction.skip")}</Text>
                    </Pressable>
                </View>
                <Animated.View key={index} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{ gap: 14 }}>
                    <Ionicons name={step.icon} size={48} color={theme.text} />
                    <Text accessibilityRole="header" style={[styles.headerText, { fontSize: 34 }]}>
                        {i18n.t("introduction." + step.name + ".title")}
                    </Text>
                    <Text style={[styles.text, { fontSize: 17 }]}>{i18n.t("introduction." + step.name + ".description")}</Text>
                    {step.name === "offline" && Platform.OS === "ios" && !Platform.isPad && (
                        <Image accessibilityLabel={i18n.t("introduction.homeworkScreenshot")} source={iphoneHomework}
                            resizeMode="contain" style={{ width: "100%", height: 240, alignSelf: "center" }} />
                    )}
                </Animated.View>
                <View style={{ gap: 14 }}>
                    <Text style={styles.text} accessibilityLiveRegion="polite">
                        {i18n.t("introduction.progress", { step: index + 1, total: steps.length })}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                        {index > 0 && <Pressable accessibilityRole="button" style={styles.button} onPress={() => setIndex(index - 1)}>
                            <Text style={styles.buttonText}>{i18n.t("introduction.back")}</Text>
                        </Pressable>}
                        <Pressable accessibilityRole="button" style={styles.button} onPress={() => index === steps.length - 1 ? complete() : setIndex(index + 1)}>
                            <Text style={styles.buttonText}>{i18n.t(index === steps.length - 1 ? "introduction.finish" : "introduction.continue")}</Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </ScrollView>
    );
}
