# UADS traceability

The active standard is the user-supplied UADS baseline dated 6 December 2026, including §0 and §§1–52. Section text remains authoritative. Version 2 of the local manifest separates implementation, applicability and evidence.

- [uads.json](../uads.json) declares the Expo mobile and web clients, Tauri shell and Express service, development channels, gate entry points and recorded results. A capability in source has no implied test result.
- [The registry](../config/uads-requirements.json) retains the original section IDs, adds §0 and breaks out independently testable controls starting at 101 within each category. Every entry states its owner section, condition, gate, verification, checks, evidence and dependencies. A dependency on the parent section establishes scope. A verified child does not pass its parent.
- [The JSON Schema](../config/uads-schema.json) uses Draft 2020-12. Migration from version 1 preserves identifiers, replaces feature labels with required status and source paths, and requires a reason for blocked or failed controls. Results include method, scope, platform, UTC time, revision and references. Waivers need matching approval, scope, risks, mitigation and review.
- [Performance budgets](../config/performance-budgets.json) govern changed logic coverage, API samples, web and native measurements. [Delivery metadata](../config/release-metadata.json) binds identifiers and channels to the existing repository. The fixed historical metadata release stays outside application ordering.

## Checks

With Python 3.12 or newer and jsonschema 4.25.1 run `python3 scripts/validate-uads.py` and `python3 -B scripts/test_uads.py`. The validator checks schema, actual project declarations, gate and evidence paths, duplicate and dependent IDs, section coverage, evidence timing and approval pairing. It does not execute remote workflows or certify the contents of a linked report. The source workflow runs independent lint, source, package, security, test and coverage gates. Inspect the linked run and its exact revision before recording a new result.

| Gate | Review point |
| --- | --- |
| Source | Both locked installs, lint, types, Expo dependency check, source scans and changed-code coverage on testing |
| Browser | The exported app and isolated API with desktop and mobile layouts, assisted keyboard and manual review |
| Native | Device or emulator identity, exact binary, platform-specific outcomes and remaining physical checks |
| Release | Approved channel, build identity, validated formats, genuine captures and user-facing notes before a draft |
| Distribution | Approved publication and verified download, update and metadata receipts |
| Operations | Staging, live checks, recovery and alerts only with access and authority |
| Review | Human-size comparison to the requested behavior, privacy requirements and current ledger |

A pending entry means its evidence has not been established for the whole scope. Blocked entries name an external dependency. Failed evidence stays attached to its revision until a correction is checked. Keep earlier run references in [the ledger](ACTIVE_TASKS.md). No new release or migration follows from structural validation. See [testing](TESTING.md), [release procedures](RELEASES.md) and [incident response](OPERATIONS.md).

## Repository checks

The validator checks local inline Markdown links in the root guides, the client guide and the main pages in `docs`. It follows relative paths such as `../README.md` within the repository, rejects missing files and escaping paths, and leaves external destinations and heading fragments for separate checks. Task rows must retain their ordered identifiers, request, §52 state and evidence or next action. These checks do not infer completion from a row's text.

The license check compares the existing text with a whitespace-normalized fingerprint of the [GNU AGPL version 3](https://www.gnu.org/licenses/agpl-3.0.txt) and checks `AGPL-3.0-only` on both Node packages and the Tauri package. This detects drift in the project license. Third-party terms and store eligibility require their own reviews.

The project owner approved one Android emulator frame timing exception for 1.1.0 on 1 January 2027. [Timing results](TESTING.md#pixel-after-the-posting-update) stay visible. A release-specific exception records `releaseVersion` in `uads.json`. Validation fails when the app marketing version changes until the result is reviewed. All other controls and the 16.7 ms target remain unchanged.
