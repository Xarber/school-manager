import { useMemo } from "react";
import { palette } from "./appearance";
import { colors, Scheme } from "./colors";
import { useThemeContext } from "./ThemeContext";

export function useTheme(force?: Scheme, simple?: boolean) {
  const current = useThemeContext();
  return useMemo(() => {
    const base = force ? colors[force] : current;
    if (simple) return palette(colors[base.type], {});
    return force ? palette(colors[force], {}) : current;
  }, [current, force, simple]);
}
