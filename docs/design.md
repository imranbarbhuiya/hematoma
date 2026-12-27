# Design

Hematoma is an error tracker that keeps every error. It is one program and one SQLite file, meant to be small enough to run next to the apps it watches.

## What it is, and is not

- It keeps every error, exactly as it was sent. Trackers often keep only some of the errors once there are many of one kind, because each one is about 10 KB. The one you need, from the customer who wrote to you, may be among the dropped ones.
- The Sentry SDKs are a way in, not the design. Hematoma reads the errors in their envelopes and leaves out everything else in them. If that format ever stands in the way of something better, the better thing wins.
- Its own way in is one JSON object, with every part optional, so that anything that can send HTTP can report an error.
- Not planned: tracing, session replay and crashes of native mobile apps.

## Taking an error in

A worker unpacks the request, finds the project by its key, and reads what the lists need. A part with an odd shape is left out, and the error is still kept. Only what is not one JSON object, is nested deeper than 127 levels, or is over 1 MiB, is refused.

One task writes. It commits everything that waits for it in one transaction, up to 256 requests, flushed to the disk, and only then answers. So an error that got a 200 survives a crash. A small request can unpack to a big one, so an envelope can hold at most 10 errors, and at most 64 MiB of errors wait for the disk. Then the server answers 503.

An SDK that sends an error twice to a project, with the same id, gets a 200 both times and it is stored once. If a group can't be saved, each of its requests is tried alone.

## Issues

Errors are one issue when these match:

1. What the app chose: `fingerprint` of the Sentry SDKs, or `group`.
2. Otherwise the types of all its exceptions, and the file, function and source line of the app's own frames. Line numbers are left out, so moved code stays one issue. Repeated frames count once, so recursion of any depth does too.
3. Without a stack, the message, with every word that has a digit in it left out.

A new error of a resolved issue opens it again and marks that it came back.

## Storage

Errors of one kind are nearly the same text.

- An issue's errors are kept in **chapters** of at most 1,024. A chapter's first error is stored compressed on its own, and is the dictionary for the others.
- A new error is compressed against it and stored **loose**.
- When a chapter has 32 loose errors, they are written again as one compressed **pack**, with the same dictionary, in the same transaction. Reading one error opens at most one pack.

What the measurements decided:

- Loose errors have their own table, ordered by issue. Clearing a column in the table of errors instead left holes in its pages that nothing filled, and made the file larger than without packs.
- Packs of 128 instead of 32 made 30,000 Python errors 7% smaller and 30,000 Node errors 12% larger, because each issue keeps more loose errors waiting. They also take over three times as long to open.

It helps little when an issue has only a few errors, or when they are all different.

Two more tables cost space on purpose. `people` finds the errors of a person by their exact id or email address. `hours` counts errors for the chart without reading them.

## Deleting

The dictionary is a real error with somebody's data in it, so it can't stay when that error should be gone. That is why a chapter is only ever deleted as a whole.

- Deleting an issue or a project takes its rows out of `issues` at once, which hides everything. Its chapters follow one by one, each in its own transaction, with waiting errors saved in between. The list of what is left is in the database, so it goes on after a crash.
- With `--keep`, a chapter goes when its newest error is too old. It is closed after a quarter of that time, but not before a day, so an error stays for at most one and a quarter of it, or a day more. Chapters from before `--keep` was turned on or lowered are longer, and theirs can stay twice as long. It goes by the clock of the computer: one that jumps a year ahead deletes a year of errors. The numbers of an issue, like how many errors it had and when the first was, stay until the issue goes. Old chapters are looked for once an hour. Without `--keep`, only the number of errors ends a chapter.
- `people` has no index by error, which would make every error bigger. Deleting unpacks the errors and asks them who is in them.
- Ids are never used twice, so an old link can't open somebody else's error.
- Freed pages are used again. `--compact` writes the file anew, which also removes what is left in them.

One person's errors can't be deleted alone. Delete the issue.

## Alerts

An alert is an address and a project, or all projects. It hears about two things: an issue is new, or it came back after it was resolved. Not about numbers, because a busy error that is known is no news.

- The notice is written in the same transaction as the error, so none is lost.
- One task sends them, one at a time. The first goes out at once. The next one waits 30 seconds and has everything since in it, so a bad release is one message.
- If it fails it is tried again, after 30 seconds, then twice as long each time, up to an hour. It can arrive twice if the server stops at the wrong moment.
- The address can be a secret. Lists show its host and its last four characters, and nothing writes it to the log.
- Private addresses are allowed, because whoever has the password chose them. Link-local ones are not, since clouds keep keys there. The check is on the address that is dialled. Redirects are not followed.
- Strangers can write errors. Their text goes between code marks, where nothing is a link or a mention.
- The link comes from the page that added the alert. The server can't know its own address behind a proxy.

## Access

The dashboard has one password. Its session is a signed end time in a cookie that scripts can't read. The signature takes the password, so a new one ends every session, and a random secret from the database, so that a made-up cookie is no way to try passwords. Without a password, only this computer can connect, and only under its own name, so that another site can't reach it through the browser. A request that says it came through a proxy is refused then.

Wrong passwords are counted, also those sent as a token: ten in ten minutes for one address, and 30 in a minute for all. Then even the right one is refused, or guessing would go on. Who is logged in stays in. The address is the last one in the last `X-Forwarded-For`, which the nearest proxy wrote. For IPv6 it is the first 48 bits, because one customer can have all of the rest. Whoever has many addresses, or no proxy to name them, meets only the total, so they could keep you from logging in, but not guess faster.

A project's key can only send errors. It is not a secret, because browsers have it.

Errors hold text that strangers wrote. The dashboard shows it only as text, whatever its shape is, and its Content Security Policy allows no other scripts.

There is no TLS. Put a proxy in front of it. A request has 20 seconds to arrive, or slow ones could hold all 1,024 connections. Whoever opens new ones all the time still can, and only the proxy sees who that is.

## Steps

1. **0.1.** Taking errors in, issues, the dashboard, search, resolve and "it came back", alerts, deleting.
2. **0.2.** JavaScript source maps. Limits for an app that crashes in a loop.
3. **0.3.** An MCP server and user accounts.
