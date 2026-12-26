// SPDX-License-Identifier: AGPL-3.0-only
// A loopback-only server for the exported PWA. No proxy and no project files.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { once } = require("node:events");

const { callback } = require("./account-return");

const types = {
    js: "text/javascript", css: "text/css", html: "text/html", json: "application/json",
    webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml",
    jpg: "image/jpeg", jpeg: "image/jpeg", ico: "image/x-icon", webp: "image/webp",
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm",
};

function exportedFiles(directory) {
    const root = fs.realpathSync(directory);
    if (!fs.statSync(path.join(root, "index.html")).isFile() ||
        !fs.statSync(path.join(root, "_expo/static")).isDirectory()) throw new Error("Missing Expo export.");
    const files = new Map();
    for (const entry of fs.readdirSync(root, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile()) continue;
        const full = path.join(entry.parentPath, entry.name);
        const relative = path.relative(root, full).split(path.sep).join("/");
        if (relative.split("/").some(part => part.startsWith(".")) || fs.realpathSync(full) !== full) continue;
        if (relative === "_expo/routes.json") continue;
        const type = types[path.extname(relative).slice(1)];
        if (type) files.set("/" + relative, { full, type });
    }
    return files;
}

async function preview(directory, port = 0, access = null) {
    const files = exportedFiles(directory);
    const server = http.createServer((req, res) => {
        if (access && req.url === "/.well-known/school-preview") {
            res.setHeader("Cache-Control", "private, no-store");
            res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
            if (req.method !== "POST" || req.headers.host !== "127.0.0.1:" + port ||
                req.headers.origin !== "http://" + req.headers.host || req.headers["x-school-client"] !== "web" ||
                req.headers["sec-fetch-site"] !== "same-origin") return res.writeHead(403).end();
            return access.proof().then(value => res.writeHead(200, {
                "Content-Type": "text/plain", "X-Content-Type-Options": "nosniff",
            }).end(value)).catch(() => res.writeHead(503).end());
        }
        if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || "") ||
            !["GET", "HEAD"].includes(req.method)) return res.writeHead(403).end();
        let name;
        try {
            name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
        } catch {
            return res.writeHead(400).end();
        }
        // Only the registered HTTPS host handles an authorization response.
        if (name === callback.pathname) return res.writeHead(404, { "Cache-Control": "no-store" }).end();
        const navigate = req.headers["sec-fetch-mode"] === "navigate" || req.headers.accept?.includes("text/html");
        // A public changelog path can end with a dotted version identifier.
        const route = !/^\/(?:api|assets|_expo|icons|images)(?:\/|$)/.test(name)
            && !types[path.extname(name).slice(1)];
        const file = files.get(name) || ((name === "/" || (navigate && route)) && files.get("/index.html"));
        if (!file) return res.writeHead(404).end();
        res.setHeader("Content-Type", file.type);
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "HEAD") return res.end();
        fs.createReadStream(file.full).on("error", () => res.destroy()).pipe(res);
    });
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    return { origin: "http://127.0.0.1:" + server.address().port, close: () => server.close() };
}

if (require.main === module) {
    preview(process.argv[2] || "dist", Number(process.env.PORT || 8081))
        .then(({ origin }) => console.log("School Manager preview", origin))
        .catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { preview };
