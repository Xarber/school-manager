// SPDX-License-Identifier: AGPL-3.0-only
const { createHash } = require("node:crypto");
const { getDefaultConfig } = require("expo/metro-config");
const { getConfig } = require("expo/config");

const config = getDefaultConfig(__dirname);
// Keep Expo Camera's optional web QR reader on the same origin as the app.
if (!config.resolver.assetExts.includes("wasm")) config.resolver.assetExts.push("wasm");
const { exp } = getConfig(__dirname, { isPublicConfig: true });

// Expo inlines the public manifest into expo-constants on web. A change to
// Git HEAD or the delivery channel alone doesn't change that module's source.
// Keep repeat exports cacheable without carrying another build's identity.
const { build, ...extra } = exp.extra;
const identity = { ...build, date: process.env.BUILD_DATE };
const manifest = { ...exp, extra: { ...extra, build: identity } };
const digest = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
config.cacheVersion += "-school-" + digest;

module.exports = config;
