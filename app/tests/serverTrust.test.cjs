const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { serverIdentity } = require("../../server/db/serverIdentity");
const load = require("./load.cjs");

const identity = {
    XCENTER_REDIRECT_URI: "https://school.test/api/account/callback",
    XCENTER_CLIENT_ID: "xid-school-host",
    SCHOOL_SERVER_NAME: "Campus",
    BUILD_COMMIT: "1234567890".repeat(4),
};
const host = serverIdentity(identity, crypto.generateKeyPairSync("ed25519").privateKey);

function verifier(fetch = assert.fail) {
    return load("data/serverTrust.ts", new Map(), {
        "@noble/curves/ed25519.js": require("@noble/curves/ed25519.js"),
        "expo-crypto": {
            getRandomBytesAsync: crypto.randomBytes, CryptoDigestAlgorithm: { SHA256: "SHA256" },
            digestStringAsync: (_, input) => crypto.createHash("sha256").update(input).digest("hex"),
        },
    }, { TextEncoder, Uint8Array, AbortController, fetch });
}

test("only complete HTTPS server codes can pin an independent deployment", async () => {
    const { parseServerCode, serverOrigin, fingerprint } = verifier();
    assert.equal(serverOrigin("http://localhost:3000", true), "http://localhost:3000");
    assert.equal(serverOrigin("http://localhost:3000"), "");
    assert.equal(serverOrigin("http://school.test", true), "");
    for (const invalid of ["http://school.test", "https://name@school.test", "https://school.test/a",
        "https://school.test?client=other", "https://school.test/#profile", "https://school.test/"]) {
        assert.equal(parseServerCode(host.code.replace(host.identity.origin, invalid)), null);
    }
    assert.equal(parseServerCode(host.code + " another"), null);
    assert.equal(parseServerCode(host.code.slice(1)), null);
    const pin = parseServerCode(host.code);
    assert.equal(pin.origin, host.identity.origin);
    assert.match(await fingerprint(pin), /^[a-f0-9]{64}$/);
});

test("the mobile verifier checks the API's signed proof, time, challenge, origin and registration", () => {
    const { parseServerCode, verifyChallenge } = verifier();
    const pin = parseServerCode(host.code);
    const nonce = "b".repeat(64);
    const now = 1761000000000;
    const proof = host.challenge(nonce, now);
    assert.deepEqual({ ...verifyChallenge(pin, nonce, proof, now) }, host.identity);
    assert.equal(verifyChallenge(pin, nonce, proof, now + 60_000), null);
    assert.equal(verifyChallenge(pin, nonce, proof, now - 60_000), null);
    assert.equal(verifyChallenge(pin, "c".repeat(64), proof, now), null);
    for (const change of [{ clientId: "xid-different" }, { publicKey: "0".repeat(64) }, { origin: "https://other.test" }]) {
        assert.equal(verifyChallenge({ ...pin, ...change }, nonce, proof, now), null);
    }
    assert.equal(verifyChallenge(pin, nonce, { ...proof, message: proof.message.replace("Campus", "Other") }, now), null);
    for (const bad of [null, {}, "proof", { signature: "short", message: "{}" }]) {
        assert.equal(verifyChallenge(pin, nonce, bad, now), null);
    }
});

test("an untrusted endpoint only receives an anonymous probe, never the existing session", async () => {
    const probes = [];
    let valid = false;
    const trust = verifier(async (url, init) => {
        probes.push(url);
        assert.equal(init.redirect, "error");
        assert.equal(init.credentials, "omit");
        assert.equal(init.headers, undefined);
        const nonce = new URL(url).searchParams.get("nonce");
        return Response.json(host.challenge(valid ? nonce : "0".repeat(64)));
    });
    const db = load("data/db.ts", new Map(), {
        "./devMode": { devMode: false }, "./serverTrust": trust,
    }, { process: { env: {} } });
    const pin = trust.parseServerCode(host.code);
    db.selectServer(pin);
    let transmitted = 0;
    const { apiFetch } = load("utils/apiFetch.ts", new Map(), {
        "@/data/db": db, "react-native": { Platform: { OS: "android" } },
    }, { AbortController, fetch: async () => { transmitted++; return Response.json({}); } });
    const send = () => apiFetch(pin.origin + "/api/account", { headers: { Authorization: "Bearer example" } });
    await assert.rejects(send(), /Unverified/);
    assert.equal(transmitted, 0);
    valid = true;
    await Promise.all([send(), send()]);
    assert.equal(probes.length, 2);
    assert.notEqual(probes[0], probes[1]);
    valid = false;
    assert.equal(await db.verifyDeployment(pin.origin, true), false);
    await assert.rejects(send(), /Unverified/);
    db.selectServer(null);
    await assert.rejects(send(), /Unexpected/);
    assert.equal(transmitted, 2);
});

function devices(os) {
    const storage = new Map();
    const keychain = new Map();
    const tab = new Map();
    const platform = { Platform: { OS: os } };
    const secure = {
        setItemAsync: async (k, v) => keychain.set(k, v),
        getItemAsync: async k => keychain.get(k),
        deleteItemAsync: async k => keychain.delete(k),
    };
    const sessionStorage = {
        setItem: (k, v) => tab.set(k, v), getItem: k => tab.get(k), removeItem: k => tab.delete(k),
    };
    const globals = { process: { env: {} }, window: { sessionStorage } };
    const trust = { ...verifier(), testServer: async () => host.identity };
    const start = () => {
        const db = load("data/db.ts", storage, { "./devMode": { devMode: false }, "./serverTrust": trust }, globals);
        const account = load("utils/accountStorage.ts", storage, {
            "@/data/db": db, "react-native": platform, "expo-secure-store": secure,
        }, globals);
        const manager = load("data/serverProfiles.ts", storage, {
            "./devMode": { devMode: false }, "./db": db, "./serverTrust": trust, "react-native": platform,
            "expo-secure-store": secure, "@/utils/accountStorage": account,
        }, globals);
        return { db, manager, account };
    };
    return { start, storage, keychain, tab };
}

for (const os of ["android", "ios", "web"]) {
    test(os + " keeps custom profiles isolated and requires sign-out before switching", async () => {
        const { start, storage, tab } = devices(os);
        const { db, manager, account } = start();
        const key = "@app:accountData";
        const original = db.dbpaths.use;
        const profile = { name: "Study", code: host.code };
        await manager.saveServers([profile]);
        assert.equal((await manager.savedServers())[0].code, host.code);
        await assert.rejects(manager.saveServers([profile, profile]));
        assert.equal(await manager.switchServer("invalid"), false);
        await account.writeAccount(key, { active: true, token: "sample", origin: original });
        assert.equal(await manager.switchServer(host.code), false);
        await account.writeAccount(key, { active: false, token: "" });
        assert.ok(await manager.switchServer(host.code));
        assert.equal(db.dbpaths.use, host.identity.origin);
        assert.equal(db.dbpaths.clientId, host.identity.clientId);
        assert.equal(await account.writeAccount(key, { active: true, token: "late", origin: original }), false);
        const reload = start();
        await reload.manager.restoreServer();
        assert.equal(reload.db.dbpaths.use, host.identity.origin);
        if (os === "web") tab.clear();
        else storage.clear();
        const fresh = start();
        await fresh.manager.restoreServer();
        assert.equal(fresh.db.dbpaths.use, original);
        assert.ok(await manager.switchServer());
        assert.equal(db.dbpaths.use, original);
    });
}
