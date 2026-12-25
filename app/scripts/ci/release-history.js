// SPDX-License-Identifier: AGPL-3.0-only
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const published = require("../../data/publishedReleases.json");

const cwd = path.resolve(__dirname, "../../..");
const output = path.join(__dirname, "../../data/technicalNotes.json");
const revision = /^[0-9a-f]{40}$/;
const options = { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] };

function git(...args) {
    return execFileSync("git", args, options).trim();
}

function ancestor(from, to) {
    if (!revision.test(from) || !revision.test(to) || from === to) return false;
    return spawnSync("git", ["merge-base", "--is-ancestor", from, to], options).status === 0;
}

// A mutable tag may not describe the released binary. The published build
// receipt takes precedence. Do not select unrelated tags by version order.
function baseline(to, channel, releases = published, related = ancestor) {
    const candidates = releases.filter(item => item.channel === channel);
    for (const item of candidates) {
        const commit = item.commit || item.tagCommit;
        if (related(commit, to)) return commit;
    }
    return null;
}

function safe(text) {
    const value = text.trim().replace(/\s+/g, " ");
    if (/(?:rainbow|arcobaleno|xid-db-|bearer\s|[\w.%-]+@[\w.-]+\.|BEGIN [\w ]*PRIVATE KEY|(?:password|secret|token)\s*[=:]|https?:\/\/\S+@|[A-Za-z0-9_-]{48,})/i.test(value)) {
        return "";
    }
    return value;
}

function changes(to, from) {
    if (!revision.test(to) || (from && !ancestor(from, to))) throw new Error("Unverified commit range.");
    const range = from ? from + ".." + to : to;
    const records = git("log", "--no-merges", "--format=%x1e%H%x1f%s%x1f%b%x1f", "--name-only", range);
    return records.split("\x1e").filter(Boolean).map(block => {
        const [commit, subject, body, paths] = block.split("\x1f");
        if (!revision.test(commit) || paths === undefined) throw new Error("Invalid Git log record.");
        const files = paths.split("\n").map(file => file.replace(/^app\//, "").split("/")[0])
            .filter(name => /^[a-zA-Z0-9_.()-]{1,60}$/.test(name) && !name.startsWith("."));
        const title = safe(subject).slice(0, 512);
        const description = safe(body).slice(0, 640);
        return { commit, title, description: description || [...new Set(files)].slice(0, 4).join(", ") };
    });
}

function currentNotes(commit, channel) {
    if (!commit || !revision.test(commit)) return;
    const candidate = path.join(__dirname, "../../data/buildHistory.json");
    if (process.env.EAS_BUILD === "true" && fs.existsSync(candidate)) {
        const notes = JSON.parse(fs.readFileSync(candidate, "utf8"));
        if (notes.commit !== commit || !notes.entries?.length) throw new Error("Unmatched build history.");
        return notes;
    }
    try {
        const from = baseline(commit, channel) || baseline(commit, "stable");
        if (!from) return;
        return { commit, from, entries: changes(commit, from) };
    } catch {
        // Shallow and source-only distributions may lack the Git range.
        // Release validation treats missing range evidence as a blocker.
    }
}

function archive() {
    return published.map((release, index) => {
        const { tag, tagCommit, channel, version } = release;
        if (git("rev-parse", "--verify", "refs/tags/" + tag + "^{}") !== tagCommit) {
            throw new Error("Review changed historical tag " + tag);
        }
        const commit = release.commit || tagCommit;
        const from = baseline(commit, channel, published.slice(index + 1));
        return { version, commit, tagCommit, from, entries: changes(commit, from) };
    });
}

if (require.main === module) {
    const result = JSON.stringify(archive()) + "\n";
    if (process.argv.includes("--check")) {
        if (fs.readFileSync(output, "utf8") !== result) throw new Error("Refresh the archived developer notes.");
    } else {
        fs.writeFileSync(output, result);
    }
}

module.exports = { baseline, changes, currentNotes, archive, safe };
