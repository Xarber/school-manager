import i18n from "@/constants/i18n";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { View } from "react-native";
import { Text } from "@/components/Typography";

type Grade = {
    title: string;
    grade: string | number;
};

type GradeGridProps = {
    title?: string;
    maxItems?: number;
    maxValue: number;
    items: Grade[];
};

// Some older registers store letters. Keep the original label and only
// express progress when the register supplies a numeric grade and scale.
export default function GradeGrid({ title, items, maxValue, maxItems }: GradeGridProps) {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const grades = maxItems ? items.slice(0, maxItems) : items;
    return (
        <View style={commonStyle.dashboardSection}>
            {title && <Text style={commonStyle.dashboardSectionTitle}>{title}</Text>}
            <View style={commonStyle.dashboardSectionContainer}>
                {!grades.length && <Text style={commonStyle.text}>{i18n.t("components.gradeGrid.empty.text")}</Text>}
                {grades.map(({ title, grade }, index) => {
                    const scaled = typeof grade === "number" && Number.isFinite(grade) && maxValue > 0;
                    return (
                        <View key={index} style={[commonStyle.dashboardSectionItem, { gap: 12, alignItems: "center" }]}>
                            <View style={{ flex: 1, gap: 8 }}>
                                <Text style={commonStyle.actionMenuItem}>{title}</Text>
                                {scaled && (
                                    <View style={{ height: 5, borderRadius: 3, backgroundColor: theme.card }}>
                                        <View style={{ height: 5, borderRadius: 3, backgroundColor: theme.primary,
                                            width: `${Math.min(100, Math.max(0, grade / maxValue * 100))}%` }} />
                                    </View>
                                )}
                            </View>
                            <Text style={commonStyle.text}>{scaled ? grade + " / " + maxValue : grade}</Text>
                        </View>
                    );
                })}
            </View>
        </View>
    );
}
