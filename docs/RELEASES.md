# Releases

Existing branches are development, testing, alpha, beta and master. Existing GitHub Actions release and update workflows remain unchanged. The overhaul branch is isolated; no release has been initiated. Review the current workflow triggers, run source checks, verify all target artifacts and screenshots, and reconcile release metadata before promotion. No store license acquisition or new release destination is authorized by this change.

## Developer record

The published release list lives in `app/data/publishedReleases.json`. GitHub release dates describe publication. They may precede later replacements of an asset. The build revision in each available BuildInfo.json and the historical tag target are recorded separately. On 23 December 2026 those differ for v1.0.5 (8b87564 / 36e8d39), v1.0.5-dev (b92291c / 222944b) and v1.0.4-dev (d132224 / 08301e6). The two older development releases have only tag evidence. Their history does not share the relevant tagged ancestors with current development. Neither 0.0 (AltSource) nor an unpublished draft counts as an app release.

With full Git history, run `node scripts/ci/release-history.js --check` in app. Omit the flag to regenerate the offline archive after reviewing published evidence. Each range uses a published ancestor on that channel. An initial range includes its full reachable non-merge history. The config appends a separate working range at launch or build configuration time when Git is available. It excludes unrelated branches, author metadata and sensitive-looking messages. Missing history in a shallow checkout does not establish an empty release. Keep a full checkout for release validation.

The legacy EAS download helper consumes an already completed manifest. A pending or failed entry is rejected. Polling, build submission, renaming and publication are separate workflow stages. The unused second polling and command execution path has been removed. The download script passed Node syntax validation without requesting an artifact.

## What's New

The overhaul uses **1.1.0, build 2** as an unpublished development baseline. The v1.0.5 APK and device IPA were downloaded in memory and checked against the GitHub asset digests on 23 December 2026. Their respective Android manifest and iOS property list reported version code 1 and build 1. The iOS minimum was 16.4. The APK certificate identified itself as Android Debug. Do not authorize it for production App Links or automatic replacement. Review release signing separately before publication.

Keep marketing versions in package.json, package-lock.json, app.json and the Tauri configuration and Cargo metadata aligned. The Expo config reads a numeric BUILD_NUMBER at least as large as the checked-in native baseline. Both platforms use that number. Set APP_CHANNEL and APP_VARIANT per build. BUILD_COMMIT, BUILD_DATE and DELIVERY_ID identify the actual delivery independently. Each new distributed binary for the same package needs a higher build number.

The release editor is `app/data/releaseDraft.json`. Review Conventional Commit references, both translations and the matching icons. `node scripts/ci/release-data.js` validates them against real Git history. Set APP_CHANNEL to check the selected range. After publishing, retain the identity, version, date, tag, build and tag revisions, channel, overview and all notes in publishedReleases.json. Keep prior entries. For a meaningful compatible OTA change use a distinct descriptive identity in the draft (for example 1.1.0.calendar) and archive the previous notes. Never use a fresh commit hash as the note identity.

Settings → Release history reads the bundled archive offline. A specific release is at `/profile/settings/changelog-<identity>`. Technical records at `/profile/settings/technical-<identity>` require Developer Options. The tour acknowledges the installed notes when skipped or completed. Returning users see at most three highlights at an idle, unlocked Home, with skipped releases summarized by channel. Dismissal stores the identity on the device. Failure to save dismisses for that session. The update installer is a separate experience.

## Stable AltSource

The established permanent release is [0.0](https://github.com/Xarber/school-manager/releases/tag/0.0). Keep this address so installed sources continue to refresh. Exclude it and any future metadata-only tags from update selection. The repository and this release are public.

Run `python3 -B .github/test_source.py` for fixture tests. Run `python3 .github/update_json.py` for an anonymous read-only check of the latest public stable asset. Add --write to refresh the **local** JSON after validation. The tool downloads the device IPA into memory, checks its published digest, size, version, bundle identifier, platform and minimum OS, and derives privacy usage descriptions. It rejects a signed app or new extension until the entitlement inventory is updated. The approved [AltStore source format](https://faq.altstore.io/developers/make-a-source) requires those disclosures. The historical 1.0.5 screenshot set remains until a newer iOS release has an approved device capture.

The existing stable publication workflow saves the previous live source, rejects omitted releases, updates the fixed asset when changed, and checks for exact public metadata before recording the change. To recover a partial distribution, compare --verify with the previous workflow artifact. Repair the generation or asset stage and retry independently of the native builds. If restoration is needed, validate the prior asset before uploading it back to the same 0.0 release. Only an authorized publication or recovery may change the live source. Never use a beta tag in the stable source.
