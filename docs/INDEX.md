# School Manager developer context

School Manager is an Expo/React Native application and Express API for managing classes, assignments, lessons, communications, calendars and study activities. It also has a Tauri desktop shell and a web app.

- [Roadmap and project overview](../README.md)
- [Active overhaul queue](ACTIVE_TASKS.md)
- [Architecture](ARCHITECTURE.md)
- [X-Center ID integration](XCENTER_ID.md)
- [Landing, onboarding, offline class and release notes](EXPERIENCE.md)

The existing application entry points are `app/app/_layout.tsx`, `app/app/index.tsx`, and `server/index.js`. Dependencies are installed independently in the app and server using their npm lockfiles. Reuse the existing release branches and workflows. Do not launch release builds until the active queue meets the build gate.

The context baseline is in progress; the queue tracks outstanding verification.

- [Independent server hosting and trust](HOSTING.md)
- [API and permission boundaries](API.md)
- [Developer Ideas](IDEAS.md)
- [Private study, search and worksheets](STUDY.md)
- [Data synchronization and conflicts](SYNC.md)
- [Testing and observed results](TESTING.md)
- [Security and trust boundaries](SECURITY.md)
- [Release procedure](RELEASES.md)
- [Requirements and verification](UADS_REQUIREMENTS.md)

- [Branding and asset sources](BRANDING.md) covers the editable logo, platform exports and installation badges.

- [Monitoring, incident response, backup and recovery](OPERATIONS.md)
