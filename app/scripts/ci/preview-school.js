// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only launcher. Never bundle the sample issuer or routes into
// the application, the production server or the exported website.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { lab } = require("./browser-lab");
const { signIn } = require("./browser-helpers");
const { sampleMail } = require("./sample-school");

function walkthrough(directory, headless = false) {
    const pages = new Map();
    const cleanup = [];
    let env;

    async function reset() {
        pages.clear();
        env = undefined;
        for (const stop of cleanup.splice(0).reverse()) await stop();
    }

    async function open(role) {
        if (!env?.browser.isConnected()) {
            await reset();
            env = await lab({ after: stop => cleanup.push(stop) }, directory, { headless, sample: true });
        }
        const actors = { student: env.group.alice, teacher: env.group.teacher, office: env.admin, join: env.group.bob };
        if (!Object.hasOwn(actors, role)) throw new Error("Unknown sample role");
        const active = pages.get(role);
        if (active && !active.isClosed()) {
            await active.bringToFront();
            return active;
        }

        // Each role has a separate cookie jar. Select the simulated issuer
        // only for that window's initial handoff, never for a later visitor.
        const existing = new Set(env.browser.contexts());
        try {
            const page = await signIn(env, actors[role], null);
            const context = page.context();
            await context.route(env.api + "/api/account/xcenter/start", route => route.abort());
            page.once("close", () => context.close().catch(() => {}));
            const section = role === "student" ? "chat" : "schools";
            const url = new URL("/profile/" + section, env.site);
            if (role !== "join") url.searchParams.set("schoolId", env.schoolId);
            if (role === "office") url.searchParams.set("view", "office");
            await page.goto(url.href);
            if (role === "join") await page.getByLabel(require("../../locales/en.json").school.address, { exact: true }).waitFor();
            else await page.getByText("Evergreen Academy", { exact: true }).first().waitFor();
            pages.set(role, page);
            return page;
        } catch (error) {
            for (const context of env.browser.contexts()) {
                if (!existing.has(context)) await context.close().catch(() => {});
            }
            throw error;
        }
    }

    // The sample issuer chooses one actor at a time. Avoid mixed roles
    // when several windows are opened or reset in quick succession.
    let pending = Promise.resolve();
    function enqueue(work) {
        const current = pending.then(work);
        pending = current.catch(() => {});
        return current;
    }
    return {
        open: role => enqueue(() => open(role)),
        reset: () => enqueue(reset),
        mailbox: () => env && sampleMail(env.mailbox, "second@school.example"),
    };
}

async function launcher(guide, port = 4174) {
    const source = fs.readFileSync(path.join(__dirname, "sample-school.html"), "utf8");
    const logo = fs.readFileSync(path.join(__dirname, "../../public/icons/school-192.png"));
    const roles = new Set(["/student", "/teacher", "/office", "/join"]);
    const server = http.createServer(async (req, res) => {
        const host = "127.0.0.1:" + server.address().port;
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        if (req.headers.host !== host) return res.writeHead(403).end();
        if (req.method === "GET" && req.url === "/") {
            const nonce = randomBytes(24).toString("base64");
            res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'nonce-" + nonce +
                "'; style-src 'nonce-" + nonce + "'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
            return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
                .end(source.replaceAll("{{nonce}}", nonce));
        }
        if (req.method === "GET" && req.url === "/logo.png") {
            return res.writeHead(200, { "Content-Type": "image/png" }).end(logo);
        }
        if (req.method !== "POST" || req.headers.origin !== "http://" + host ||
            req.headers["sec-fetch-site"] !== "same-origin" || req.headers["x-school-sample"] !== "open") {
            return res.writeHead(403).end();
        }
        try {
            res.setHeader("Content-Type", "application/json");
            if (req.url === "/mail") return res.end(JSON.stringify({ code: guide.mailbox() || null }));
            if (req.url === "/reset") await guide.reset();
            else if (roles.has(req.url)) await guide.open(req.url.slice(1));
            else return res.writeHead(404).end();
            res.end("{}");
        } catch {
            // No browser state, mail, role credentials or internal errors in responses.
            res.writeHead(503).end("{}");
        }
    });
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    return {
        origin: "http://127.0.0.1:" + server.address().port,
        async close() {
            server.close();
            server.closeAllConnections();
            await guide.reset();
        },
    };
}

if (require.main === module) {
    const directory = path.resolve(__dirname, "../../.expo/preview");
    const guide = walkthrough(directory);
    launcher(guide).then(site => {
        console.log("School Manager sample walkthrough", site.origin);
        for (const event of ["SIGINT", "SIGTERM"]) process.once(event, () => site.close());
    }).catch(() => {
        console.error("Could not start the school walkthrough on port 4174.");
        process.exitCode = 1;
    });
}

module.exports = { launcher, walkthrough };
