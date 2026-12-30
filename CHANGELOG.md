# Changelog

## 0.5.0

- **Native crashes are readable.** Crashes of iOS, macOS, Android and Linux apps show functions, files and lines, also for code that the compiler copied into other functions. Your build uploads its dSYMs, debug files and R8 mappings with `sentry-cli` or the plugins of the Sentry SDKs. [Native crashes](/docs/native-crashes)
- The file with your errors gets a new format when this version first opens it. Older versions can't read it any more, so make a copy before you update if you may want to go back.

## 0.4.2

- **Source maps of up to 128 MB,** twice as much as before. Big React Native apps need it. Reading one takes about two and a half times its size in memory, and no longer four.

## 0.4.1

- **Smaller.** The unpacked program is 5.8 to 6.6 MB, including the dashboard. [Build it](README.md#build-it) to measure it.
- **Faster.** It stores about twice as many errors a second, still with each one on the disk before it answers. In a file with a million errors on an M2 Mac mini, the list of issues is 14 times faster, and an issue or the errors of a person open in under a millisecond. [bench/README.md](bench/README.md) says how to measure it.
- **A token for GitHub is checked before it is saved.** If it is wrong, over, for another repository, or may not write issues, the dashboard says which.
- **Remove** is beside each release in the dashboard, no longer below it.
- The digits of a UUID are no longer mistaken for the number of a card and hidden.

## 0.4.0

- **Accounts.** Whoever has the password of the server invites people by a link, and everybody chooses a password of their own. A person sees all projects or some, and so do their agents. Issues can be assigned.
- **A history on each issue,** with comments and with what was done, by whom, also by which agent for whom. The page **Log** has it for the whole server.
- **Fixes know their release.** After you resolve an issue, errors of older releases don't open it again. Choose the newest release, the next one, or any. `hematoma release` tells the server about one when you deploy it.
- **Ignore** an issue for a time or until so many more errors, **merge** issues that belong together and split them again, and **filter** by environment, release and assignee.
- **Secrets are hidden** before anything is stored: passwords, tokens, keys, session cookies and card numbers, and the fields that you name. It counts for errors from now on, and can be turned off for each project.
- **Backups** once a day, to a folder with `--backups`, to S3 with `HEMATOMA_S3_URL`, or both. Every copy is checked.
- **Warnings about the server:** a disk that is nearly full, errors that were turned away, failed backups and alerts. They come to the alerts for all projects. `/metrics` is for Prometheus.
- **Alerts for issues that suddenly have far more errors than usual,** and the event `issue.spiking`.
- **GitHub issues.** Make one out of an issue, or link one. With a token, resolving closes it there too.
- **Agents can ignore, assign, comment and link issues, and delete alerts,** by MCP and on the command line. Only a person deletes issues and projects.

When you update:

- It upgrades the file of any earlier version when it starts. They can't open it after that, so make a copy first if you may want to go back.
- Everybody has to log in once more. Agents stay connected.
- Environments and releases are known for errors from now on, so the filters don't find older ones.
- Resolving with `POST /v1/issues/ID/resolve` answers 200 with a note of what opens the issue again, no longer 204.

## 0.3.0

- **An agent can do the whole setup.** A new server shows a prompt to paste into your coding agent. It has a code that works once, and the agent does the rest: the project, the SDK, a first error, source maps and alerts. Every server has the guide at `/agents.md`, and [docs/install.md](docs/install.md) lets an agent install the server too.
- **An MCP server** at `/mcp`, with tools to read and resolve issues and to add projects and alerts. It has MCP events, so an agent can wake up when an issue is new or comes back.
- **A command line.** `hematoma listen` waits for the next issue that is new or came back, so any script or agent can react to it. `hematoma issues`, `issue`, `resolve` and others do what the dashboard does.
- **Open in.** An issue opens in T3 Code, ChatGPT, Claude, Claude Code, Antigravity or Cursor, with a prompt. **Copy as text** gives you the whole error.
- **Agents have tokens of their own,** which can't delete anything, and which you can remove one by one.
- Adding a project whose name exists gives you that project, not a second one.
- An issue that was new, was resolved and came back within the same half minute is told as new, not as "It came back".
- It upgrades the file of 0.1 and 0.2 when it starts. They can't open it after that, so make a copy first if you may want to go back.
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
