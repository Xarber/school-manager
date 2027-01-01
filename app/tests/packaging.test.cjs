const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { extendScan, file: scanner } = require("../scripts/ci/apple-scan");
const { fileName, context, workflowBuildNumber } = require("../scripts/ci/build-context");
const { categories, describe } = require("../scripts/ci/generate-release-notes");
const { expo } = require("../app.json");
const history = require("../data/publishedReleases.json");
const { publishedRelease, repository } = require("./load.cjs")("data/distribution.ts", new Map(), {
    zod: require("zod"), "./publishedReleases.json": history,
});

const hash = "a".repeat(40);
const env = { GITHUB_SHA: hash, GITHUB_RUN_NUMBER: "78" };
const origin = history.find(entry => entry.channel === "stable").commit;
const make = branch => context(branch, hash, origin, env);

test("the Apple build adjusts only the pinned scan timeout and rejects unexpected tooling", () => {
    const source = fs.readFileSync(scanner, "utf8");
    const { version } = require("expo-modules-autolinking/package.json");
    const adjusted = extendScan(source, version);
    assert.ok(adjusted.includes("timeout: 60000"));
    assert.equal(adjusted.replace("timeout: 60000", "timeout: 5000"), source);
    assert.equal(extendScan(adjusted, version), adjusted);
    assert.throws(() => extendScan(source, "59.0.0"), /Expo version/);
    assert.throws(() => extendScan(source + " ", version), /Unexpected Apple scanner/);
});

test("all hosted Apple prebuild paths run the scanner adjustment first", () => {
    for (const [workflow, count] of [["releases.yaml", 2], ["device-previews.yml", 2], ["testing-packages.yml", 1]]) {
        const source = fs.readFileSync(path.resolve(__dirname, "../../.github/workflows", workflow), "utf8");
        const calls = source.match(/node scripts\/ci\/apple-scan\.js/g) || [];
        const paired = source.match(/node scripts\/ci\/apple-scan\.js\s+npx expo prebuild (?:--clean )?--platform ios/g) || [];
        assert.equal(calls.length, count, workflow);
        assert.equal(paired.length, count, workflow);
        assert.equal(source.match(/npx expo prebuild (?:--clean )?--platform ios/g).length, count);
    }
});

test("release signing uses a fresh runner and is required before validation", () => {
    const workflow = fs.readFileSync(path.resolve(__dirname, "../../.github/workflows/releases.yaml"), "utf8");
    const job = name => workflow.split("\n  " + name + ":\n")[1].split(/\n  \w+:\n/)[0];
    assert.match(job("prepare"), /protectedSigning: .*mode == 'local'.*'beta'.*'master'/);
    assert.match(job("android"), /unsigned-android-.*matrix.format/);
    assert.match(job("sign_android"), /environment: school-manager-signing/);
    assert.match(job("sign_android"), /unsigned-android-.*matrix.format/);
    assert.match(job("sign_android"), /sign_android\.py "\$FORMAT"/);
    assert.doesNotMatch(job("sign_android"), /npm ci|npx |gradlew|expo\/expo-github-action/);
    assert.match(job("validate"), /protectedSigning == 'true' && needs.sign_android.result == 'success'/);
    assert.match(job("validate"), /pattern: package-/);
    assert.doesNotMatch(job("validate") + job("draft"), /unsigned-android-/);
});

test("the web preview uses its own run number and preserves the delivery identifier", () => {
    assert.equal(workflowBuildNumber("1"), expo.android.versionCode);
    assert.equal(workflowBuildNumber("360"), 361);
    assert.equal(workflowBuildNumber(env.GITHUB_RUN_NUMBER), make("master").number);
    for (const value of [undefined, "", "0", "1.5", "wrong", "2100000000"]) {
        assert.throws(() => workflowBuildNumber(value), /build number/);
    }

    const config = require("../app.config.js");
    const original = process.env;
    try {
        for (const attempt of [1, 2]) {
            const delivery = "smtest1234567890r" + attempt;
            process.env = { ...original, APP_CHANNEL: "development", APP_VARIANT: "development",
                BUILD_COMMIT: hash, BUILD_NUMBER: String(workflowBuildNumber("360")), DELIVERY_ID: delivery };
            const { build } = config({ config: expo }).extra;
            assert.equal(build.number, "361");
            assert.equal(build.revision, hash);
            assert.equal(build.delivery, delivery);
            assert.equal(build.noteIdentity, require("../data/releaseDraft.json").identity);
        }
    } finally {
        process.env = original;
    }
});

test("only established release branches get a build identity and parallel formats", () => {
    for (const branch of ["testing", "main", "test/school-manager-overhaul"]) assert.throws(() => make(branch));
    assert.throws(() => context("master", hash, origin, { GITHUB_SHA: "b".repeat(40) }));
    assert.throws(() => context("master", hash, "0".repeat(40), env));
    assert.throws(() => context("master", hash, origin, { GITHUB_RUN_NUMBER: "unknown" }));
    assert.deepEqual(make("beta").formats, ["apk", "aab", "ipa", "simulator"]);
    assert.equal(make("master").number, 79);
    assert.equal(make("master").version, expo.version);
    assert.equal(make("alpha").buildProfiles.androidAab, null);
    assert.throws(() => fileName(make("alpha"), "aab"));
    const groups = categories([{ title: "feat: one; fix(schedule): two; feat(api)!: three", commit: hash }]);
    assert.deepEqual(groups, { feat: [hash], fix: [hash], breaking: [hash] });
});

test("stable and preview receipts feed the actual release reader, malformed packages fail closed", () => {
    for (const branch of ["master", "beta", "alpha", "development"]) {
        const info = make(branch);
        const artifacts = Object.fromEntries(info.formats.map((kind, index) => [kind, {
            name: fileName(info, kind), size: 200 + index, sha256: String(index).repeat(64),
        }]));
        Object.assign(artifacts.apk, { universal: true, minSdk: 26, certificate: "b".repeat(64) });
        Object.assign(artifacts.ipa, { unsigned: true, minimum: "16.4" });
        const receipt = { build: info.number, revision: hash, artifacts };
        const release = {
            body: describe(info, receipt), published_at: "2026-10-10T00:00:00Z",
            draft: false, prerelease: branch !== "master", tag_name: info.tag,
            assets: Object.values(artifacts).map(file => ({
                name: file.name, state: "uploaded", digest: "sha256:" + file.sha256, size: file.size,
                browser_download_url: repository + "/releases/download/" + info.tag + "/" + file.name,
            })),
        };
        assert.equal(release.body.includes("Copy your offline work"), branch !== "development");
        const current = publishedRelease(release);
        if (branch === "development") assert.equal(current, null);
        else {
            assert.equal(current.downloads.length, 2);
            assert.equal(current.manifest.revision, hash);
            assert.equal(current.channel, info.channel);
            release.assets[0].size++;
            assert.equal(publishedRelease(release), null);
        }
        assert.throws(() => describe(info, { ...receipt, build: info.number - 1 }));
        delete artifacts.simulator;
        assert.throws(() => describe(info, receipt));
    }
});

test("Expo builds use a consistent channel, identity, permission boundary and version", () => {
    const config = require("../app.config.js");
    const plugin = require("../plugins/withAndroidUpdates");
    const original = process.env;
    try {
        for (const [branch, channel, variant] of [["master", "stable", "direct"], ["beta", "beta", "store"]]) {
            process.env = { ...original, GITHUB_REF_NAME: branch, APP_CHANNEL: channel, APP_VARIANT: variant,
                BUILD_NUMBER: "79", BUILD_COMMIT: hash };
            const output = config({ config: expo });
            assert.equal(output.updates.requestHeaders["expo-channel-name"], branch === "master" ? "release" : "beta");
            assert.equal(output.ios.infoPlist.SchoolManagerBuildRevision, hash);
            assert.equal(output.android.versionCode, Number(output.ios.buildNumber));
            const app = { $: { "android:name": ".MainApplication" } };
            const doc = { manifest: { $: {}, application: [app] } };
            plugin.manifest(doc, variant, output.extra.build);
            plugin.manifest(doc, variant, output.extra.build);
            assert.deepEqual(app["meta-data"].map(item => item.$["android:value"]),
                ["sm-" + hash, "sm-" + channel, "sm-" + variant]);
        }
    } finally {
        process.env = original;
    }
});

test("EAS only downloads from completed, recognized HTTPS artifact origins", () => {
    const { artifact } = require("../scripts/ci/download-builds");
    const ready = url => ({ status: "FINISHED", artifacts: { applicationArchiveUrl: url } });
    const file = ready("https://expo.dev/artifacts/build.apk");
    assert.equal(artifact(file).hostname, "expo.dev");
    assert.throws(() => artifact({ ...file, status: "PENDING" }));
    assert.throws(() => artifact(ready("http://expo.dev/temporary")));
    assert.throws(() => artifact(ready("https://fakeexpo.dev/file.apk")));
});

test("the release operation resumes missing assets without changing published or conflicting drafts", () => {
    const { plan } = require("../scripts/ci/draft");
    const info = make("master");
    const files = [{ name: "artifact.ipa", sha256: hash, size: 32 }, { name: "artifact.apk", sha256: hash, size: 1 }];
    const release = {
        tag_name: info.tag, draft: true, prerelease: false, body: "Reviewed", target_commitish: hash,
        assets: [{ name: files[0].name, size: 32, digest: "sha256:" + hash, state: "uploaded" }],
    };
    assert.deepEqual(plan(info, "Reviewed", release, files), [files[1]]);
    for (const mismatch of [{ draft: false }, { target_commitish: "c".repeat(40) }, { body: "Different" },
        { assets: [{ ...release.assets[0], size: 10 }] }, { assets: [...release.assets, ...release.assets] }]) {
        assert.throws(() => plan(info, "Reviewed", { ...release, ...mismatch }, files));
    }
});
