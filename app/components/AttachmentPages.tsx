// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import i18n from "@/constants/i18n";

type Props = {
    count: number;
    active: number;
    change: (index: number) => void;
    full?: boolean;
    children: (width: number) => ReactNode;
};

type PositionProps = Pick<Props, "active" | "count" | "full"> & { color: string };

function positionLabel(active: number, count: number, full?: boolean) {
    const key = full ? "media.photoPosition" : "media.attachmentPosition";
    return i18n.t(key, { number: active + 1, count });
}

// Keep the visible counter compact. A web text node needs a role that
// accepts a name for the translated position to reach screen readers.
export function AttachmentPosition({ active, count, full, color }: PositionProps) {
    return (
        <Text role={Platform.OS === "web" ? "status" : undefined} accessibilityLiveRegion="polite"
            accessibilityLabel={positionLabel(active, count, full)} style={[styles.counter, { color }]}>
            {active + 1} / {count}
        </Text>
    );
}

// Keep the viewport, including its paging offset, mounted across downloads.
// Empty pages inherit the height of the current attachment. A document
// next to a tall photo should still take just one row.
export default function AttachmentPages({ count, active, change, full, children }: Props) {
    const [width, setWidth] = useState(0);
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const offset = useRef(0);

    // Web paging wraps each page in a snap container. Without a height
    // the full-size image inside it collapses. Inline files size themselves.
    const height = full && Platform.OS === "web" ? "100%" : undefined;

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
                    {...(full && Platform.OS === "web" && {
                        tabIndex: 0 as const, role: "region" as const, accessibilityLabel: positionLabel(active, count, full),
                    })}
                    onContentSizeChange={() => scroll.current?.scrollTo({ x: width * active, animated: false })}
                    onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.x)}
                    onScroll={Platform.OS === "web" ? ({ nativeEvent }) => {
                        // The browser can clamp the offset to zero before
                        // the pages catch up with a wider viewport.
                        const { layoutMeasurement, contentSize, contentOffset } = nativeEvent;
                        if (Math.abs(layoutMeasurement.width - width) > 1 || contentSize.width < count * width - 1) return;
                        settle(contentOffset.x);
                    } : undefined}>
                    {Array.from({ length: count }, (_, index) => (
                        <View key={index} style={{ width, height }} aria-hidden={active !== index}>
                            {index === active && children(width)}
                        </View>
                    ))}
                </ScrollView>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    counter: { fontWeight: "600", fontVariant: ["tabular-nums"], flexShrink: 1, textAlign: "center" },
    full: { flex: 1, minHeight: 0 },
    inline: { minHeight: 53 },
});
