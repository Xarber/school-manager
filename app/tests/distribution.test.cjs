const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const history = require("../data/publishedReleases.json");
const distribution = load("data/distribution.ts", new Map(), { zod: require("zod"), "./publishedReleases.json": history });
const { repository, selectReleases, compareVersions, nextBinary, publishedRelease } = distribution;
const { localized } = require("../scripts/ci/release-data");
const stub = { sha256: "1".repeat(64), size: 1024 };
const config = {
    schema: 1, package: "com.xarber.schoolmanager", revision: "a".repeat(40),
    identity: "1.2.0", version: "1.2.0", channel: "stable", build: 4, critical: true,
    android: { ...stub, certificate: "b".repeat(64), minSdk: 26, universal: true },
    ios: { ...stub, minimum: "16.4", unsigned: true },
    en: localized(), it: localized(undefined, "it"),
};

function release(tag = "v1.2.0", info = config) {
    return {
        tag_name: tag, draft: false, prerelease: tag.includes("-"), published_at: "2026-10-10T12:00:00Z",
        body: "Reviewed changes\n<!-- school-manager-release-v1\n" + JSON.stringify(info) + "\n-->",
        assets: ["apk", "ipa"].map(ext => {
            const name = "school-manager-" + tag + "-device." + ext;
            return { name, browser_download_url: repository + "/releases/download/" + tag + "/" + name,
                state: "uploaded", digest: "sha256:" + stub.sha256, size: stub.size };
        }),
    };
}

test("semantic ordering, release channel and numeric build all participate in upgrade selection", () => {
    const retired = { ...release(), draft: true };
    const beta = release("v1.3.0-beta.2", { ...config, version: "1.3.0", channel: "beta" });
    const stable = release();
    const entries = selectReleases([retired, { ...stable, prerelease: true }, release("0.0"), stable, beta,
        release("sources-v1.0"), release("v1.2.0-dev"), { ...beta, prerelease: false }]);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].channel, "beta");
    assert.ok(compareVersions("1.11.0", "1.9.9") > 0);
    assert.ok(compareVersions("1.2.0-beta.11", "1.2.0-beta.2") > 0);
    assert.ok(compareVersions("1.2.0-beta.11", "1.2.0") < 0);
    assert.throws(() => compareVersions("?", "1.0.0"));
    const device = { channel: "stable", version: "1.1.0", platform: "android", os: "35", number: "2", variant: "direct" };
    const latest = patch => nextBinary(entries, { ...device, ...patch });
    assert.equal(latest().version, "1.2.0");
    assert.equal(latest({ channel: "beta" }).version, "1.3.0-beta.2");
    assert.equal(latest({ version: "1.2.0" }).manifest.build, 4);
    assert.equal(latest({ platform: "ios", os: "16.4" }).version, "1.2.0");
    for (const patch of [{ channel: "alpha" }, { channel: "development" }, { variant: "store" }, { os: "23" },
        { platform: "ios", os: "16.3" }, { version: "3.1.0" }, { version: "unknown" }, { number: "4" },
        { number: "6" }, { number: null }, { number: "NaN" }]) assert.equal(latest(patch), undefined);
});

test("reject ambiguous, partial, off-origin, simulated and mismatched releases", () => {
    const good = release();
    const [apk, ipa] = good.assets;
    for (const assets of [[ipa], [apk, apk, ipa], [{ ...apk, state: "pending" }, ipa],
        [apk, { ...ipa, size: 1 }], [{ ...apk, digest: "sha256:" + "0".repeat(64) }, ipa],
        [{ ...apk, browser_download_url: "https://invalid.test/" + apk.name }, ipa],
        [apk, { ...ipa, name: "school-manager-simulator.ipa" }]]) {
        assert.equal(publishedRelease({ ...good, assets }), null);
    }
    for (const patch of [{ android: { ...config.android, universal: false } }, { build: 0 },
        { version: "1.8.0" }, { channel: "alpha" }, { en: {} }, { package: "another" }]) {
        assert.equal(publishedRelease(release(undefined, { ...config, ...patch })), null);
    }
    for (const body of [null, "<!-- school-manager-release-v1\nnot json\n-->", good.body + good.body]) {
        assert.equal(publishedRelease({ ...good, body }), null);
    }
    assert.throws(() => selectReleases({ message: "limited" }));
    assert.equal(new URL(distribution.altDirect).searchParams.get("url"), distribution.altSource);
    assert.equal(decodeURIComponent(distribution.obtainium.replace("obtainium://add/", "")), repository);
});

test("archived debug-signed APK is never eligible for an integrated update", () => {
    const old = history.find(entry => entry.legacyAssets);
    const raw = release(old.tag);
    raw.body = "";
    for (const asset of raw.assets) {
        const { sha256, size } = old.legacyAssets[asset.name.endsWith(".ipa") ? "ios" : "android"];
        asset.digest = "sha256:" + sha256;
        asset.size = size;
    }
    const result = publishedRelease(raw);
    assert.equal(result.downloads.find(item => item.platform === "android").debug, true);
    assert.equal(nextBinary([result], { channel: "stable", platform: "android", os: "36", version: "1.0.0",
        number: "1", variant: "direct" }), undefined);
});

test("request coalescing, rate limits, conditional refresh and stale labeling work without credentials", async () => {
    const responses = [
        Response.json([release()], { headers: { ETag: '"public"' } }),
        new Response(null, { status: 304 }), new Response(null, { status: 429 }),
    ];
    const calls = [];
    const fetch = async (url, options) => {
        assert.equal(url, distribution.releasesAPI);
        assert.equal(options.credentials, "omit");
        assert.ok(!options.headers.Authorization);
        calls.push(options.headers);
        return responses.shift();
    };
    const { releaseCatalog } = load("data/releaseCatalog.ts", new Map(), { "./distribution": distribution },
        { fetch, AbortController });
    const [a, b] = await Promise.all([releaseCatalog(), releaseCatalog()]);
    assert.equal(a, b);
    assert.equal(a.releases.length, 1);
    assert.equal((await releaseCatalog()).stale, false);
    assert.equal(calls.length, 1);
    assert.equal((await releaseCatalog(true)).stale, false);
    assert.equal(calls[1]["If-None-Match"], '"public"');
    assert.equal((await releaseCatalog(true)).stale, true);
    assert.equal((await releaseCatalog(true)).stale, true);
    assert.equal(calls.length, 3);
});
