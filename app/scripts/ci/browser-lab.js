// SPDX-License-Identifier: AGPL-3.0-only
// Real Express, cookie jar and enrollment rules. The isolated browser can
// only reach this process. No real OTP destination, account or data store.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { chromium } = require("playwright-core");
const { preview } = require("./preview");

const site = "https://school.test";
const school = require("../../constants/xcenter.json");
const { returnPage, withAccountReturn } = require("./account-return");
const { createRequestHandler } = require("expo-server/adapter/abstract");
const api = process.env.EXPO_PUBLIC_API_URL || school.api;
const provider = "https://id.xcenter.it";
const client = process.env.EXPO_PUBLIC_XCENTER_CLIENT_ID || school.clientId;
const callback = api === school.api && client === school.clientId ? school.callback : api + "/api/account/callback";

const token = () => crypto.randomBytes(32).toString("hex");

function testCertificate() {
    // An ephemeral leaf trusted by this one Chromium process only. Neither
    // the certificate nor the key is written to a trust store or test log.
    const options = { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] };
    const request = ["req", "-x509", "-days", "1", "-subj", "/CN=school.test"];
    // macOS LibreSSL treats "-" as a literal output filename. Generate the
    // key here and let it read the pipe instead. Linux OpenSSL sends both
    // outputs to stdout and doesn't need to open a /dev/stdin descriptor.
    let data;
    if (process.platform === "darwin") {
        const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
        const key = privateKey.export({ type: "pkcs8", format: "pem" });
        const cert = execFileSync("openssl", [...request, "-new", "-key", "/dev/stdin"], {
            ...options, input: key, stdio: ["pipe", "pipe", "ignore"],
        });
        data = [key, cert];
    } else {
        const pair = execFileSync("openssl", [
            ...request, "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", "-",
        ], options);
        data = pair.split(/(?=-----BEGIN CERTIFICATE-----)/);
    }
    assert.ok(data.length === 2, "OpenSSL did not return an ephemeral certificate");
    const publicKey = crypto.createPublicKey(data[1]).export({ type: "spki", format: "der" });
    return { key: data[0], cert: data[1], pin: crypto.createHash("sha256").update(publicKey).digest("base64") };
}

// Exercise the service SDK's transfer contract on memory-only files. No
// upload, download, document extraction or cleanup may use a real bucket.
function fileStore() {
    const bytes = new Map();
    const read = id => {
        assert.ok(bytes.has(id), "Missing test file");
        return bytes.get(id);
    };
    return {
        transfers: { start: async () => ({ id: crypto.randomUUID() }), cancel: async () => {} },
        async uploadChunks(file, get, transfer) {
            const id = transfer.id;
            bytes.set(id, Buffer.from(get(0, file.size), "base64"));
            return { id };
        },
        async get(id) {
            const data = read(id);
            return { id, size: data.length, sha256: crypto.createHash("sha256").update(data).digest("hex") };
        },
        download: async id => new Response(read(id)),
        delete: async id => { bytes.delete(id); },
    };
}

async function classroom(t, { sample, administrative }) {
    // Set before loading the API modules. Never load a local server .env.
    delete process.env.MONGODB_URI;
    delete process.env.SCHOOL_SERVER_KEY_FILE;
    delete process.env.SCHOOL_ADMIN_SUBJECTS;
    Object.assign(process.env, {
        RP_ID: new URL(site).hostname, RP_ORIGINS: site, APP_SCHEME: "schoolmanager",
        PASSKEY_WEB_ORIGIN: site, PASSKEY_API_ORIGIN: api,
        NODE_ENV: "test", XCENTER_CLIENT_ID: client, XCENTER_WEB_ORIGINS: site, XCENTER_REDIRECT_URI: callback,
        XCENTER_DATABASE_KEY: token(), JWT_SECRET: token(), SCHOOL_PUSH_ENABLED: "false", ALLOW_UPLOADS: "true",
    });
    const { fixture } = require("../../../server/db/testApi");
    const { createApp } = require("../../../server");
    const { service, classroom, mailbox, add, base } = await fixture(t);
    service.files = fileStore();
    const group = await classroom();
    const { teacher, alice, bob, classid, subjectid } = group;
    const admin = await add("office", "admin");
    const people = [teacher, alice, bob, admin];
    const avatar = fs.readFileSync(path.resolve(__dirname, "../../public/icons/school-192.png"));
    for (const actor of people) {
        actor.client.avatar = async () => new Response(avatar, { headers: { "Content-Type": "image/png" } });
        actor.client.accountOverview = async () => ({ storage: { used: 524288, capacity: 10485760 }, connectedApps: 1 });
        actor.client.friends = async () => ({
            friends: [...actor.friends].map(sub => ({ sub, username: sub })),
        });
    }
    alice.friends.add(bob.subject);
    bob.friends.add(alice.subject);
    const roster = await teacher.request("classes/priority/get", { classid });
    await teacher.request("classes/priority/update", { classid, students: [alice.member], _revision: roster._revision });
    const current = await teacher.request("classes/get", { classid });
    const hours = [{ startTime: "08:00", endTime: "09:00", subjects: [subjectid] }];
    await teacher.request("classes/update", {
        classid, _mutation: crypto.randomUUID(), _revision: current.data._revision,
        schedule: [2, 4].map(day => ({ day, hours })),
    });
    const day = new Date(Date.now() + 7 * 86400_000);
    day.setUTCHours(8, 0, 0, 0);
    const date = day.toISOString();
    await teacher.request("classes/homework/add", {
        classid, subjectid, priorityOnly: true, title: "Colour theory", dueDate: date,
    });
    const { data: lessonid } = await teacher.request("classes/lessons/add", {
        classid, subjectid, title: "Art history", isExam: true, priorityOnly: true,
        isScheduled: true, time: "09:00", date: date.slice(0, 10),
    });
    await teacher.request("classes/scheduled/add", {
        lessonid, dates: [{ day: date, students: [], availability: 2 }], lock: false, exclude: [],
    });

    const grants = new Map();
    const events = [];
    let rejectClient = false;
    let selected = alice;
    const issuer = {
        async begin() {
            const state = token();
            const url = new URL("/auth", provider);
            url.search = new URLSearchParams({ client_id: client, redirect_uri: callback, state, code_challenge_method: "S256" });
            return { url, transaction: { state, member: selected.member } };
        },
        async complete(url, transaction) {
            assert.equal(url.searchParams.get("state"), transaction.state);
            assert.equal(url.searchParams.get("code"), "local-test");
            if (rejectClient) {
                rejectClient = false;
                throw Object.assign(new Error("Mock issuer rejected the app"), { error: "invalid_client" });
            }
            const actor = people.find(person => person.member === transaction.member);
            const access = token();
            grants.set(access, actor);
            events.push("exchange");
            return {
                tokens: { access_token: access, expires_in: 3600, refresh_token: token(),
                    ...(administrative && { scope: "openid profile account_overview" }) },
                identity: actor.profile,
            };
        },
        async connectionStatus(access, subject) {
            assert.equal(grants.get(access).subject, subject);
            return "active";
        },
        async revoke() { events.push("revoke"); },
    };
    const handler = createApp({
        identity: {
            service,
            serviceRecords: async () => service.records,
            userClient: async access => grants.get(access).client,
            oidc: async () => issuer,
        },
        sendMail: async message => mailbox.push(message),
    });
    // Never fetch the public authenticator catalogue during a lab run.
    handler.locals.authenticatorName = async () => "Lab security key";
    async function legacy({ shared = false } = {}) {
        const { sourceRecords, addInstructor } = require("../../../server/db/testLegacy");
        const { container } = require("../../../server/db/testContainer");
        const profile = { sub: "migrant", email: "legacy@example.test", email_verified: true,
            given_name: "New", family_name: "Identity", preferred_username: "learner" };
        const { info, group, lesson, subject } = await sourceRecords(t, profile.email);
        if (shared) {
            process.env.LEGACY_ROLLOUT = "parallel";
            process.env.LEGACY_SHARED_CLASSES = "bridge";
            t.after(() => {
                delete process.env.LEGACY_ROLLOUT;
                delete process.env.LEGACY_SHARED_CLASSES;
            });
            await addInstructor(group, subject, lesson);
        }
        selected = {
            profile, member: info.id, subject: profile.sub,
            client: { ...container(), userInfo: async () => profile,
                accountOverview: alice.client.accountOverview, avatar: alice.client.avatar },
        };
        people.push(selected);
        return { email: profile.email, classid: group.id, lessonid: lesson.id };
    }

    const schoolId = sample ? await require("./sample-school").enroll({ group, admin, mailbox, base }) : undefined;
    return { handler, group, events, lessonid, admin, mailbox, legacy, schoolId,
        rejectNextExchange() { rejectClient = true; },
        select(actor) {
            assert.ok(people.includes(actor));
            selected = actor;
        },
    };
}

// A second isolated origin exposes only the identity and reachability
// routes. Record whether credentials arrived, never their values.
function campusServer() {
    const { serverIdentity } = require("../../../server/db/serverIdentity");
    const { createApp } = require("../../../server");
    const origin = "https://campus.test";
    const hosting = serverIdentity({
        SCHOOL_SERVER_NAME: "Campus lab", APP_ENV: "staging", XCENTER_CLIENT_ID: "xid-campus-test",
        XCENTER_REDIRECT_URI: origin + "/api/account/callback",
    }, crypto.generateKeyPairSync("ed25519").privateKey);
    const handler = createApp({ hosting });
    const requests = [];
    return {
        origin, code: hosting.code, requests,
        handle(req, res) {
            const path = new URL(req.url, origin).pathname;
            const credentials = ["cookie", "authorization", "x-school-session"].some(name => Boolean(req.headers[name]));
            requests.push({ path, credentials });
            if (credentials || !["/", "/.well-known/school-manager"].includes(path)) return res.writeHead(403).end();
            return handler(req, res);
        },
    };
}

// Simulate a published change to a lazily loaded route. Both versions use
// the real export and worker. Nothing is written to the export directory.
function webUpdate(directory) {
    const { readAssets, prepare } = require("./web-shell");
    const files = readAssets(directory);
    const installed = fs.readFileSync(path.resolve(directory, "service-worker.js"), "utf8");
    const previous = JSON.parse(/^const SHELL = (.+);$/m.exec(installed)[1]).id;
    const replaced = new Map();
    const removed = new Set();

    function revise(name, transform) {
        const original = files.get(name).toString("utf8");
        const updated = transform(original);
        assert.notEqual(updated, original);
        const hash = crypto.createHash("sha256").update(updated).digest("hex").slice(0, 32);
        const next = name.replace(/[a-f0-9]{32}\.js$/, hash + ".js");
        if (next !== name) removed.add("/" + name);
        replaced.set("/" + next, updated);
        files.delete(name);
        files.set(next, Buffer.from(updated));
        return path.basename(next);
    }

    const find = prefix => {
        const filename = [...files.keys()].find(name => name.startsWith("_expo/static/js/web/" + prefix + "-"));
        assert.ok(filename, "Missing " + prefix + " chunk");
        return filename;
    };
    const planner = find("planner");
    const entry = find("entry");
    const nextPlanner = revise(planner, code => code + "\n// Newly published planner\n");
    const nextEntry = revise(entry, code => code.replaceAll(path.basename(planner), nextPlanner));
    revise("index.html", html => html.replaceAll(path.basename(entry), nextEntry)
        .replace("</head>", '<meta name="school-lab" content="next"></head>'));
    const next = prepare(files);
    for (const [url, bytes] of next.downloads) replaced.set(url, bytes);
    replaced.set("/service-worker.js", next.code);
    let status = "original";

    return {
        previous, id: next.id, planner: "/" + planner,
        interrupt() { status = "interrupted"; },
        publish() { status = "complete"; },
        handle(req, res) {
            if (status === "original") return false;
            if (removed.has(req.url)) {
                res.writeHead(404).end();
                return true;
            }
            // Serve the old document with the new worker on the first attempt.
            if (req.url === "/index.html" && status !== "complete") return false;
            if (!replaced.has(req.url)) return false;
            const type = req.url === "/index.html" ? "text/html"
                : req.url.endsWith(".bin") ? "application/octet-stream" : "text/javascript";
            res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }).end(replaced.get(req.url));
            return true;
        },
    };
}

async function lab(t, directory, { regular = false, headless = true, campus = false, webRelease = false, sample = false, administrative = false, consent = false } = {}) {
    const source = directory && await preview(directory);
    if (source) t.after(() => source.close());
    const instance = await classroom(t, { sample, administrative });
    if (campus) instance.campus = campusServer();
    if (webRelease) instance.release = webUpdate(directory);
    const credentials = testCertificate();
    const manifestFile = directory && path.join(directory, "_expo/routes.json");
    const manifest = withAccountReturn(manifestFile ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {});
    const compile = rules => rules.map(rule => ({ ...rule, namedRegex: new RegExp(rule.namedRegex) }));
    const hosted = createRequestHandler({
        getRoutesManifest: () => ({
            htmlRoutes: compile(manifest.htmlRoutes), apiRoutes: [], notFoundRoutes: [],
            redirects: compile(manifest.redirects), pageHeaders: compile(manifest.pageHeaders),
        }),
        getHtml: () => returnPage,
    });
    const tls = https.createServer(credentials, (req, res) => {
        const host = "https://" + req.headers.host;
        if (host === api) return instance.handler(req, res);
        if (host === instance.campus?.origin) return instance.campus.handle(req, res);
        if (host === provider && req.url.startsWith("/auth?")) {
            const params = new URL(req.url, provider).searchParams;
            const state = params.get("state");
            if (consent && !params.has("resume")) {
                // A form submission stays subject to the issuer's policy across
                // redirects. A direct visit to the callback cannot test this.
                if (req.method === "GET") {
                    return res.writeHead(200, {
                        "Content-Type": "text/html",
                        "Content-Security-Policy": "default-src 'none'; form-action 'self' " + new URL(callback).origin,
                    }).end('<form method="post"><button name="choice" value="allow">Allow</button>' +
                        '<button name="choice" value="deny">Cancel</button></form>');
                }
                let body = "";
                req.on("data", chunk => { body += chunk; });
                return req.on("end", () => {
                    params.set("resume", new URLSearchParams(body).get("choice") === "allow" ? "allow" : "deny");
                    res.writeHead(303, { Location: "/auth?" + params }).end();
                });
            }
            const result = params.get("resume") === "deny" ? "error=access_denied" : "code=local-test";
            return res.writeHead(303, { Location: callback + "?" + result + "&state=" + encodeURIComponent(state) }).end();
        }
        if (host === new URL(school.callback).origin) {
            // Exercise the same static hosting rule as the public website.
            // Neither the browser test nor Expo receives the client secret.
            return hosted(new Request(host + req.url, { method: req.method })).then(async response => {
                const body = await response.text();
                res.writeHead(response.status, Object.fromEntries(response.headers)).end(body);
            }).catch(() => res.writeHead(500).end());
        }
        if (host !== site) return res.writeHead(404).end();
        if (instance.release?.handle(req, res)) return;
        if (!source) return res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Cookie test</title>");
        const request = http.request(source.origin, {
            method: req.method, path: req.url, headers: { ...req.headers, host: new URL(source.origin).host },
        }, upstream => {
            res.writeHead(upstream.statusCode, upstream.headers);
            upstream.on("error", () => res.destroy());
            upstream.pipe(res);
        });
        res.once("close", () => {
            if (!res.writableFinished) request.destroy();
        });
        request.on("error", () => res.destroy());
        req.pipe(request);
    });
    tls.listen(0, "127.0.0.1");
    await once(tls, "listening");
    t.after(() => { tls.close(); tls.closeAllConnections(); });
    const options = {
        executablePath: process.env.CHROME_PATH || (process.platform === "darwin"
            ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome"),
        args: [
            "--no-proxy-server", "--disable-background-networking", "--disable-quic",
            "--host-resolver-rules=MAP * 127.0.0.1:" + tls.address().port,
            "--ignore-certificate-errors-spki-list=" + credentials.pin,
        ],
    };
    if (regular) {
        // Chromium disables installation in an incognito context. A fresh,
        // temporary user data directory is removed by Playwright on close.
        const context = await chromium.launchPersistentContext("", {
            ...options, headless, reducedMotion: "reduce", timezoneId: "Europe/Rome", locale: "en-GB",
            // Use the installed window's own size and display mode.
            ...(!headless && { viewport: null }),
        });
        t.after(() => context.close());
        return { ...instance, context, api, site };
    }
    const browser = await chromium.launch({ ...options, headless });
    t.after(() => browser.close());
    return { ...instance, browser, api, site };
}

module.exports = { lab };
