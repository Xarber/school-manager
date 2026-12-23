import { devMode } from "./devMode";
import { parseServerCode, ServerPin, serverOrigin, testServer } from "./serverTrust";

export { serverOrigin } from "./serverTrust";
export const defaultServer = serverOrigin(process.env.EXPO_PUBLIC_API_URL
    ?? (devMode ? "http://127.0.0.1:3000" : "https://schoolmanager-api.xcenter.it"), devMode);
const registration = process.env.EXPO_PUBLIC_XCENTER_CLIENT_ID ?? "xid-dae83359-e118-4768-8413-d466538d66a0";
const configuredPin = process.env.EXPO_PUBLIC_SERVER_CODE;
const deployment = configuredPin ? parseServerCode(configuredPin) : null;
const valid = !configuredPin || (deployment?.origin === defaultServer && deployment.clientId === registration);

export const dbpaths = {
    use: valid ? defaultServer : "",
    clientId: registration,
    override: false,
};
let server = valid ? deployment : null;
export function currentPin() {
    return server && { ...server };
}

let verifiedUntil = 0;
let checking: Promise<boolean> | undefined;
const listeners = new Set<() => void>();

export function watchServer(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

// The deployment, the credential destination and the selected app
// registration must move together. Never race fallback LAN addresses.
export function selectServer(pin: ServerPin | null) {
    server = pin ?? (valid ? deployment : null);
    dbpaths.use = pin?.origin ?? (valid ? defaultServer : "");
    dbpaths.clientId = pin?.clientId ?? registration;
    dbpaths.override = !!pin;
    verifiedUntil = 0;
    checking = undefined;
    for (const listener of listeners) listener();
}

export async function verifyDeployment(origin: string, force = false) {
    if (!origin || origin !== dbpaths.use) return false;
    const expected = server;
    if (!expected) return true;
    if (!force && verifiedUntil > Date.now() && verifiedUntil <= Date.now() + 30_000) return true;
    if (!checking) {
        verifiedUntil = 0;
        checking = testServer(expected).then(details => {
            if (server !== expected || !details) return false;
            verifiedUntil = Date.now() + 30_000;
            return true;
        }).finally(() => { if (server === expected) checking = undefined; });
    }
    return checking;
}
