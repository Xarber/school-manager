// SPDX-License-Identifier: AGPL-3.0-only
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import type { AlbumControlProps } from "./AlbumControl";
import "./albumControl.css";

export default function AlbumControl({ icon, label, inline, disabled, onPress }: AlbumControlProps) {
    const theme = useTheme();
    // A disabled HTML button loses focus when the last photo appears.
    // Leave focus on its arrow until Tab, but don't advance past the end.
    return (
        <button type="button" className="sm-album-control" data-inline={inline}
            style={{ color: inline ? theme.link : "white" }} aria-label={label}
            aria-disabled={disabled} tabIndex={disabled ? -1 : 0}
            onClick={event => {
                event.stopPropagation();
                if (!disabled) onPress();
            }}>
            <Ionicons aria-hidden name={icon} color="currentColor" size={inline ? 22 : 24} />
        </button>
    );
}
