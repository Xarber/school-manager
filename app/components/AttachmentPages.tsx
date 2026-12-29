// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

type Props = {
    count: number;
    active: number;
    change: (index: number) => void;
    full?: boolean;
    children: (width: number) => ReactNode;
};

// Keep the viewport, including its paging offset, mounted across downloads.
// Empty pages inherit the height of the current attachment. A document
// next to a tall photo should still take just one row.
export default function AttachmentPages({ count, active, change, full, children }: Props) {
    const [width, setWidth] = useState(0);
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const offset = useRef(0);

    useLayoutEffect(() => {
        const x = active * width;
        if (!width || Math.abs(offset.current - x) < 1) return;
        // A button can jump several places during a fling. Never start a
        // protected download for each page crossed by an animated jump.
        scroll.current?.scrollTo({ x, animated: false });
        offset.current = x;
    }, [active, width]);

    const settle = (x: number) => {
        offset.current = x;
        const index = Math.round(x / width);
        if (index >= 0 && index < count && index !== active && Math.abs(x - index * width) < 2) change(index);
    };

    return (
        <View style={full ? styles.full : styles.inline} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
            {!!width && (count === 1 ? children(width) : (
                <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
                    style={full && styles.full} scrollEventThrottle={64}
                    onContentSizeChange={() => scroll.current?.scrollTo({ x: width * active, animated: false })}
                    onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.x)}
                    onScroll={Platform.OS === "web" ? e => settle(e.nativeEvent.contentOffset.x) : undefined}>
                    {Array.from({ length: count }, (_, index) => (
                        <View key={index} style={{ width }} aria-hidden={active !== index}>
                            {index === active && children(width)}
                        </View>
                    ))}
                </ScrollView>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    full: { flex: 1, minHeight: 0 },
    inline: { minHeight: 53 },
});
