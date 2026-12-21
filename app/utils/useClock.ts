import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

// Stop the timer while another screen or app is in front. Refresh from
// wall time on resume instead of counting missed ticks.
export function useClock(period = 30_000) {
    const [now, setNow] = useState(Date.now);
    useFocusEffect(useCallback(() => {
        let timer: ReturnType<typeof setInterval> | undefined;
        function tick() {
            setNow(Date.now());
        }
        function activate(active: boolean) {
            clearInterval(timer);
            if (!active) return;
            tick();
            timer = setInterval(tick, period);
        }
        activate(AppState.currentState !== "background");
        const listener = AppState.addEventListener("change", stage => activate(stage === "active"));
        return () => { clearInterval(timer); listener.remove(); };
    }, [period]));
    return now;
}
