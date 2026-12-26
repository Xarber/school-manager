// SPDX-License-Identifier: AGPL-3.0-only
import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";
import i18n from "@/constants/i18n";

export default function Loading({ accessibilityLabel, ...props }: ActivityIndicatorProps) {
    return <ActivityIndicator {...props} accessibilityLabel={accessibilityLabel || i18n.t("commonActions.loading")} />;
}
