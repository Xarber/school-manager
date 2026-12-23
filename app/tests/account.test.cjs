const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");

const key = "@app:accountData";
const origin = "https://school.test";
const storage = () => {
    const values = new Map();
    return {
        setItem: (id, value) => values.set(id, value),
        getItem: id => values.get(id) ?? null,
        removeItem: id => values.delete(id),
    };
};
const browser = (localStorage, dbpaths = { use: origin }) => load("utils/accountStorage.ts", new Map(), {
    "react-native": { Platform: { OS: "web" } },
    "expo-secure-store": {},
    "@/data/db": { dbpaths, defaultServer: origin },
}, { window: { sessionStorage: storage(), localStorage } });
const signedIn = { active: true, xcenter: true, userid: "first", token: "web." + "a".repeat(64), persistent: true };
const signedOut = { active: false, token: "" };

test("only a persistent marker can reopen a browser session", async () => {
    const shared = storage();
    const first = browser(shared);
    await first.writeAccount(key, { ...signedIn, persistent: false });
    assert.equal((await browser(shared).readAccount(key)).active, false);
    await first.writeAccount(key, { ...signedIn, token: "native-bearer" });
    assert.equal((await browser(shared).readAccount(key)).active, false);
    await first.writeAccount(key, signedIn);
    assert.equal((await browser(shared).readAccount(key)).token, signedIn.token);
    const second = browser(shared);
    const changed = { ...signedIn, token: "web." + "b".repeat(64), userid: "second" };
    await second.writeAccount(key, changed);
    assert.equal(await first.writeAccount(key, signedOut, signedIn.token), true);
    assert.equal((await browser(shared).readAccount(key)).userid, "second");
    assert.equal(await second.writeAccount(key, signedOut, signedIn.token), false);
    await second.writeAccount(key, signedOut, changed.token);
    assert.equal((await browser(shared).readAccount(key)).active, false);
});

test("secure migration preserves account identity and isolates server overrides", async () => {
    const store = new Map([[key, JSON.stringify({ active: true, token: "old", userid: "owner" })]]);
    const secure = storage();
    const dbpaths = { use: origin };
    const api = load("utils/accountStorage.ts", store, {
        "react-native": { Platform: { OS: "ios" } },
        "expo-secure-store": {
            getItemAsync: secure.getItem, setItemAsync: secure.setItem, deleteItemAsync: secure.removeItem,
        },
        "@/data/db": { dbpaths, defaultServer: origin },
    });
    assert.equal((await api.readAccount(key)).token, "old");
    assert.ok(!store.has(key));
    dbpaths.use = "https://elsewhere.test";
    assert.equal((await api.readAccount(key)).active, false);
    assert.equal(await api.writeAccount(key, { ...signedIn, origin }), false);
    dbpaths.use = origin;
    assert.equal((await api.readAccount(key)).userid, "owner");
});

test("desktop bearer tokens never enter WebView storage and disappear on restart", async () => {
    const store = new Map();
    const desktop = () => load("utils/accountStorage.ts", store, {
        "@/utils/desktop": { isDesktop: true },
        "react-native": { Platform: { OS: "web" } },
        "expo-secure-store": {},
        "@/data/db": { dbpaths: { use: origin }, defaultServer: origin },
    }, { window: { get localStorage() { assert.fail(); }, get sessionStorage() { assert.fail(); } } });
    const first = desktop();
    await first.writeAccount(key, { ...signedIn, token: "device-only" });
    assert.equal((await first.readAccount(key)).token, "device-only");
    assert.equal(store.size, 0);
    assert.equal((await desktop().readAccount(key)).active, false);
    await first.writeAccount(key, signedOut);
    assert.equal((await first.readAccount(key)).active, false);
});
