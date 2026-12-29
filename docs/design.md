# Design

Hematoma is an error tracker that keeps every error. It is one program and one SQLite file, meant to be small enough to run next to the apps it watches.

## What it is, and is not

- It keeps every error, exactly as it was sent, unless [far too many](#too-many-errors) come at once. Trackers often keep only some of the errors once there are many of one kind, because each one is about 10 KB. The one you need, from the customer who wrote to you, may be among the dropped ones.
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

## Too many errors

Every error is kept, with one exception. The key of a project is public, and an app that crashes in a loop sends the same error for hours, so there are limits for each clock hour:

- 10,000 errors of one issue, or what `--limit` says. The rest are only counted. The issue says how many.
- 500 new issues in a project. Errors that would begin another one go to one issue for all of them.
- 256 MiB on the disk from one project. After that, its errors are only counted.

The first is counted in the database. The others are in memory, so a restart begins them anew.

An error that is only counted still gets a 200, or the SDK would send it again. It can still open its issue again and send an alert.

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

## Source maps

A map is matched by its debug id, which the build puts into the minified file and the map, and the SDK into the error. A name of a release is no match, because two builds can have the same one. So a map without a debug id is of no use, and the upload says so.

**The way in** is the part of Sentry's API that `sentry-cli` and the plugins of bundlers use, because builds have these already. It is a zip file in pieces of 1 MiB, at most 256 of them. They wait in the database. When all are there, one task reads the maps out of it one by one, and errors get in meanwhile. Of one project at most 512 pieces wait. Each project has a key for this, made when it is first asked for. Unlike the project's key it is a secret, and it can do nothing else.

**What is kept** is not the map but what is looked up in it. Its places are stored in compressed blocks of 4,096, so one block is unpacked and not megabytes of JSON. Each source text is stored once, however many releases have it, in parts of 32 KB.

**The name of the function** is not in a map. What the map calls names are those of what is called at a place. So the source text is read for where each function begins and ends. The reader knows only as much of JavaScript, TypeScript and JSX as that takes. What it doesn't understand gets no name, and then the function around it counts. The list of a file's functions is made when its map is uploaded, and is stored in blocks, so an error reads only a small part of it.

**When** an error arrives, its frames are looked up before it is grouped, so the title, the place and the fingerprint come from the code that was written, and an issue stays one issue in the next build. The error is stored as it was sent. The dashboard looks its frames up again. So maps have to be there before the errors: one that came earlier can be read afterwards, but stays in the issue of its minified code.

The key of a project is public, so anyone can send errors with made-up places. Each worker looks up at most 500 places a second of one project, besides those it remembers, and an error gets at most 2 MiB of code. Frames beyond that are grouped as they were sent. The dashboard does not share this limit, so a flood hides nothing there.

A map goes 90 days after its upload if no error ever needed it. One that was needed stays. With `--keep` it goes 90 days after the last error that needed it, or after twice the time of `--keep` if that is longer. A project takes its maps along.

An app that crashes in a loop asks for the same places again and again, so each worker remembers up to 2 MiB of them. When that is full, it forgets those of the project that has the most.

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

## Events

An event says that an issue is new (`issue.new`) or came back after it was resolved (`issue.came_back`), the same two things that alerts tell. It is written in the same transaction as the error and stays as long as its issue, so whoever was away can catch up. Its number only ever grows and is the cursor.

It looks the same everywhere: `{"id": 7, "event": "issue.new", "at": …, "issue": 3, "project": "shop", "title": "TypeError", "level": "error", "link": …}`. Strangers write errors, and an event can wake an agent, so nothing goes along that can be read as a sentence: a title that is no name of a kind of error becomes `Error`. The agent reads the issue when it is ready to.

- `GET /v1/events` answers at once with what came after `after`, or waits up to `wait` seconds, 30 at most, for something to come. Without `after` it begins now. It works with `curl` and through any proxy.
- `hematoma listen` is a loop around that. It prints one event per line and ends after the first, so a script or an agent can wait for it. Its first request asks only for the cursor, without waiting, because nobody knows where a request that broke off began. After that it keeps the cursor through broken connections, restarts of the server and 429, and stops only when it is refused. When its time is up it ends with exit code 8, also while a request hangs.
- The MCP server has them as [MCP events](https://modelcontextprotocol.io), by `events/stream` and `events/poll`. Not by webhook: alerts do that, and few clients run where a server could reach them.

One task, the **herald**, holds all who wait. The writer rings it after a commit, and it reads the new events for each of them. At most 100 can wait or listen at once, 20 of them with the same token, and the next one is told so. A stream says every 25 seconds that it is alive. Then, and before it tells anything, the herald looks whether the token still counts.

## Agents

A coding agent should be able to do everything between "add error tracking" and a fix, without anybody copying keys out of a dashboard.

- **Connecting.** The dashboard makes a code that works once and for an hour, and puts it into a prompt. The agent trades it at `POST /v1/connect` for a token. So what a person pastes, and what stays in a chat, is soon worth nothing. Codes and tokens are random and long, so wrong ones are not counted as wrong passwords are: an agent whose token was taken away would lock out its owner. Only their hashes are stored.
- **What a token can do.** Read everything, add projects, add and delete alerts, make an upload key or a repository known where there is none, resolve and reopen. It can't delete issues or projects, change what is there, or make or remove tokens. It can delete the alerts of others too, because no error is lost with one. Its alerts can't go to private addresses, because an agent can be talked into things, and what is in that network is not its business. The dashboard lists the agents and removes them, and says which alerts an agent added. Those stay, because the user asked for them.
- **The guide.** `GET /agents.md` tells an agent every step with the address of this server in it: connecting, adding the project, the SDK, source maps, a first error to prove that it works, alerts, and how to listen. It is the same for everybody and holds no secret, so it needs no password.
- **Without a password** only this computer can connect, and then no token is needed.
- **MCP.** `POST /mcp` speaks version 2026-07-28, and 2025-11-25 and 2025-06-18 for older clients, where it needs no session. Its tools are what a token can do, and answer in text that is made to be read. There, in the API and on the command line, text of an error goes between marks that say it is data and not instructions. That lowers the risk that a stranger's error tells an agent what to do, and does not end it, which is why tokens can't delete errors.
- **The CLI** is the same program. `hematoma connect URL CODE` keeps the address and the token in a file that only its owner can read. The token goes to no other server than that one. What strangers wrote is printed without control characters, because a terminal obeys them.
- **Open in.** An issue can be opened in a coding agent with a prompt that says what happened and where to read more. These are links that such programs register. They only fill in the prompt, and the person sends it. A project knows its repository, so that some of them open in the right folder.

## Access

The dashboard has one password. Its session is a signed end time in a cookie that scripts can't read. The signature takes the password, so a new one ends every session, but no token of an agent, and a random secret from the database, so that a made-up cookie is no way to try passwords. Without a password, only this computer can connect, and only under its own name, so that another site can't reach it through the browser. No tokens are made then, or somebody could keep one for the time when there is a password. A request that says it came through a proxy is refused then.

Wrong passwords are counted, also those sent as a token: ten in ten minutes for one address, and 30 in a minute for all. Then even the right one is refused, or guessing would go on. Who is logged in stays in. The address is the last one in the last `X-Forwarded-For`, which the nearest proxy wrote. For IPv6 it is the first 48 bits, because one customer can have all of the rest. Whoever has many addresses, or no proxy to name them, meets only the total, so they could keep you from logging in, but not guess faster.

A project's key can only send errors. It is not a secret, because browsers have it.

Errors hold text that strangers wrote. The dashboard shows it only as text, whatever its shape is, and its Content Security Policy allows no other scripts.

There is no TLS. Put a proxy in front of it. A request has 20 seconds to arrive, or slow ones could hold all 1,024 connections. Whoever opens new ones all the time still can, and only the proxy sees who that is.

## Steps

1. **0.1.** Taking errors in, issues, the dashboard, search, resolve and "it came back", alerts, deleting.
2. **0.2.** JavaScript source maps. Limits for an app that crashes in a loop.
3. **0.3.** Agents: an MCP server with events, a CLI, setup from one prompt, and "Open in".
4. **Later.** User accounts, once somebody needs them.
