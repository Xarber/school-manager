# Ideas

Open Settings, tap the version three times and open Developer Options → Ideas. Write a title and optional details, category, priority and reproduction steps. Use search and the expandable filters to find entries. Select several to change status, share or remove them together. The implemented state requires a verified change reference and a version. Review the history or follow the release link when that version is in the archive. Reopening retains earlier references. Duplication starts a fresh pending record.

## Storage and privacy

Drafts are private to a device profile or the current origin and account. `app/data/ideaStorage.ts` serializes writes, compares the observed snapshot and uses a browser lock when available. It keeps entries across normal cache maintenance. Local storage is not a secret store. Keep school records, credentials and personal information out of ideas. Deleted copies are independent. If the stored collection cannot be parsed, recover the original storage or a known export before editing. A stale editor must reload, preserving the newer saved copy.

When connected to X-Center ID, Import and export also offers a private copy. Review uploads and downloads independently. Only selected changes are sent to the user's container. Identical entries are skipped. A write requires the currently viewed revision and an interrupted batch reports the number saved. Reload the preview to resume without overwriting newer edits. Manage private copies removes a remote entry only after confirmation and revision verification. No GitHub token or publication is involved.

## Interchange

Export JSON creates IDEAS.json through the device's share sheet or a browser download. Version 1 records the application, project, UTC export time and ideas. An idea contains a UUID, title, description, steps, category, priority, status, reference, version, created and updated times, and a chronological history of status and implementation changes. See `app/data/ideas.ts` for the supported values. Earlier version 1 collections without optional project and export-time fields remain readable. JSON files are limited to 1.5 MB. Private records have a separate 60 KB per-record limit. Markdown is for reading, not import.

Preview counts new, identical and differing IDs. Conflicts preserve the existing version by default. Review details before selecting the incoming version or retaining both under separate IDs. Upload never removes entries absent from the device. Share only sanitized exports with the maintainer. The project collection in [IDEAS.json](IDEAS.json) is separate from all private copies and requires explicit approval before public changes. Agents check this file under [AGENTS.md](../AGENTS.md).
