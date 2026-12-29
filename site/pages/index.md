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
- It groups them into issues that survive moved code, and opens a resolved issue again when it comes back.
- It shows the code you wrote, also for minified JavaScript, with [source maps](/docs/source-maps).
- It finds the errors of a person by their id or email address.
- It tells you in Slack, Discord or anything that takes JSON when an issue is new or came back. [Alerts](/docs/alerts)
- It wakes your agent for the same reasons, with a command, MCP events or plain HTTP. [Events](/agents/events)
- Agents read, add and resolve. They can't delete issues or projects.

## What it runs on

Linux (amd64, arm64), macOS (arm64) and Docker. It is one program of 8 to 9 MB with one SQLite file, under the MIT licence.

## What it doesn't have

It is early. There are no user accounts, only one password for everybody. There is no tracing and no session replay, and it takes no crashes of native mobile apps.

## Space in the file

Each error is stored as its difference from the first of its kind, so there is less to save with few errors of a kind. Measured with 0.2 on an M2 Mac mini, with two made-up apps:

| Errors | Sent by the SDK | In the file |
|---|---|---|
| Node, 3,000 | 8,918 B each | 1,057 B each |
| Node, 30,000 | 8,997 B each | 589 B each |
| Python, 3,000 | 7,617 B each | 489 B each |
| Python, 30,000 | 7,632 B each | 417 B each |

To measure it yourself, in the repository. For the rows of 3,000, take the first 3,000 lines of each file:

```sh
bench/errors/make.sh 30000
node bench/run.mjs ./hematoma bench/errors/node.jsonl
node bench/run.mjs ./hematoma bench/errors/python.jsonl
```
