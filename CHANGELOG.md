# Changelog

## 0.1.0

The first release.

- Takes errors from the Sentry SDKs, or as plain JSON from anything else, and keeps every one of them.
- Groups them into issues that survive moved code, and opens a resolved issue again when it comes back.
- A dashboard with search by words, person or id.
- Alerts to Slack, Discord or any address that takes JSON.
- Deleting issues and projects, and `--keep DAYS` for old errors.
