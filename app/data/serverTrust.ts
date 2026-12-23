import { ed25519 } from "@noble/curves/ed25519.js";
import * as Crypto from "expo-crypto";

export type ServerPin = {
    origin: string;
    clientId: string;
    publicKey: string;
};

export type ServerDetails = {
    name: string;
    origin: string;
    clientId: string;
    environment: "development" | "staging" | "beta" | "production";
    version: string;
    revision: string | null;
};

export function serverOrigin(value: string, local = false) {
    try {
        const url = new URL(value.trim());
        const loopback = ["localhost", "127.0.0.1", "[::1]", "10.0.2.2"].includes(url.hostname);
        if (url.protocol !== "https:" && !(local && loopback && url.protocol === "http:")) return "";
        if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return "";
        return url.origin;
    } catch {
        return "";
    }
}

// Obtain the code directly from the operator. Fetching the key from the
// destination being tested would let that destination choose its own proof.
export function parseServerCode(code: string): ServerPin | null {
    if (typeof code !== "string" || code.length > 512) return null;
    const [format, origin, clientId, publicKey, extra] = code.trim().split(/\s+/);
    if (extra || format !== "SM1" || !origin || serverOrigin(origin) !== origin
        || !/^xid-[\w-]{8,96}$/.test(clientId) || !/^[0-9a-f]{64}$/.test(publicKey)) return null;
    return { origin, clientId, publicKey };
}

function hex(bytes: Uint8Array) {
    return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

function decode(value: string) {
    return Uint8Array.from(value.match(/../g) || [], pair => parseInt(pair, 16));
}

export function verifyChallenge(pin: ServerPin, nonce: string, reply: unknown, now = Date.now()): ServerDetails | null {
    if (!reply || typeof reply !== "object" || !("message" in reply) || !("signature" in reply)) return null;
    const { message, signature } = reply;
    if (typeof message !== "string" || message.length > 2048 || typeof signature !== "string"
        || !/^[a-f0-9]{128}$/.test(signature) || !/^[a-f0-9]{64}$/.test(nonce)) return null;
    try {
        if (!ed25519.verify(decode(signature), new TextEncoder().encode(message), decode(pin.publicKey), { zip215: false })) return null;
        const data = JSON.parse(message);
        const { origin, clientId, issued, expires, name, revision, version, environment } = data;
        if (data.protocol !== "school-manager/1" || data.nonce !== nonce || origin !== pin.origin || clientId !== pin.clientId
            || !Number.isSafeInteger(issued) || expires !== issued + 60_000 || issued > now + 30_000 || now >= expires
            || typeof name !== "string" || !name.trim() || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)
            || typeof version !== "string" || !/^[0-9][\w.-]{0,40}$/.test(version)
            || !(revision === null || /^[\da-f]{40}$/i.test(revision))
            || !["development", "staging", "beta", "production"].includes(environment)) return null;
        return { origin, clientId, environment, name, revision, version };
    } catch {
        return null;
    }
}

export async function testServer(pin: ServerPin) {
    const nonce = hex(await Crypto.getRandomBytesAsync(32));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
        const response = await fetch(pin.origin + "/.well-known/school-manager?nonce=" + nonce, {
            signal: controller.signal, credentials: "omit", redirect: "error", cache: "no-store",
        });
        if (!response.ok || response.redirected || Number(response.headers.get("content-length")) > 4096) return null;
        return verifyChallenge(pin, nonce, await response.json());
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}

export async function fingerprint(pin: ServerPin) {
    return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, pin.publicKey);
}
