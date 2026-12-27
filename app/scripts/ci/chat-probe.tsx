// SPDX-License-Identifier: AGPL-3.0-only
// Mounted only in the isolated simulator/emulator client after the last
// Italian capture. The draft stays in component state with no chat API.
import { PropsWithChildren, useEffect, useState } from "react";
import { Keyboard, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import ChatComposer from "@/components/ChatComposer";
import ChatViewport from "@/components/ChatViewport";

export default function ChatProbe({ children }: PropsWithChildren) {
    const [value, setValue] = useState("");
    const [open, setOpen] = useState(false);
    const [done, setDone] = useState(false);

    useEffect(() => {
        if (done) return;
        const show = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
        const hide = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
        return () => { show.remove(); hide.remove(); };
    }, [done]);

    if (done) return children;

    return (
        <SafeAreaProvider>
            <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "white" }}>
                {/* Leave space above the room, as in a stack with a visible header. */}
                <View style={{ height: 54 }} />
                <ChatViewport>
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                        <Text>{open ? value === "2048" ? "Draft ready" : "Keyboard open" : "Draft probe"}</Text>
                    </View>
                    <ChatComposer value={value} onChange={setValue} busy={false} loading={false}
                        onSend={() => {
                            if (value !== "2048") return;
                            Keyboard.dismiss();
                            setDone(true);
                        }} />
                </ChatViewport>
            </SafeAreaView>
        </SafeAreaProvider>
    );
}
