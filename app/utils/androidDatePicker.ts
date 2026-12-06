import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Platform } from "react-native";

let open = false;

// Keep a second Android dialog from opening while the first one is settling.
export function openAndroidDatePicker(
    value: Date,
    mode: "date" | "time",
    onSelect: (date: Date) => void,
    onFailure: () => void,
) {
    if (Platform.OS !== "android" || open) return;
    if (!Number.isFinite(value.getTime())) {
        onFailure();
        return;
    }
    open = true;
    const dismiss = () => { open = false; };
    const fail = () => {
        dismiss();
        onFailure();
    };
    try {
        DateTimePickerAndroid.open({
            value,
            mode,
            ...(mode === "time" ? { is24Hour: true } : {}),
            onValueChange: (_, date) => {
                dismiss();
                if (Number.isFinite(date.getTime())) onSelect(date);
            },
            onDismiss: dismiss,
            onError: fail,
        });
    } catch {
        fail();
    }
}
