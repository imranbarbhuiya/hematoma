# Design

Hematoma is an error tracker that keeps every error. It is one program and one SQLite file, meant to be small enough to run next to the apps it watches.

## What it is, and is not

- It keeps every error, exactly as it was sent. Trackers often keep only some of the errors once there are many of one kind, because each one is about 10 KB. The one you need, from the customer who wrote to you, may be among the dropped ones.
- The Sentry SDKs are a way in, not the design. Hematoma reads the errors in their envelopes and leaves out everything else in them. If that format ever stands in the way of something better, the better thing wins.
- Its own way in is one JSON object, with every part optional, so that anything that can send HTTP can report an error.
- Not planned: tracing, session replay and crashes of native mobile apps.

## Taking an error in

A worker unpacks the request, finds the project by its key, and reads what the lists need. A part with an odd shape is left out, and the error is still kept. Only what is not one JSON object, or is over 1 MiB, is refused.

One task writes. It commits everything that waits for it in one transaction, up to 256 requests, flushed to the disk, and only then answers. So an error that got a 200 survives a crash. An SDK that sends an error twice, with the same id, gets a 200 both times and it is stored once. If a group can't be saved, each of its requests is tried alone.

## Issues

Errors are one issue when these match:

1. What the app chose: `fingerprint` of the Sentry SDKs, or `group`.
2. Otherwise the types of all its exceptions, and the file, function and source line of the app's own frames. Line numbers are left out, so moved code stays one issue. Repeated frames count once, so recursion of any depth does too.
3. Without a stack, the message, with every word that has a digit in it left out.

A new error of a resolved issue opens it again and marks that it came back.

## Storage

Errors of one kind are nearly the same text.

- An issue's first error is stored compressed on its own, and is the dictionary for every later one.
- A new error is compressed against it and stored **loose**.
- When an issue has 32 loose errors, they are written again as one compressed **pack**, with the same dictionary, in the same transaction. Reading one error opens at most one pack.

What the measurements decided:

- Loose errors have their own table, ordered by issue. Clearing a column in the table of errors instead left holes in its pages that nothing filled, and made the file larger than without packs.
- Packs of 128 instead of 32 made 30,000 Python errors 7% smaller and 30,000 Node errors 12% larger, because each issue keeps more loose errors waiting. They also take over three times as long to open.
- The dictionary has to stay for as long as the issue has errors, so an issue's first error has to be deleted last.

It helps little when an issue has only a few errors, or when they are all different.

Two more tables cost space on purpose. `people` finds the errors of a person by their exact id or email address. `hours` counts errors for the chart without reading them.

## Access

The dashboard has one password. Its session is a signed end time in a cookie that scripts can't read, so a new password ends every session. Without a password, only this computer can connect, and only under its own name, so that another site can't reach it through the browser.

A project's key can only send errors. It is not a secret, because browsers have it.

Errors hold text that strangers wrote. The dashboard shows it only as text, and its Content Security Policy allows no other scripts.

There is no TLS. Put a proxy in front of it.

## Steps

1. **0.1.** Taking errors in, issues, the dashboard, search, resolve and "it came back". Done, not released.
2. **0.2.** Alerts. Limits for an app that crashes in a loop. Deleting issues and old errors. JavaScript source maps.
3. **0.3.** An MCP server and user accounts.
