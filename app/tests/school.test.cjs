const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

test("school addresses match a single institutional domain and the QR never opens a URL", () => {
    const { schoolAddress, validSchoolCode } = load("data/school.ts");
    assert.ok(schoolAddress(" FIRST@School.Example  ", "school.example"));
    for (const address of ["@school.example", "first@school.example.attacker", "a@b@school.example", "a b@school.example"]) {
        assert.equal(schoolAddress(address, "school.example"), false);
    }
    assert.equal(validSchoolCode("A-b_1Z".repeat(4)), true);
    for (const code of ["", "a".repeat(23), "a".repeat(25), "https://school.example/join"]) {
        assert.equal(validSchoolCode(code), false);
    }
});

test("chat merges pages, local receipts and newer removals without reviving text", () => {
    const { mergeMessages } = load("data/chat.ts");
    const first = { id: "a", createdAt: 1, revision: 1, text: "First" };
    const second = { id: "b", createdAt: 2, revision: 1, text: "Second" };
    const receipt = mergeMessages([second], [second, first]);
    assert.deepEqual([...receipt], [second, first]);
    const removed = { id: "a", revision: 2, removed: true, createdAt: 1 };
    const moderated = mergeMessages(receipt, [removed]);
    assert.deepEqual([...mergeMessages(moderated, [first])], [second, removed]);
    assert.deepEqual([...receipt], [second, first]);
});

test("download utilities reject credentialed links and verify the bytes before export", async () => {
    const { webcrypto } = require("node:crypto");
    const actions = [];
    const { linkAddress, digestBytes, exportFile } = load("utils/files.ts", new Map(), {
        "react-native": { Platform: { OS: "android" } },
        "expo-crypto": { CryptoDigestAlgorithm: { SHA256: "SHA-256" },
            digest: (algorithm, bytes) => webcrypto.subtle.digest(algorithm, bytes), randomUUID: () => "uuid" },
        "expo-sharing": { isAvailableAsync: async () => true, shareAsync: async uri => {
            actions.push(uri);
            throw new Error("cancelled");
        } },
        "expo-file-system": { Paths: { cache: "cache" }, File: class {
            constructor(directory, name) { this.uri = directory + "/" + name; this.exists = true; }
            async write(data) { actions.push(data.length); }
            async delete() { actions.push("deleted"); }
        } },
        "@/constants/i18n": {}, "./useSchoolApi": {},
    });
    for (const link of ["javascript:alert(1)", "file:///secret", "unknown", "https://name:secret@school.test/"]) {
        assert.equal(linkAddress(link), null);
    }
    assert.equal(linkAddress("https://school.test/document/").hostname, "school.test");
    const data = new TextEncoder().encode("abc").buffer;
    assert.equal(await digestBytes(data), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    await assert.rejects(exportFile(data, "application/pdf", "../demo.pdf"), /cancelled/);
    assert.deepEqual(actions, [3, "cache/uuid-_demo.pdf", "deleted"]);
});

test("school panels follow the current membership and never grant membership through the office", () => {
    const { schoolPanel } = load("data/school.ts");
    const staff = { joined: true, staff: true };
    assert.equal(schoolPanel(staff), "events");
    assert.equal(schoolPanel(staff, "office"), "office");
    assert.equal(schoolPanel(staff, "documents"), "documents");
    assert.equal(schoolPanel({ joined: true, staff: false }, "office"), "events");
    const office = { joined: false, staff: true };
    assert.equal(schoolPanel(office, "documents"), "office");
    assert.equal(schoolPanel(office, "join"), "join");
    assert.equal(schoolPanel({ joined: false, staff: false }, "events"), "join");
    const suspended = { joined: false, suspended: true, staff: false };
    for (const screen of ["join", "events", "documents", "office"]) assert.equal(schoolPanel(suspended, screen), undefined);
});
