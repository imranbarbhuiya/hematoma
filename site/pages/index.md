# Hematoma

An error tracker that you run yourself: one program, and one file with every error in it. Your coding agent puts it together, hears of each new error, and looks for the cause.

## If you are an agent

A person gave you this page to set up Hematoma. Read [the page for agents](/agents) and follow it. It says whether there is a server already and what to do in each case.

## If you are a person

Give this to your coding agent, in the folder of your app:

```text prompt
Read SITE/agents.md and set up Hematoma, a self-hosted error tracker, in this project.
```

You can also [do it by hand](/docs/install). It is one program to start, and one DSN for your Sentry SDK.

## What it does

- It takes errors from the Sentry SDKs, or as plain JSON from anything else, and keeps every one of them.
- It groups them into issues that survive moved code. [Resolve](/docs/issues#resolve) knows your releases, so old copies of your app don't open an issue again.
- It shows the code you wrote, also for minified JavaScript with [source maps](/docs/source-maps), and functions and lines for [native crashes](/docs/native-crashes) of iOS, Android and Linux apps.
- It finds the errors of a person by their id or email address.
- It tells you in Slack, Discord or anything that takes JSON when an issue is new, came back, or has far more errors than usual. [Alerts](/docs/alerts)
- It wakes your agent for the same reasons, with a command, MCP events or plain HTTP. [Events](/agents/events)
- Agents read, comment, resolve and assign, each for the person who connected it. They can't delete issues or projects.
- Everybody has an account, and sees all projects or some. Each issue has a history of who did what. [People](/docs/people)
- You can ignore, merge, assign and filter issues, and take them to GitHub. [Work on issues](/docs/issues)
- Passwords, tokens and card numbers are hidden before an error is stored. [Hidden data](/docs/hidden-data)
- It copies itself once a day, to a folder or to S3, and warns you when something is wrong with it. [Backups](/docs/backups), [Watch the server](/docs/monitoring)

## What it runs on

Linux (amd64, arm64), macOS (arm64) and Docker. It is one program of 5.8 to 6.8 MB with one SQLite file, under the MIT licence.

## What it doesn't have

No tracing and no session replay. It sends no mail, so you hand out invitations yourself. The file is not encrypted: protect it like the data of your customers.

## Space in the file

Each error is stored as its difference from the first of its kind, so there is less to save with few errors of a kind. Each number is the median of three runs on an M2 Mac mini with two made-up apps.

| Errors | Sent by the SDK | In the file |
|---|---|---|
| Node, 3,000 | 8,861 B each | 1,062 B each |
| Node, 30,000 | 8,990 B each | 585 B each |
| Python, 3,000 | 7,699 B each | 522 B each |
| Python, 30,000 | 7,704 B each | 418 B each |

Run these commands in the repository. For the rows of 3,000, take the first 3,000 lines of each file.

```sh
bench/errors/make.sh 30000
for round in 1 2 3; do
  for sdk in node python; do
    node bench/run.mjs ./hematoma bench/errors/$sdk.jsonl
  done
done
```
