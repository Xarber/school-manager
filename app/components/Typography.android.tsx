// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentPropsWithRef, createContext, ReactNode, useContext, useEffect, useState } from "react";
import {
    DeviceEventEmitter, StyleSheet, Text as NativeText, TextInput as NativeInput,
    useWindowDimensions as useNativeWindow,
} from "react-native";
import { measuredStyle, type TextMetrics } from "@/utils/textMetrics";

const CurrentSize = createContext<TextMetrics | undefined>(undefined);

export function TextSizeProvider({ children }: { children: ReactNode }) {
    const [metrics, setMetrics] = useState<TextMetrics>();
    useEffect(() => {
        const change = DeviceEventEmitter.addListener("schoolManagerTextSize", setMetrics);
        return () => change.remove();
    }, []);
    return <CurrentSize.Provider value={metrics}>{children}</CurrentSize.Provider>;
}

export function useWindowDimensions() {
    const window = useNativeWindow();
    const metrics = useContext(CurrentSize);
    return metrics ? { ...window, fontScale: metrics.scale } : window;
}

type Label = ComponentPropsWithRef<typeof NativeText>;
type Input = ComponentPropsWithRef<typeof NativeInput>;

// Use normal native scaling on launch. After a live change, a mounted
// label or editor can keep its old line box even as the glyphs grow.
// The measured sizes already include Android's accessibility preference.
function useTextSize(props: Label | Input, editor: boolean) {
    const metrics = useContext(CurrentSize);
    if (!metrics || props.allowFontScaling === false || props.maxFontSizeMultiplier) return;
    return measuredStyle(metrics, StyleSheet.flatten(props.style), editor);
}

export function Text(props: Label) {
    const size = useTextSize(props, false);
    if (!size) return <NativeText {...props} />;
    return <NativeText {...props} allowFontScaling={false} style={[props.style, size]} />;
}

export function TextInput(props: Input) {
    const size = useTextSize(props, true);
    // Keep the native input, ref, selection and composing text in place.
    if (!size) return <NativeInput {...props} />;
    return <NativeInput {...props} allowFontScaling={false} style={[props.style, size]} />;
}
