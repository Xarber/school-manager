#!/usr/bin/env node

/**
 * app/scripts/ci/download-builds.js
 *
 * Responsibilities:
 *  - Read build-manifest.json
 *  - Require finished remote builds from the preceding workflow step
 *  - Download every finished artifact
 *  - Store artifacts inside .ci/artifacts
 *  - Update build-manifest.json with download information
 *
 * This script intentionally does NOT:
 *  - Rename artifacts
 *  - Generate release notes
 *  - Create GitHub releases
 */

const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const PROJECT_ROOT = path.resolve(__dirname, "../..");

const CI_DIR = path.join(PROJECT_ROOT, ".ci");
const ARTIFACT_DIR = path.join(CI_DIR, "artifacts");

const MANIFEST_PATH = path.join(
    CI_DIR,
    "build-manifest.json"
);

async function main() {
    ensureExists(MANIFEST_PATH);

    fs.mkdirSync(ARTIFACT_DIR, {
        recursive: true,
    });

    const manifest = JSON.parse(
        fs.readFileSync(MANIFEST_PATH, "utf8")
    );

    if (!Array.isArray(manifest.builds)) {
        throw new Error("Invalid build manifest.");
    }

    for (const build of manifest.builds) {
        await downloadBuild(build);
    }

    fs.writeFileSync(
        MANIFEST_PATH,
        JSON.stringify(manifest, null, 4)
    );

    console.log("");
    console.log("All artifacts downloaded.");
}

async function downloadBuild(build) {
    const eas = Array.isArray(build.eas)
        ? build.eas[0]
        : build.eas;

    if (!eas) {
        throw new Error(
            `Missing EAS metadata for ${build.profile}.`
        );
    }

    if (eas.status !== "FINISHED") {
        throw new Error(
            `Build ${build.profile} finished with status ${eas.status}.`
        );
    }

    const artifactUrl =
        eas.artifacts?.applicationArchiveUrl;

    if (!artifactUrl) {
        throw new Error(
            `No artifact URL found for ${build.profile}.`
        );
    }

    const pathname = new URL(artifactUrl).pathname;

    let extension;

    if (pathname.endsWith(".tar.gz")) {
        extension = ".tar.gz";
    } else {
        extension = path.extname(pathname);
    }

    const outputFile = path.join(
        ARTIFACT_DIR,
        `${eas.id}${extension}`
    );

    console.log(
        `Downloading ${path.basename(outputFile)}...`
    );

    const response = await fetch(artifactUrl);

    if (!response.ok) {
        throw new Error(
            `Failed to download artifact (${response.status}).`
        );
    }

    await pipeline(
        Readable.fromWeb(response.body),
        fs.createWriteStream(outputFile)
    );

    build.localFile = outputFile;
    build.extension = extension.startsWith(".")
        ? extension.slice(1)
        : extension;

    console.log(`Saved -> ${outputFile}`);
}

function ensureExists(file) {
    if (!fs.existsSync(file)) {
        throw new Error(`Missing file:\n${file}`);
    }
}

main().catch((err) => {
    console.error("");
    console.error(err);
    console.error("");
    process.exit(1);
});