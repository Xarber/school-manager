#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Instrument first-party logic before TypeScript transpilation. This keeps
// Istanbul locations in the original source, including the VM test adapters.
const { createRequire, registerHooks } = require("node:module");
const { execFileSync, spawnSync } = require("node:child_process");
const { fileURLToPath } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
const directory = process.cwd();
const project = path.basename(directory);
const local = createRequire(path.join(directory, "package.json"));
const { createInstrumenter } = local("istanbul-lib-instrument");
const { createCoverageMap } = local("istanbul-lib-coverage");
const budgets = require("../config/performance-budgets.json").coverage;
const scratch = path.join(directory, "node_modules");

function logic(file) {
    if (!file.startsWith(project + "/")) return false;
    if (project === "server") {
        return /^(server\/(index|db\/.+))\.js$/.test(file)
            && !/(\.test|\/testApi|\/testContainer)\.js$/.test(file);
    }
    return /^app\/(?:constants|utils|data)\/.*\.tsx?$/.test(file)
        && !file.endsWith(".d.ts") && file !== "app/data/captureIndex.ts";
}

function instrument(file, source) {
    const parserPlugins = file.endsWith(".tsx") ? ["typescript", "jsx"] : file.endsWith(".ts") ? ["typescript"] : [];
    const engine = createInstrumenter({ esModules: true, parserPlugins, coverageGlobalScope: "globalThis",
        coverageGlobalScopeFunc: false, compact: false });
    const output = engine.instrumentSync(source, file);
    return { output, counters: engine.lastFileCoverage() };
}

function attach() {
    globalThis.__coverage__ = {};
    globalThis.__schoolInstrument = (file, source) => {
        const name = project + "/" + file;
        return logic(name) ? instrument(name, source).output : source;
    };
    if (project === "server") {
        registerHooks({
            load(url, context, next) {
                const loaded = next(url, context);
                if (loaded.format !== "commonjs" || !url.startsWith("file:")) return loaded;
                const file = path.relative(root, fileURLToPath(url)).split(path.sep).join("/");
                if (!logic(file)) return loaded;
                const source = loaded.source?.toString() ?? fs.readFileSync(fileURLToPath(url), "utf8");
                return { ...loaded, source: instrument(file, source).output };
            },
        });
    }
    process.once("exit", () => {
        const name = process.env.SM_COVERAGE_RUN + "." + process.pid + ".json";
        fs.writeFileSync(path.join(scratch, name), JSON.stringify(globalThis.__coverage__));
    });
}

function git(...args) {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
}

function changed(base) {
    if (!/^[a-f0-9]{7,40}$/.test(base)) throw new Error("Provide an unambiguous base revision.");
    const revision = git("rev-parse", "--verify", base + "^{commit}").trim();
    git("merge-base", "--is-ancestor", revision, "HEAD");
    const differences = git("diff", "--diff-filter=AMR", "-U0", "--no-color", "--no-ext-diff", revision, "--", project);
    const files = new Map();
    let lines;
    for (const row of differences.split("\n")) {
        if (row.startsWith("+++ b/")) {
            const file = row.slice(6);
            lines = logic(file) ? new Set() : null;
            if (lines) files.set(file, lines);
        }
        const match = row.match(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/);
        if (!match || !lines) continue;
        const from = Number(match[1]);
        const count = Number(match[2] ?? "1");
        for (let i = from; i < from + count; i++) lines.add(i);
    }
    for (const file of git("ls-files", "--others", "--exclude-standard", "--", project).split("\n").filter(logic)) {
        const source = fs.readFileSync(path.join(root, file), "utf8");
        files.set(file, new Set(source.split("\n").map((_, index) => index + 1)));
    }
    return { revision, files };
}

function scores(file, lines, map) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    // Include changed services that no test imported. Omitting them would
    // silently improve the result whenever a new service had no tests.
    const empty = instrument(file, source).counters;
    if (!map.files().includes(file)) map.addFileCoverage(empty);
    const record = map.fileCoverageFor(file);
    const statements = Object.entries(record.getLineCoverage()).filter(([line]) => lines.has(+line));
    const branches = [];
    const missed = [];
    for (const [id, branch] of Object.entries(record.branchMap)) {
        record.b[id].forEach((value, i) => {
            const line = branch.locations[i]?.start.line ?? branch.line;
            if (!lines.has(line) && !lines.has(branch.line)) return;
            branches.push(value);
            if (!value) missed.push(line);
        });
    }
    return {
        file, lines: statements.length, coveredLines: statements.filter(([, hits]) => hits > 0).length,
        branches: branches.length, coveredBranches: branches.filter(hits => hits > 0).length,
        uncovered: statements.filter(([, hits]) => !hits).map(([line]) => +line),
        missingBranches: [...new Set(missed)].sort((a, b) => a - b),
    };
}

function main() {
    if (!["app", "server"].includes(project)) throw new Error("Run coverage from app or server.");
    const { revision, files } = changed(process.env.COVERAGE_BASE || budgets.base);
    const run = ".school-coverage-" + process.pid;
    const tests = project === "app" ? "tests/*.test.cjs" : "db/*.test.js";
    const result = spawnSync(process.execPath, ["--require", __filename, "--test", "--test-concurrency=3", tests], {
        cwd: directory, stdio: "inherit", env: { ...process.env, SM_COVERAGE_RUN: run },
    });
    const map = createCoverageMap({});
    for (const file of fs.readdirSync(scratch)) {
        if (!file.startsWith(run + ".") || !file.endsWith(".json")) continue;
        const output = path.join(scratch, file);
        map.merge(JSON.parse(fs.readFileSync(output)));
        fs.unlinkSync(output);
    }
    const records = [...files].map(([file, lines]) => scores(file, lines, map));
    const sum = key => records.reduce((n, item) => n + item[key], 0);
    const percent = (covered, all) => all ? Math.floor(10000 * covered / all) / 100 : null;
    const lines = percent(sum("coveredLines"), sum("lines"));
    const branches = percent(sum("coveredBranches"), sum("branches"));
    const passed = result.status === 0 && (lines === null || lines >= budgets.lines)
        && (branches === null || branches >= budgets.branches);
    const report = {
        project, base: revision, revision: git("rev-parse", "HEAD").trim(), measuredAt: new Date().toISOString(),
        dirty: git("status", "--porcelain", "--", project).split("\n").some(row => !!row && !row.endsWith(".DS_Store")),
        tests: result.status === 0, lines, branches, passed, records,
    };
    const name = project + "-coverage.json";
    fs.writeFileSync(path.join(scratch, name), JSON.stringify(report, null, 2) + "\n");
    console.log("Changed logic", { project, lines, branches, passed, report: "node_modules/" + name });
    if (!passed) process.exitCode = 1;
}

if (require.main === module) main();
else if (/^\.school-coverage-\d+$/.test(process.env.SM_COVERAGE_RUN || "")) attach();
