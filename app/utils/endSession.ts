import { DataManager } from "@/data/datamanager";
import { clearAccountCache } from "@/data/sync";
import { StoredAccount, writeAccount } from "./accountStorage";
import { apiFetch } from "./apiFetch";

// The account may have changed while waiting for the server. In that case
// leave the new account and its cache alone. Never delete offline drafts.
export async function endSession(account: StoredAccount, server: string | null) {
    if (!account.token) return false;
    let revoked = false;
    if (server && server === account.origin) {
        try {
            const response = await apiFetch(server + "/api/account/xcenter/logout", {
                method: "POST", headers: { Authorization: "Bearer " + account.token },
            });
            revoked = response.ok && (await response.json()).revoked;
        } catch {
            // A disconnected device can still end the local session.
        }
    }
    const saved = await writeAccount(DataManager.accountData.app, { active: false, token: "" }, account.token);
    if (saved) await clearAccountCache(account);
    return revoked;
}
