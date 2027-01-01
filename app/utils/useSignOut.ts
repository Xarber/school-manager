// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { accountVersion } from "./accountStorage";
import { endSession } from "./endSession";

// Keep the notice in the screen above Page. Its children are deliberately
// replaced when the account changes, including while sign-out is finishing.
export function useSignOut(onRevoked?: () => void) {
    const account = useAccountData();
    const { serverPath } = useNetworkContext();
    const [notice, setNotice] = useState<{ version: number; key: "revokedLocally" | "sessionFailed" }>();

    const signOut = async () => {
        setNotice(undefined);
        let revoked: boolean;
        try {
            revoked = await endSession(account.data, serverPath);
        } catch {
            setNotice({ version: accountVersion(), key: "sessionFailed" });
            return;
        }
        if (revoked) onRevoked?.();
        else setNotice({ version: accountVersion(), key: "revokedLocally" });
    };

    const visible = notice?.version === accountVersion() && (notice.key === "sessionFailed" || !account.data.active);
    return { signOut, warning: visible ? i18n.t("accountSync." + notice.key) : undefined };
}
