// SPDX-License-Identifier: AGPL-3.0-only
// Keep the same extension as Typography.android.tsx so Metro selects
// the platform variant before falling back to these native exports.
export { Fragment as TextSizeProvider } from "react";
export { Text, TextInput, useWindowDimensions } from "react-native";
