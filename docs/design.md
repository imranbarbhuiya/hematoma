# Design

Hematoma is an error tracker that keeps every error. Apps report to it with the Sentry SDKs they already have. It is one program and one SQLite file.

Only the storage described here exists so far, as a measurement in `bench/storage`. The rest is the plan.

## Why every error

Trackers often keep only some of the errors once there are many of one kind, because each one is about 10 KB. The one you need, from the customer who wrote to you, may be among the dropped ones. Errors of one kind are nearly the same text, though, so they can be stored for a small part of that size.

## Storage

- **Issue.** Errors with the same cause. Its first error is stored compressed on its own, and is the dictionary for every later one.
- **Loose error.** A new error is compressed against the first one of its issue and committed before the SDK gets its answer.
- **Pack.** When an issue has 32 loose errors, they are written again as one compressed block, one error per line, with the same dictionary. The loose copies go in the same transaction.

Reading one error opens at most one pack.

What the measurements decided:

- Loose errors have their own table, ordered by issue. Clearing a column in the `events` table instead left holes in its pages that nothing filled, and made the file larger than without packs.
- Packs of 128 instead of 32 made 30,000 Python errors 7% smaller and 30,000 Node errors 12% larger, because each issue keeps more loose errors waiting. They also take over three times as long to open.
- The dictionary has to stay for as long as the issue has errors, so an issue's first error is deleted last.

What it does not help with:

- An issue with only a few errors. There is nothing to pack yet, so 300 Node errors over 16 issues became only 4.4 times smaller.
- Errors that are all different. They shrink only as much as ordinary compression allows.

## Steps

1. **Storage.** Done as a measurement; it was to go on only if errors of real SDKs became at least 10 times smaller.
2. **0.1.** Take errors from the Sentry SDKs, group them, and show them in a dashboard with search, resolve and "it came back".
3. **0.2.** JavaScript source maps, releases, alerts, and limits for an app that crashes in a loop.
4. **0.3.** An MCP server and user accounts.

Not planned: tracing, session replay and crashes of native mobile apps.
