# Changelog

## 0.2.1

- Source maps upload from `sentry-cli` 2 and the plugins that use it, such as version 4 of the Vite plugin. With 0.2.0 these builds passed, but uploaded nothing.
- The README says how to run it as a service, and how to make a backup while it runs.

## 0.2.0

- **Source maps.** Errors of minified JavaScript show the code you wrote, and stay one issue from build to build. `sentry-cli` and the plugins for Vite, webpack and others upload the maps. The project's page says how.
- **Limits for an app that crashes in a loop.** At most 10,000 errors of one issue are kept in an hour, and the rest are counted. `--limit N` changes that, and `--limit 0` keeps all. At most 500 new issues and 256 MiB an hour come from one project.
- A message that is sent with a stack has the message as its title, not "Error".
- It upgrades the file of 0.1 when it starts. 0.1 can't open it after that, so make a copy first if you may want to go back.

## 0.1.0

The first release.

- Takes errors from the Sentry SDKs, or as plain JSON from anything else, and keeps every one of them.
- Groups them into issues that survive moved code, and opens a resolved issue again when it comes back.
- A dashboard with search by words, person or id.
- Alerts to Slack, Discord or any address that takes JSON.
- Deleting issues and projects, and `--keep DAYS` for old errors.
