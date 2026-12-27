// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, PropsWithChildren, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const fill = { flex: 1, minHeight: 0, minWidth: 0 };

export const keyboardDismissMode = "on-drag";

export default function ChatViewport({ children }: PropsWithChildren) {
    const { bottom } = useSafeAreaInsets();
    const frame = useRef<ComponentRef<typeof View>>(null);
    const [top, setTop] = useState(0);
    const room = <View style={[fill, { paddingBottom: bottom + 8 }]}>{children}</View>;

    // Android resizes the window itself. On iOS the keyboard is measured
    // from the screen, while the room starts below the stack or safe area.
    if (Platform.OS !== "ios") return room;
    return (
        <View ref={frame} style={fill} onLayout={() => {
            frame.current?.measureInWindow((_, y) => setTop(y));
        }}>
            <KeyboardAvoidingView style={fill} behavior="padding" keyboardVerticalOffset={top - bottom}>
                {room}
            </KeyboardAvoidingView>
        </View>
    );
}
