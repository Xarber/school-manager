// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";

// The browser and Android do not create Apple activities.
export function HandoffProvider({ children }: { children: ReactNode }) {
    return children;
}

export function HandoffOption() {
    return null;
}
