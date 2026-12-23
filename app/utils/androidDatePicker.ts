import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { AppState, Platform } from "react-native";

type Mode = "date" | "time";
let current: { mode: Mode } | undefined;

// Only one native dialog may be attached to the activity at a time.
// A callback from an older activity must never dismiss a newer picker.
export function openAndroidDatePicker(
    value: Date,
    mode: Mode,
    onSelect: (date: Date) => void,
    onFailure: () => void,
) {
    if (Platform.OS !== "android" || current) return;
    if (AppState.currentState !== "active" || !Number.isFinite(value?.getTime())) {
        onFailure();
        return;
    }
    const dialog = { mode };
    current = dialog;
    let listener: ReturnType<typeof AppState.addEventListener> | undefined;
    const dismiss = () => {
        if (current !== dialog) return false;
        current = undefined;
        listener?.remove();
        return true;
    };
    const cancel = () => {
        if (!dismiss()) return;
        try {
            void DateTimePickerAndroid.dismiss(mode).catch(() => {});
        } catch {
            // The Activity may already have been destroyed.
        }
    };
    const fail = () => { if (dismiss() && AppState.currentState === "active") onFailure(); };
    listener = AppState.addEventListener("change", state => {
        // Backgrounding can destroy the dialog without a dismissal event.
        if (state !== "active") cancel();
    });
    try {
        DateTimePickerAndroid.open({
            value, mode,
            ...(mode === "time" ? { is24Hour: true } : {}),
            onValueChange: (_, date) => {
                if (!dismiss() || AppState.currentState !== "active") return;
                if (Number.isFinite(date?.getTime?.())) onSelect(date);
                else onFailure();
            },
            onDismiss: dismiss,
            onError: fail,
        });
    } catch {
        fail();
    }
    return cancel;
}
