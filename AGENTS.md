# School Manager development

Apply the user's Universal Application Development Standards, including the build start gate and persistent queue. Start from [docs/INDEX.md](docs/INDEX.md), [docs/ACTIVE_TASKS.md](docs/ACTIVE_TASKS.md), and [uads.json](uads.json). Review any recorded Developer Ideas in [docs/IDEAS.json](docs/IDEAS.json); ask before implementing unrelated items. Preserve legacy account IDs and class membership, use the official X-Center ID SDK, and never commit credentials or private school records. Keep the existing human-written coding conventions and translated UI.

Run source checks independently. Do not promote the overhaul to release branches until the implementation and verification queue allows it.

For a substantial change read docs/IDEAS.json, count pending, approved and deferred records and check new or seemingly implemented ideas against current behavior. Summarize related items and ask which to do now or another time if the user has not already decided. Retain all unselected entries. Only mark an idea implemented after verification, preserving history, change reference, version and a corresponding user-facing release entry. Keep private device exports out of Git without explicit publication approval.
