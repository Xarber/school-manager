# Releases

Existing branches are development, testing, alpha, beta and master. Existing GitHub Actions release and update workflows remain unchanged. The overhaul branch is isolated; no release has been initiated. Review the current workflow triggers, run source checks, verify all target artifacts and screenshots, and reconcile release metadata before promotion. No store license acquisition or new release destination is authorized by this change.

## Developer record

The published release list lives in `app/data/publishedReleases.json`. GitHub release dates describe publication. They may precede later replacements of an asset. The build revision in each available BuildInfo.json and the historical tag target are recorded separately. On 23 December 2026 those differ for v1.0.5 (8b87564 / 36e8d39), v1.0.5-dev (b92291c / 222944b) and v1.0.4-dev (d132224 / 08301e6). The two older development releases have only tag evidence. Their history does not share the relevant tagged ancestors with current development. Neither 0.0 (AltSource) nor an unpublished draft counts as an app release.

With full Git history, run `node scripts/ci/release-history.js --check` in app. Omit the flag to regenerate the offline archive after reviewing published evidence. Each range uses a published ancestor on that channel. An initial range includes its full reachable non-merge history. The config appends a separate working range at launch or build configuration time when Git is available. It excludes unrelated branches, author metadata and sensitive-looking messages. Missing history in a shallow checkout does not establish an empty release. Keep a full checkout for release validation.

The legacy EAS download helper consumes an already completed manifest. A pending or failed entry is rejected. Polling, build submission, renaming and publication are separate workflow stages. The unused second polling and command execution path has been removed. The download script passed Node syntax validation without requesting an artifact.
