// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from "react";
import { ViewProps } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

// An Android entering layout animation can leave a panel's touch bounds
// at the height of its first spinner. Fade only the pixels so that normal
// layout stays in charge as results arrive or a confirmation opens.
export default function Reveal({ duration = 140, style, ...props }: ViewProps & { duration?: number }) {
    const reduced = useReducedMotion();
    const opacity = useSharedValue(reduced || !duration ? 1 : 0);
    const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));

    useEffect(() => {
        if (!reduced && duration) {
            opacity.set(withTiming(1, { duration, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }));
        }
    }, [opacity, duration, reduced]);

    return <Animated.View {...props} style={[style, fade]} />;
}
