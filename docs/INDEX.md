# School Manager developer context

School Manager is an Expo/React Native application and Express API for managing classes, assignments, lessons, communications, calendars and study activities. It also has a Tauri desktop shell and a web app.

- [Roadmap and project overview](../README.md)
- [Active overhaul queue](ACTIVE_TASKS.md)
- [Architecture](ARCHITECTURE.md)
- [X-Center ID integration](XCENTER_ID.md)
- [Landing, onboarding, offline class and release notes](EXPERIENCE.md)

The existing application entry points are `app/app/_layout.tsx`, `app/app/index.tsx`, and `server/index.js`. Dependencies are installed independently in the app and server using their npm lockfiles. Reuse the existing release branches and workflows. Do not launch release builds until the active queue meets the build gate.

The context baseline is in progress; the queue tracks outstanding verification.

- [API and permission boundaries](API.md)
