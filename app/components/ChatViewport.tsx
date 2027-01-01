// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, PropsWithChildren, useRef, useState } from "react";
import { KeyboardAvoidingView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const fill = { flex: 1, minHeight: 0, minWidth: 0 };

export const keyboardDismissMode = "on-drag";

export default function ChatViewport({ children, onCompactChange }: PropsWithChildren<{ onCompactChange?: (compact: boolean) => void }>) {
    const { bottom } = useSafeAreaInsets();
    const frame = useRef<ComponentRef<typeof View>>(null);
    const [top, setTop] = useState(0);

    // On an edge-to-edge Android window the keyboard can cover the room.
    // Measure the remaining overlap below the stack on both platforms.
    // If the window already shrank, there is no extra keyboard padding.
    return (
        <View ref={frame} collapsable={false} style={fill} onLayout={() => {
            frame.current?.measureInWindow((_, y) => setTop(y));
        }}>
            <KeyboardAvoidingView style={fill} behavior="padding" keyboardVerticalOffset={top - bottom}>
                <View style={[fill, { paddingBottom: bottom + 8 }]}
                    onLayout={onCompactChange && (event => onCompactChange(event.nativeEvent.layout.height - bottom < 180))}>
                    {children}
                </View>
            </KeyboardAvoidingView>
        </View>
    );
}
