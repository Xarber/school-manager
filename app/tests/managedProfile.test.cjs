const assert = require("node:assert/strict");
const test = require("node:test");
const { readProfile, restricted } = require("./load.cjs")("utils/managedProfile.ts");

function account() {
    const calls = [];
    const replies = {
        connection: { status: "active", accountTotals: true },
        profile: { profile: { given_name: "Andrea", family_name: "Rossi", preferred_username: "sample",
            email: "student@example.test", xcenter_verified: true } },
        avatar: { photo: "data:image/jpeg;base64,AAAA" },
        overview: { data: { storage: { used: 10, capacity: 100 }, connectedApps: 2 } },
    };
    let value;
    const request = async path => {
        const key = path.split("/").pop();
        calls.push(key);
        if (replies[key] instanceof Error) throw replies[key];
        return replies[key];
    };
    return {
        load: (token = "first", signal = new AbortController().signal) =>
            readProfile(request, token, signal, edit => { value = edit(value); }),
        current: () => value, calls, replies,
    };
}

test("profile loads all identity fields, a private avatar without a public URL and actual storage", async () => {
    const app = account();
    assert.equal(await app.load(), "active");
    const { profile, summary } = app.current();
    assert.equal(profile.name, "Andrea Rossi");
    assert.equal(profile.username, "sample");
    assert.equal(profile.email, "student@example.test");
    assert.equal(profile.verified, true);
    assert.equal(profile.photo.uri, app.replies.avatar.photo);
    assert.equal(summary.storage.used, 10);
    assert.equal(summary.connectedApps, 2);
    app.replies.avatar = new Error("offline");
    app.replies.overview = new Error("offline");
    await app.load();
    assert.ok(app.current().stale);
    assert.equal(app.current().profile.photo.uri, profile.photo.uri);
    assert.equal(app.current().summary, summary);
    await app.load("second");
    assert.equal(app.current().profile.photo, undefined);
    assert.equal(app.current().summary, undefined);
});

test("restricted connections hide protected information until authorization is restored", async () => {
    const app = account();
    await app.load();
    app.replies.connection.status = "email_reauthorization_required";
    app.calls.length = 0;
    assert.equal(await app.load(), app.replies.connection.status);
    assert.deepEqual(app.calls, ["connection"]);
    const masked = restricted(app.current(), "first");
    assert.equal(masked.profile.photo, undefined);
    assert.equal(masked.summary, undefined);
    assert.equal(masked.profile.name, "Andrea Rossi");
    app.replies.connection.status = "active";
    app.replies.avatar = Object.assign(new Error(), { status: 404 });
    assert.equal(await app.load(), "active");
    assert.equal(app.current().profile.photo, undefined);
    assert.equal(app.current().stale, false);
    app.replies.overview = Object.assign(new Error(), { code: "REAUTHORIZE" });
    assert.equal(await app.load(), "email_reauthorization_required");
});

test("aborted and untrusted responses never publish a remote avatar URL", async () => {
    const app = account();
    await app.load("first", AbortSignal.abort());
    assert.equal(app.current(), undefined);
    app.replies.avatar.photo = "https://example.invalid/avatar";
    await app.load();
    assert.equal(app.current().profile.photo, undefined);
    assert.ok(app.current().stale);
});

test("a basic account displays the complete profile without requesting administrative totals", async () => {
    const app = account();
    await app.load();
    assert.ok(app.current().summary);
    for (const grant of [false, undefined, "true"]) {
        app.replies.connection.accountTotals = grant;
        app.calls.length = 0;
        await app.load();
        assert.deepEqual(app.calls, ["connection", "profile", "avatar"]);
        const { profile, summary, stale } = app.current();
        assert.equal(profile.name, "Andrea Rossi");
        assert.equal(profile.username, "sample");
        assert.equal(profile.photo.uri, app.replies.avatar.photo);
        assert.equal(summary, undefined);
        assert.equal(stale, false);
    }
});
